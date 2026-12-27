/* Запуск тестов из терминала. Работает в двух движках:
   npm test         — Node.js (на любом компьютере и в GitHub Actions)
   ./tests/run.sh   — JavaScriptCore, встроен в macOS, Node.js не нужен */
import { run } from "./harness.js";
import "./game.test.js";
import "./data.test.js";
import "./days.test.js";
import "./polish.test.js";
import "./records.test.js";
import "./guess.test.js";
import "./stats.test.js";
import "./unlimited.test.js";
import "./cyrillic.test.js";
import "./played.test.js";
import "./levels.test.js";
import "./survival.test.js";
import "./icons.test.js";
import "./achievements.test.js";

const out = globalThis.print || globalThis.console.log;
const results = await run();
// Только в Node: синтаксис всех файлов игры. Экранные модули (ui.js, main.js…) тесты не импортируют,
// и опечатка в них иначе всплыла бы только в браузере
if (globalThis.process?.versions?.node) {
  const { execFileSync } = await import("node:child_process");
  const { readdirSync } = await import("node:fs");
  const dir = new URL("../js/", import.meta.url);
  for (const f of readdirSync(dir).filter(f => f.endsWith(".js"))) {
    let error = "";
    try { execFileSync(process.execPath, ["--check", new URL(f, dir).pathname], { stdio: "pipe" }); }
    catch (e) { error = String(e.stderr).split("\n").slice(0, 3).join(" "); }
    results.push({ name: "синтаксис js/" + f, ok: !error, error });
  }
}
for (const r of results) out((r.ok ? "  ✔ " : "  ✘ ") + r.name + (r.ok ? "" : "\n      " + r.error));
const failed = results.filter(r => !r.ok).length;
out(failed ? `\nУПАЛО: ${failed} из ${results.length}` : `\nВсе ${results.length} тестов прошли`);
// Код выхода 1, если что-то упало: по нему GitHub Actions понимает, что тесты не прошли
if (failed) {
  if (globalThis.process) globalThis.process.exitCode = 1;
  else globalThis.quit?.(1);
}
