#!/usr/bin/env node
/* Скриншоты экранов игры в headless Chrome (macOS): node tools/screens.mjs <папка> [префикс] [экраны] [ширины]
     node tools/screens.mjs docs/media before-                 → home, daily, classic при 390 px
     node tools/screens.mjs /tmp/shots "" all 390,360          → все экраны при 390 и 360 px
   Сам запускает tools/serve.py и Chrome с отдельным профилем, ничего не сохраняет в обычном браузере.
   Экран открывается кликами по кнопкам, как у игрока; звук разрешён без нажатия. */
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const [outDir = "docs/media", prefix = "", only = "home,daily,classic", widthsArg = "390"] = process.argv.slice(2);
const WIDTHS = widthsArg.split(",").map(Number);
const PORT = 8790, DEBUG = 9340, HEIGHT = 844;
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* Экраны: steps — код в странице по очереди (между шагами пауза), full — снимать всю высоту страницы
   (true или код, который это решает).
   Код пробует новые кнопки и, если их нет, старые: так один сценарий снимает и «до», и «после». */
const click = sel => `document.querySelector(${JSON.stringify(sel)})?.click();`;
const setClassic = (mode, level) => `localStorage.setItem("ugadai-pesnyu-classic-v1", JSON.stringify({mode:"${mode}",level:"${level}"}));`;
// Ждём экран: песня и пул грузятся из iTunes, клик раньше попадёт в экран загрузки
const waitFor = (sel, ms = 15000) => `new Promise(ok => { const end = Date.now() + ${ms}; const t = setInterval(() => { if (document.querySelector(${JSON.stringify(sel)}) || Date.now() > end) { clearInterval(t); ok(true); } }, 100); })`;
const openDaily = click("#daily-play") + click("#daily-card") + waitFor("#scr-guess.active");
const playCat = [click("#classic-card"), click("#cats .cat") + waitFor("#scr-game.active")];
/* Игрок с историей: часть достижений открыта, у части есть прогресс */
const vStats = (won, dist) => ({ played: won, won, streak: 0, maxStreak: 0, dist, lastWonDay: null, lastDay: null });
const veteran = `localStorage.setItem("ugadai-pesnyu-guess-v1", ${JSON.stringify(JSON.stringify({
  rock: { stats: vStats(4, [1, 1, 2, 0, 0]), free: { ...vStats(14, [2, 3, 4, 3, 2]), maxStreak: 6 } },
  hits: { stats: vStats(3, [0, 2, 1, 0, 0]) }
}))});
localStorage.setItem("ugadai-pesnyu-records-v1", JSON.stringify({ all: 640, "survival:pop": 12 }));
localStorage.setItem("ugadai-pesnyu-feats-v1", JSON.stringify({ classicBest: { hard: 7 } }));`;
/* Шесть прошлых дней подряд сыграны: седьмой (сегодняшний) откроет «Неделю в эфире» поверх окна итогов */
const sixDays = `(() => { const T = Math.floor(Date.now() / 864e5), days = {};
  for (let d = T - 6; d < T; d++) days[d] = { day: d, guesses: [1,2,3,4,5].map(() => ({ type: "skip", song: null })), done: true, won: false, live: true };
  localStorage.setItem("ugadai-pesnyu-guess-v1", JSON.stringify({ pop: { days } }));
  localStorage.setItem("ugadai-pesnyu-feats-v1", JSON.stringify({ seen: [] })); })();`;
const SCREENS = {
  home: { steps: [], full: true },
  daily: { steps: [openDaily], wait: 2500 },
  classic: { steps: [`document.getElementById("classic-card") ? document.getElementById("classic-card").click() : document.querySelector(".classic-box")?.previousElementSibling.scrollIntoView({block:"start"})`], full: `!!document.getElementById("classic-card")` },
  free: { steps: [click("#free-card")], full: true },
  unlimited: { steps: [click("#free-card"), click("#free-mixes .list-row") + waitFor("#scr-guess.active")] },
  artist: { steps: [click("#artist-row")], full: true },
  archive: { steps: [openDaily, click("#g-all-days")], wait: 2500 },
  help: { steps: [click("#help-btn")] },
  dayend: { steps: [openDaily, `for (let i = 0; i < 5; i++) { document.getElementById("g-action")?.click(); }`, click("#g-result")], wait: 2500 },
  played: { steps: [openDaily, `for (let i = 0; i < 5; i++) { document.getElementById("g-action")?.click(); }`, click("#ge-close"), click("#g-back")], full: true },
  game: { reset: setClassic("rounds", "easy"), steps: playCat, wait: 5000 },
  reveal: { reset: setClassic("rounds", "easy"), steps: [...playCat, waitFor("#options button:enabled") + ".then(() => { " + click("#options button:enabled") + " })"], wait: 1500 },
  survival: { reset: setClassic("survival", "easy"), steps: playCat, wait: 5000 },
  // Итоги: «Выживание», три раунда без ответа — время выходит, жизни кончаются (около 40 с)
  result: { reset: setClassic("survival", "easy"), steps: [...playCat, `(async () => {
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      for (let i = 0; i < 400 && !document.querySelector("#scr-result.active"); i++) {
        if (document.querySelector("#reveal.show")) { document.getElementById("rv-next").click(); await sleep(500); }
        await sleep(150);
      }
    })()`], full: true },
  expert: { reset: setClassic("rounds", "expert"), steps: playCat, wait: 5000 },
  ach: { reset: veteran, steps: [click("#ach-link")], full: true },
  stats: { reset: veteran, steps: [click("#home-tally")], full: true },
  docach: { reset: veteran, steps: [click("#ach-link")], wait: 4500 },
  docstats: { reset: veteran, steps: [click("#home-tally")], wait: 4500 },
  statsnew: { steps: [click("#home-tally")], full: true },
  achnew: { steps: [click("#ach-link")], full: true },
  homevet: { reset: veteran, steps: [], wait: 900 },
  toastend: { reset: sixDays, steps: [openDaily, `for (let i = 0; i < 5; i++) { document.getElementById("g-action")?.click(); }`], wait: 1200 }
};
const names = only === "all" ? Object.keys(SCREENS) : only.split(",");

/* ---- Минимальный клиент протокола DevTools ---- */
async function cdp(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail; });
  let id = 0; const wait = new Map();
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); }
    // Ошибки страницы печатаем: скриншот «без кнопок» обычно значит упавший JS
    if (m.method === "Runtime.exceptionThrown") console.error("✗ ошибка в странице:", m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  };
  const send = (method, params = {}) => new Promise((ok, fail) => {
    const n = ++id; wait.set(n, m => m.error ? fail(new Error(method + ": " + m.error.message)) : ok(m.result));
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  return { send, close: () => ws.close() };
}
async function until(fn, ms = 15000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(150)) { try { const v = await fn(); if (v) return v; } catch {} }
  throw new Error("не дождались");
}

const profile = mkdtempSync(join(tmpdir(), "screens-"));
const server = spawn("python3", ["tools/serve.py", String(PORT), "--no-open"], { cwd: ROOT, stdio: "ignore" });
const chrome = spawn(CHROME, ["--headless=new", "--hide-scrollbars", `--remote-debugging-port=${DEBUG}`, `--user-data-dir=${profile}`,
  "--autoplay-policy=no-user-gesture-required", "--no-first-run", "about:blank"], { stdio: "ignore" });
try {
  const base = `http://localhost:${PORT}/`;
  await until(() => fetch(base).then(r => r.ok));
  const target = await until(() => fetch(`http://127.0.0.1:${DEBUG}/json/list`).then(r => r.json()).then(l => l.find(t => t.type === "page")));
  const { send, close } = await cdp(target.webSocketDebuggerUrl);
  await send("Page.enable"); await send("Runtime.enable");
  const js = async code => {
    if (!code) return undefined;
    const r = await send("Runtime.evaluate", { expression: code, awaitPromise: true });
    // Ошибка в обработчике клика приходит сюда, а не событием exceptionThrown
    if (r.exceptionDetails) console.error("✗ ошибка в странице:", r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result?.value;
  };
  mkdirSync(resolve(ROOT, outDir), { recursive: true });
  for (const w of WIDTHS) for (const name of names) {
    const s = SCREENS[name]; if (!s) throw new Error("нет экрана " + name);
    const metrics = h => send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 2, mobile: true });
    await metrics(HEIGHT);
    // Чистое хранилище перед каждым экраном: правило «Как играть» уже прочитано, звук выключен
    await send("Page.navigate", { url: base + "tools/og-image.html" });
    await sleep(300);
    await js(`localStorage.clear(); localStorage.setItem("ugadai-pesnyu-settings-v1", JSON.stringify({volume:1,muted:true,seenHelp:true})); ${s.reset || ""}`);
    await send("Page.navigate", { url: base });
    await until(() => js(`document.readyState === "complete" && !!document.querySelector("#scr-home.active")`));
    await js("document.fonts.ready.then(() => true)");
    await sleep(500);
    for (const step of s.steps) { await js(step); await sleep(900); }
    await sleep(s.wait || 300);
    if (s.full === true || (typeof s.full === "string" && await js(s.full))) {
      const h = await js(`Math.max(document.documentElement.scrollHeight, ${HEIGHT})`);
      await metrics(Math.min(h, 2400));
      await sleep(300);
    }
    const shot = await send("Page.captureScreenshot", { format: "png" });
    const file = resolve(ROOT, outDir, `${prefix}${name}${WIDTHS.length > 1 ? "-" + w : ""}.png`);
    writeFileSync(file, Buffer.from(shot.data, "base64"));
    console.log("✓", file.replace(ROOT + "/", ""));
  }
  close();
} finally {
  chrome.kill(); server.kill();
  await sleep(300);
  rmSync(profile, { recursive: true, force: true });
}
