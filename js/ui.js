/* Отрисовка экранов. Только DOM: никакой логики игры и запросов.
   Данные из iTunes всегда вставляем через textContent, не через innerHTML. */
import { CLIP_SEC } from "./config.js";
import { isArtistMode, levelSuffix } from "./game.js";
import { LEVELS, LEVEL_IDS, describeLevel } from "./levels.js";
import { isSurvival, survivalKey, survivedRounds, roundsWord, SURVIVAL_LIVES } from "./survival.js";
import { icon, withIcon, CAT_ICONS } from "./icons.js";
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

/* ---- Экран «Классика» ----
   classic: { mode: "rounds" | "survival", level } — что выбрано;
   onClassic(next) — игрок переключил режим или уровень */
const MODES = [{ id: "rounds", name: "10 раундов" }, { id: "survival", name: "Выживание", icon: "heart" }];
function segments(box, items, now, onPick) {
  box.replaceChildren(...items.map(it => {
    const b = document.createElement("button");
    if (it.icon) withIcon(b, it.icon, it.name); else b.textContent = it.name;
    b.setAttribute("aria-pressed", String(it.id === now));
    b.onclick = () => { onPick(it.id); box.querySelector('[aria-pressed="true"]')?.focus(); };
    return b;
  }));
}
const LEVEL_LIST = () => LEVEL_IDS.map(id => LEVELS[id]);
/* Подпись режима на карточке главного экрана: «Средний», «Выживание» */
export const classicLabel = classic => classic.mode === "survival" ? "Выживание" : LEVELS[classic.level].name;

export function renderClassic(cats, records, onPick, classic = { mode: "rounds", level: "easy" }, onClassic = () => {}) {
  const survival = classic.mode === "survival", sfx = levelSuffix(classic.level);
  segments($("cl-mode"), MODES, classic.mode, mode => onClassic({ ...classic, mode }));
  segments($("cl-level"), LEVEL_LIST(), classic.level, level => onClassic({ ...classic, level }));
  $("cl-level-box").hidden = survival;
  $("cl-desc").textContent = survival
    ? `Пока не будет ${SURVIVAL_LIVES} ошибок. Отрывок с каждым раундом короче: от 10 до 1\u00a0с`
    : "10 раундов · " + describeLevel(LEVELS[classic.level]);
  const best = id => survival ? records[survivalKey(id)] || 0 : records[id + sfx] || 0;
  if (survival) {
    const top = Math.max(0, ...Object.keys(cats).map(best));
    withIcon($("cl-record"), "trophy", "Лучшее выживание: " + (top ? roundsWord(top) : "ещё не играли"));
  } else {
    const top = records["all" + sfx] || 0;
    withIcon($("cl-record"), "trophy", top ? `Рекорд на уровне «${LEVELS[classic.level].name}»: ${fmt(top)}` : `На уровне «${LEVELS[classic.level].name}» ещё не играли`);
  }
  const wrap = $("cats");
  wrap.innerHTML = "";
  for (const [id, c] of Object.entries(cats)) {
    const b = document.createElement("button");
    b.className = "cat";
    b.innerHTML = '<span class="em"></span><span class="cat-tx"><span class="nm"></span><span class="rc"></span></span>';
    b.querySelector(".em").append(icon(CAT_ICONS[id] || "music"));
    b.querySelector(".nm").textContent = c.name;
    const r = best(id);
    b.querySelector(".rc").textContent = !r ? "Ещё не играли" : "Рекорд: " + (survival ? roundsWord(r) : fmt(r));
    b.onclick = () => onPick(id);
    wrap.appendChild(b);
  }
}

/* Уровень на экране игры по артисту: общий с «Классикой» */
export function renderArtistLevel(level, onLevel) {
  segments($("ar-level"), LEVEL_LIST(), level, onLevel);
  $("ar-desc").textContent = describeLevel(LEVELS[level]);
}

/* Ошибка — в блоке .err того экрана, где её увидят (они есть на главном и экранах режимов) */
export function homeError(msg) {
  document.querySelectorAll(".err").forEach(e => {
    e.textContent = msg || "";
    e.classList.toggle("show", !!msg);
  });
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

/* clipSec — длина отрывка раунда: в «Выживании» она меняется, её показываем вместо очков */
export function renderHud(game, clipSec = null) {
  const st = $("hud-streak");
  if (isSurvival(game)) {
    $("hud-round").textContent = `Раунд ${game.round + 1}`;
    st.replaceChildren(...Array.from({ length: SURVIVAL_LIVES }, (_, k) => icon("heart", k < game.lives ? "life" : "life lost")));
    st.setAttribute("aria-label", `Жизней: ${game.lives} из ${SURVIVAL_LIVES}`);
    st.classList.add("lives");
    st.classList.remove("on");
    withIcon($("hud-score"), "timer", `${clipSec ?? "—"}\u00a0с`);
    return;
  }
  $("hud-round").textContent = `Раунд ${Math.min(game.round + 1, game.total)}/${game.total}`;
  $("hud-score").textContent = fmt(game.score);
  st.removeAttribute("aria-label");
  st.classList.remove("lives");
  withIcon(st, "flame", "×" + game.streak);
  st.classList.toggle("on", game.streak >= 2);
}

export function bumpStreak() {
  const st = $("hud-streak");
  st.classList.add("bump");
  setTimeout(() => st.classList.remove("bump"), 200);
}

/* window — сколько секунд даётся на ответ (зависит от уровня) */
let timerWindow = CLIP_SEC;
export function setTimer(secLeft, window = timerWindow) {
  timerWindow = window;
  $("timer-bar").style.transform = `scaleX(${Math.max(0, secLeft / window)})`;
  $("time-num").textContent = Math.max(0, secLeft).toFixed(1);
  $("timer").classList.toggle("low", secLeft <= 3);
}

/* Новый раунд: прячем карточку ответа, рисуем варианты (пока неактивные).
   Вариантов нет (эксперт) — вместо кнопок поле ввода x-form. window — секунд на ответ */
export function renderRound(options, showArtist, onChoose, window = CLIP_SEC) {
  $("reveal").classList.remove("show");
  hideTapToPlay();
  announce("");
  setPlaying(false);
  setTimer(window, window);
  setReplay(false);
  $("x-form").hidden = options.length > 0;
  $("x-action").disabled = true;
  $("x-msg").textContent = "";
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
  $("x-action").disabled = false;
}
/* Кнопка «▶ Ещё раз» у коротких отрывков: on — показать, playing — отрывок звучит */
export function setReplay(on, playing = false) {
  const b = $("replay");
  b.hidden = !on;
  b.disabled = playing;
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
  const { ok, pts, bonus, timeout, partial, track, options } = result;
  setReplay(false);
  $("x-action").disabled = true;
  document.querySelectorAll(".opt").forEach((b, j) => {
    b.disabled = true;
    // Значок вместо номера: верный и неверный ответ различимы не только цветом
    const mark = k => { b.querySelector(".n")?.replaceChildren(icon(k)); };
    if (options[j].key === track.key) { b.classList.add("correct"); mark("check"); }
    else if (j === result.choice) { b.classList.add("wrong"); mark("x"); }
    else b.classList.add("dim");
  });
  setStageMsg(ok ? "Верно!" : timeout ? "Время вышло" : partial ? "Исполнитель верный, песня другая" : "Мимо");

  $("rv-img").src = track.art;
  $("rv-img").alt = "Обложка: " + track.title;
  const v = $("rv-verdict");
  v.textContent = ok ? "Правильно!" : timeout ? "Не успели" : partial ? "Почти: исполнитель верный" : "Неправильно";
  v.className = "verdict " + (ok ? "good" : partial ? "near" : "bad");
  $("rv-pts").textContent = ok
    ? `+${pts} очков` + (bonus > 0 ? ` (серия +${Math.round(bonus * 100)}%)` : "")
    : "+0 очков";
  $("rv-song").textContent = track.title;
  $("rv-art").textContent = track.artist;
  $("rv-link").href = appleMusicUrl(track);
  withIcon($("rv-next"), "arrow-right", isLast ? "Итоги" : "Дальше", { after: true });
  $("reveal").classList.add("show");
  announce(`${v.textContent}${ok ? ` +${pts} очков.` : ""} Это ${track.title}, ${track.artist}.`.replace(/^(Не успели|Неправильно)/, "$1."));
  setTimeout(() => $("reveal").scrollIntoView({ behavior: scrollBehavior(), block: "nearest" }), 50);
}

export const isRevealShown = () => $("reveal").classList.contains("show");
export const isGameScreen = () => $("scr-game").classList.contains("active");

/* ---- Итоги ---- */
export function renderResult({ game, label, isNew, prevBest, avg }) {
  const artist = isArtistMode(game), survival = isSurvival(game);
  $("res-cat").textContent = label;
  $("res-copied").textContent = "";
  const rounds = survivedRounds(game);
  $("res-score").textContent = survival ? rounds : fmt(game.score);
  $("res-unit").textContent = survival ? roundsWord(rounds).replace(/^\d+ /, "") + " продержались" : "очков";
  const best = n => survival ? roundsWord(n) : fmt(n);
  $("res-newrec").classList.toggle("show", isNew);
  $("res-best").textContent = isNew
    ? (prevBest ? `Прошлый рекорд: ${best(prevBest)}` : (artist ? "Первый рекорд по этому артисту" : "Первый рекорд в этой категории"))
    : `${artist ? "Рекорд по артисту" : "Рекорд категории"}: ${best(prevBest)}`;
  $("res-correct").textContent = survival ? `${game.correct}/${rounds}` : `${game.correct}/${game.total}`;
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
    if (h.ok && !survival) b.textContent = "+" + h.pts; else b.append(icon(h.ok ? "check" : "x"));
    b.setAttribute("aria-label", h.ok ? "угадано" : "мимо");
    b.className = h.ok ? "ok" : "no";
    sum.appendChild(d);
  });
  show("scr-result");
  announce(survival
    ? `Игра окончена. ${isNew ? "Новый рекорд! " : ""}Продержались: ${roundsWord(rounds)}. Угадано ${game.correct}.`
    : `Игра окончена. ${isNew ? "Новый рекорд! " : ""}Очков: ${game.score}. Угадано ${game.correct} из ${game.total}.`); // после show: он очищает старые сообщения
}

export function confetti() {
  if (reducedMotion()) return;
  const box = document.createElement("div");
  box.className = "confetti";
  // Цвета палитры из style.css: так конфетти сменят цвет вместе с темой
  const css = getComputedStyle(document.documentElement);
  const colors = ["--accent", "--ink", "--good", "--near", "--line"].map(v => css.getPropertyValue(v).trim());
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
