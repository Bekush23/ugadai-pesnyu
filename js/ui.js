/* Отрисовка экранов. Только DOM: никакой логики игры и запросов.
   Данные из iTunes всегда вставляем через textContent, не через innerHTML. */
import { CLIP_SEC } from "./config.js";
import { isArtistMode } from "./game.js";
import { appleMusicUrl } from "./tracks.js";
import { reducedMotion, scrollBehavior } from "./motion.js";

export const $ = id => document.getElementById(id);
const fmt = n => n.toLocaleString("ru-RU");

export function show(screenId) {
  document.querySelectorAll(".screen").forEach(s => s.classList.toggle("active", s.id === screenId));
  // Сообщения для чтения с экрана относятся к прошлому экрану — там мог остаться ответ раунда
  document.querySelectorAll("[aria-live]").forEach(e => { e.textContent = ""; });
  window.scrollTo(0, 0);
}

/* ---- Главный экран ---- */
export function renderHome(cats, records, onPick) {
  $("home-record").textContent = "🏆 Рекорд: " + (records.all || 0);
  const wrap = $("cats");
  wrap.innerHTML = "";
  for (const [id, c] of Object.entries(cats)) {
    const b = document.createElement("button");
    b.className = "cat";
    b.style.setProperty("--c", c.c);
    b.innerHTML = '<span class="em"></span><span><div class="nm"></div><div class="rc"></div></span>';
    b.querySelector(".em").textContent = c.em;
    b.querySelector(".nm").textContent = c.name;
    b.querySelector(".rc").textContent = records[id] ? "Рекорд: " + records[id] : "Ещё не играли";
    b.onclick = () => onPick(id);
    wrap.appendChild(b);
  }
}

export function homeError(msg) {
  const e = $("home-err");
  e.textContent = msg || "";
  e.classList.toggle("show", !!msg);
}

/* ---- Загрузка ---- */
export function showLoading() {
  $("loading-text").textContent = "Подбираем песни…";
  $("loading-sub").textContent = "";
  show("scr-loading");
}
export const loadingProgress = n => { $("loading-sub").textContent = "Найдено песен: " + n; };
export const loadingNote = text => { $("loading-sub").textContent = text; };

/* ---- Игра ---- */
export function buildEqualizer(bars = 22) {
  const eq = $("eq");
  for (let i = 0; i < bars; i++) {
    const s = document.createElement("span");
    s.style.animationDelay = (-(i * 0.13) % 1).toFixed(2) + "s";
    eq.appendChild(s);
  }
}

export const setPlaying = on => document.body.classList.toggle("playing", on);
export const setStageMsg = text => { $("stage-msg").textContent = text; };
/* Сообщение для программ чтения с экрана (на экране его не видно) */
export const announce = text => { $("live").textContent = text; };
export const setCategoryLabel = text => { $("hud-cat").textContent = text; };

export function renderHud(game) {
  $("hud-round").textContent = `Раунд ${Math.min(game.round + 1, game.total)}/${game.total}`;
  $("hud-score").textContent = fmt(game.score);
  const st = $("hud-streak");
  st.textContent = "🔥 ×" + game.streak;
  st.classList.toggle("on", game.streak >= 2);
}

export function bumpStreak() {
  const st = $("hud-streak");
  st.classList.add("bump");
  setTimeout(() => st.classList.remove("bump"), 200);
}

export function setTimer(secLeft) {
  $("timer-bar").style.transform = `scaleX(${Math.max(0, secLeft / CLIP_SEC)})`;
  $("time-num").textContent = Math.max(0, secLeft).toFixed(1);
  $("timer").classList.toggle("low", secLeft <= 3);
}

/* Новый раунд: прячем карточку ответа, рисуем варианты (пока неактивные) */
export function renderRound(options, showArtist, onChoose) {
  $("reveal").classList.remove("show");
  hideTapToPlay();
  announce("");
  setPlaying(false);
  setTimer(CLIP_SEC);
  setStageMsg("Загружаем отрывок…");
  const box = $("options");
  box.innerHTML = "";
  options.forEach((t, i) => {
    const b = document.createElement("button");
    b.className = "opt";
    b.disabled = true;
    b.innerHTML = '<span class="n"></span><span><div class="t"></div></span>';
    b.querySelector(".n").textContent = i + 1;
    b.querySelector(".t").textContent = t.title;
    if (showArtist) {
      const a = document.createElement("div");
      a.className = "a";
      a.textContent = t.artist;
      b.querySelector(".t").after(a);
    }
    b.onclick = () => onChoose(i);
    box.appendChild(b);
  });
}

export function enableOptions() {
  document.querySelectorAll(".opt").forEach(b => { b.disabled = false; });
}

/* Браузер (чаще всего на iPhone) не дал запустить звук сам: показываем большую кнопку ▶
   на месте эквалайзера. Время не идёт, пока игрок не нажмёт. */
export function askTapToPlay(onTap) {
  setStageMsg("Готовы? Нажмите ▶, и время пойдёт");
  $("stage").classList.add("ready");
  $("tap-play").onclick = () => { hideTapToPlay(); onTap(); };
}
export const hideTapToPlay = () => $("stage").classList.remove("ready");

/* Подсветка вариантов и карточка с правильным ответом */
export function renderReveal(result, isLast) {
  const { ok, pts, bonus, timeout, track, options } = result;
  document.querySelectorAll(".opt").forEach((b, j) => {
    b.disabled = true;
    if (options[j].key === track.key) b.classList.add("correct");
    else if (j === result.choice) b.classList.add("wrong");
    else b.classList.add("dim");
  });
  setStageMsg(ok ? "Верно! 🎉" : (timeout ? "Время вышло ⏰" : "Мимо 😬"));

  $("rv-img").src = track.art;
  $("rv-img").alt = "Обложка: " + track.title;
  const v = $("rv-verdict");
  v.textContent = ok ? "Правильно!" : (timeout ? "Не успели" : "Неправильно");
  v.className = "verdict " + (ok ? "good" : "bad");
  $("rv-pts").textContent = ok
    ? `+${pts} очков` + (bonus > 0 ? ` (серия +${Math.round(bonus * 100)}%)` : "")
    : "+0 очков";
  $("rv-song").textContent = track.title;
  $("rv-art").textContent = track.artist;
  $("rv-link").href = appleMusicUrl(track);
  $("rv-next").textContent = isLast ? "Итоги →" : "Дальше →";
  $("reveal").classList.add("show");
  announce(`${v.textContent}${ok ? ` +${pts} очков.` : ""} Это ${track.title}, ${track.artist}.`.replace(/^(Не успели|Неправильно)/, "$1."));
  setTimeout(() => $("reveal").scrollIntoView({ behavior: scrollBehavior(), block: "nearest" }), 50);
}

export const isRevealShown = () => $("reveal").classList.contains("show");
export const isGameScreen = () => $("scr-game").classList.contains("active");

/* ---- Итоги ---- */
export function renderResult({ game, label, isNew, prevBest, avg }) {
  const artist = isArtistMode(game);
  $("res-cat").textContent = label;
  $("res-copied").textContent = "";
  $("res-score").textContent = fmt(game.score);
  $("res-newrec").classList.toggle("show", isNew);
  $("res-best").textContent = isNew
    ? (prevBest ? `Прошлый рекорд: ${fmt(prevBest)}` : (artist ? "Первый рекорд по этому артисту" : "Первый рекорд в этой категории"))
    : `${artist ? "Рекорд по артисту" : "Рекорд категории"}: ${fmt(prevBest)}`;
  $("res-correct").textContent = `${game.correct}/${game.total}`;
  $("res-streak").textContent = game.bestStreak;
  $("res-avg").textContent = avg == null ? "—" : avg.toFixed(1) + "\u00a0с";

  const sum = $("res-summary");
  sum.innerHTML = "";
  game.history.forEach(h => {
    const d = document.createElement("div");
    d.innerHTML = '<img alt=""><span class="tx"></span><b></b>';
    d.querySelector("img").src = h.track.art.replace("600x600", "100x100");
    d.querySelector(".tx").textContent = `${h.track.title} — ${h.track.artist}`;
    const b = d.querySelector("b");
    b.textContent = h.ok ? "+" + h.pts : "✕";
    b.className = h.ok ? "ok" : "no";
    sum.appendChild(d);
  });
  show("scr-result");
  announce(`Игра окончена. ${isNew ? "Новый рекорд! " : ""}Очков: ${game.score}. Угадано ${game.correct} из ${game.total}.`); // после show: он очищает старые сообщения
}

export function confetti() {
  if (reducedMotion()) return;
  const box = document.createElement("div");
  box.className = "confetti";
  const colors = ["#ff2e93", "#8a3dff", "#19e3ff", "#ffd23f", "#2bf28a"];
  for (let i = 0; i < 90; i++) {
    const p = document.createElement("i");
    p.style.left = Math.random() * 100 + "vw";
    p.style.background = colors[i % colors.length];
    p.style.animationDuration = (2 + Math.random() * 2.5) + "s";
    p.style.animationDelay = Math.random() * 0.8 + "s";
    p.style.transform = `rotate(${Math.random() * 360}deg)`;
    box.appendChild(p);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 5500);
}
