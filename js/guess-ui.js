/* Экран угадывания по попыткам: вкладки жанров, плеер, выбор песни, окно в конце.
   Правила — в guess.js, статистика — в stats.js, здесь только отрисовка и нажатия. */
import { GUESS_STEPS } from "./config.js";
import { GENRES, genreById } from "./genres.js";
import { loadGenreTrack, allSongs } from "./catalog.js";
import { findSongs, enterChoice } from "./search.js";
import { applyTry, openSeconds, isLastTry, alreadyGuessed, actionFor, shareGuessText } from "./guess.js";
import { genreData, saveToday } from "./guess-store.js";
import { averageTries, visibleStreak, winRate } from "./stats.js";
import { utcDay, dayNumber, msUntilNextDay, formatCountdown } from "./days.js";
import { unlockClip, loadSound, playSound, stopSound, soundLength } from "./clip.js";
import { appleMusicUrl } from "./tracks.js";
import { copyText, siteUrl } from "./share.js";
import { $, show, showLoading, loadingNote, homeError } from "./ui.js";

const TRIES = GUESS_STEPS.length;
const NB = "\u00a0";
// Значок и подпись у каждой строки: различить их можно и без цвета
const ROW = {
  wrong: ["✘", "мимо"], artist: ["◐", "исполнитель верный"], correct: ["✔", "угадано"], skip: ["⏭", ""]
};
const num = n => String(+n.toFixed(1)).replace(".", ",");
const secWord = n => !Number.isInteger(n) ? "секунды" : n === 1 ? "секунду" : n >= 2 && n <= 4 ? "секунды" : "секунд";
const seconds = n => num(n) + NB + secWord(n);

/* Открытая песня: { genre, day, state, answer, track, sound } */
let G = null;
let picked = null;     // песня, выбранная из подсказок
let playing = null;    // "clip" — отрывок на экране, "full" — песня целиком в окне
let opening = 0;       // растёт при каждом открытии: устаревшая загрузка видит, что её обогнали
let countdown = 0;
let goBack = null;

/* ---- Карточка на главном экране ---- */
const progress = g => {
  const s = genreData(g.id).today;
  return s.done ? (s.won ? "won" : "lost") : s.guesses.length ? "started" : "new";
};
export function renderGuessCard() {
  const done = GENRES.filter(g => genreData(g.id).today.done).length;
  const started = GENRES.find(g => progress(g) === "started");
  $("dc-num").textContent = "Песни дня #" + dayNumber();
  $("dc-status").textContent = done === GENRES.length ? "Все сыграны ✔"
    : started ? "Продолжить: " + started.name : done ? `Сыграно ${done} из ${GENRES.length}` : "Новые песни!";
}

/* С главного экрана: сначала начатая песня, потом первая несыгранная */
export function openGuess(back) {
  goBack = back;
  const by = p => GENRES.find(g => progress(g) === p);
  return openGenre((by("started") || by("new") || GENRES[0]).id);
}

async function openGenre(id) {
  const token = ++opening;
  unlockClip(); // в обработчике нажатия: иначе iPhone не разрешит звук
  halt();
  homeError("");
  const genre = genreById(id), day = utcDay();
  showLoading();
  $("loading-text").textContent = `Загружаем песню: ${genre.name}…`;
  let song, sound;
  try {
    song = await loadGenreTrack(genre, day, {
      onRetry: (sec, n) => { if (token === opening) loadingNote(`iTunes не ответил — пробуем ещё раз через ${sec}${NB}с (попытка ${n} из 3)…`); }
    });
    sound = await loadSound(song.track.preview);
  } catch {
    if (token !== opening) return;
    goBack();
    homeError("Не получилось загрузить песню. Проверьте интернет и попробуйте ещё раз через минуту.");
    return;
  }
  if (token !== opening) return;
  G = { genre, day, state: genreData(id).today, ...song, sound };
  picked = null;
  $("g-input").value = "";
  closeList();
  render();
  show("scr-guess");
  $("g-tabs").querySelector("[aria-current]")?.scrollIntoView({ block: "nearest", inline: "center" });
  startCountdown();
}

/* Остановить звук и таймер, закрыть окно */
function halt() {
  stopSound();
  playing = null;
  clearInterval(countdown);
  if ($("g-end").open) $("g-end").close();
}
function leave() {
  opening++;
  halt();
  G = null;
  goBack();
}

/* ---- Отрисовка ---- */
function render() {
  const { genre, day, state } = G, n = state.guesses.length;
  $("g-num").textContent = `${genre.name} #${dayNumber(day)}`;
  $("g-left").textContent = state.done ? (state.won ? "Угадано!" : "Не угадано") : `Попытка ${n + 1}/${TRIES}`;
  renderTabs();
  renderBar();
  renderTries();
  renderForm();
}

function renderTabs() {
  const locked = G.state.guesses.length > 0 && !G.state.done;
  const box = $("g-tabs");
  box.innerHTML = "";
  for (const g of GENRES) {
    const b = document.createElement("button"), p = progress(g), mark = { won: "✔", lost: "✘", started: "…" }[p];
    b.className = "g-tab " + p;
    b.textContent = g.name + (mark ? " " + mark : "");
    b.setAttribute("aria-label", g.name + { won: ", угадано", lost: ", не угадано", started: ", начато", new: "" }[p]);
    if (g === G.genre) b.setAttribute("aria-current", "true");
    else if (locked) { b.disabled = true; b.title = "Сначала закончите эту песню"; }
    b.onclick = () => { if (g !== G.genre) openGenre(g.id); };
    box.appendChild(b);
  }
}

/* Шкала: отрезок на каждый шаг. Ширина растёт медленнее времени, иначе 0,1 с не было бы видно */
function renderBar() {
  const open = G.state.done ? TRIES : G.state.guesses.length + 1;
  const box = $("g-bar");
  box.innerHTML = "";
  GUESS_STEPS.forEach((s, i) => {
    const part = document.createElement("span");
    part.style.flexGrow = Math.sqrt(s - (GUESS_STEPS[i - 1] || 0));
    part.className = i < open ? "open" : "";
    part.appendChild(document.createElement("i"));
    box.appendChild(part);
  });
  setPos(0);
  $("g-max").textContent = num(GUESS_STEPS[TRIES - 1]) + NB + "с";
  renderPlay();
}
function setPos(sec) {
  [...$("g-bar").children].forEach((part, i) => {
    const from = GUESS_STEPS[i - 1] || 0, k = (sec - from) / (GUESS_STEPS[i] - from);
    part.firstChild.style.width = 100 * Math.min(1, Math.max(0, k)) + "%";
  });
  $("g-time").textContent = num(Math.min(sec, GUESS_STEPS[TRIES - 1])) + NB + "с";
}
const clipSeconds = () => G.state.done ? GUESS_STEPS[TRIES - 1] : openSeconds(G.state);
function renderPlay() {
  const on = playing === "clip";
  $("g-play").textContent = on ? "■" : "▶";
  $("g-play").setAttribute("aria-label", on ? "Остановить" : "Слушать " + seconds(clipSeconds()));
  $("g-hint").textContent = "Слушать " + seconds(clipSeconds());
  $("ge-play").textContent = playing === "full" ? "■ Стоп" : "▶ 30" + NB + "секунд";
}

function renderTries() {
  const { state } = G, list = $("g-tries");
  list.innerHTML = "";
  for (let k = 0; k < (state.done ? state.guesses.length : TRIES); k++) {
    const g = state.guesses[k], li = document.createElement("li");
    if (g) {
      const [icon, label] = ROW[g.type];
      li.className = g.type;
      li.append(span("ic", icon), g.song ? songText(g.song, "tx") : span("tx", "Пропуск"));
      if (label) li.append(span("tag", label));
    } else {
      li.className = k === state.guesses.length ? "now" : "empty";
      if (li.className === "now") li.append(span("ic", String(k + 1)), span("tx", seconds(GUESS_STEPS[k]) + " — ваш ответ?"));
    }
    list.appendChild(li);
  }
}
function span(cls, text) { const s = document.createElement("span"); s.className = cls; s.textContent = text; return s; }
/* «Название — Исполнитель», исполнитель жирным */
function songText(song, cls) {
  const s = span(cls, song.title + (song.artist ? " — " : ""));
  const b = document.createElement("b");
  b.textContent = song.artist;
  s.appendChild(b);
  return s;
}

function renderForm() {
  const { state } = G, action = actionFor(state, picked);
  $("g-form").hidden = state.done;
  $("g-result").hidden = !state.done;
  if (state.done) return;
  $("g-ac").hidden = !!picked;
  $("g-picked").hidden = !picked;
  if (picked) $("g-picked-song").replaceChildren(songText(picked, ""));
  const b = $("g-action"), n = state.guesses.length;
  b.textContent = action === "answer" ? "Ответить" : action === "giveup" ? "Сдаться"
    : `Пропустить (+${num(GUESS_STEPS[n + 1] - GUESS_STEPS[n])}${NB}с)`;
  b.classList.toggle("ghost", action !== "answer");
}
const say = text => { $("g-msg").textContent = text; };

/* ---- Звук ---- */
async function toggle(kind, sec, onProgress) {
  const was = playing;
  stopSound();
  if (was === kind) return;
  unlockClip();
  playing = kind;
  renderPlay();
  const game = G;
  try { await playSound(G.sound, sec, onProgress); }
  catch { if (G === game) say("Браузер не дал включить звук — нажмите ▶ ещё раз"); }
  if (G === game && playing === kind) { playing = null; renderPlay(); }
}
const playClip = () => toggle("clip", clipSeconds(), setPos);
const playFull = () => toggle("full", soundLength(G.sound), sec => {
  $("ge-pos").style.width = 100 * sec / soundLength(G.sound) + "%";
});
function hush() { stopSound(); playing = null; renderPlay(); }

/* ---- Ответ ---- */
function submit() {
  if (!G || G.state.done) return;
  if (picked && alreadyGuessed(G.state, picked)) { say("Эта песня уже была — выберите другую"); return; }
  if (!picked && $("g-input").value.trim()) {
    // В поле остался текст: скорее всего, игрок хотел ответить, а не пропустить
    say("Выберите песню из списка подсказок или очистите поле, чтобы пропустить");
    $("g-input").focus();
    return;
  }
  hush();
  G.state = applyTry(G.state, picked, G.answer);
  saveToday(G.genre.id, G.state);
  picked = null;
  $("g-input").value = "";
  render();
  const last = G.state.guesses[G.state.guesses.length - 1].type;
  if (G.state.done) { say(G.state.won ? "Верно! 🎉" : "Попытки закончились"); openEnd(); return; }
  say({ skip: "Пропуск. ", artist: "Исполнитель верный, песня другая. ", wrong: "Мимо! " }[last] +
    `Открыто ${seconds(openSeconds(G.state))}` + (isLastTry(G.state) ? ", последняя попытка" : ""));
}

/* ---- Окно в конце ---- */
const nextGenre = () => {
  const i = GENRES.indexOf(G.genre);
  return [...GENRES.slice(i + 1), ...GENRES.slice(0, i)].find(g => !genreData(g.id).today.done);
};
function openEnd() {
  const { state, track, genre, day } = G, { stats } = genreData(genre.id);
  const v = $("ge-verdict");
  v.textContent = state.won ? `Угадано с ${state.guesses.length}-й попытки!` : "В этот раз не вышло";
  v.className = "verdict " + (state.won ? "good" : "bad");
  $("ge-img").src = track.art;
  $("ge-img").alt = "Обложка: " + track.title;
  $("ge-song").textContent = track.title;
  $("ge-art").textContent = track.artist;
  $("ge-link").href = appleMusicUrl(track);
  $("ge-pos").style.width = "0";
  $("ge-copied").textContent = "";

  $("ge-stats-title").textContent = "Статистика: " + genre.name;
  const avg = averageTries(stats);
  $("ge-stats").replaceChildren(...[
    [stats.played, "сыграно"], [winRate(stats) + "%", "побед"], [visibleStreak(stats, day), "серия"],
    [avg == null ? "—" : num(avg), "попыток в\u00a0среднем"]
  ].map(([n, label]) => {
    const d = document.createElement("div"), b = document.createElement("b");
    d.className = "stat";
    b.textContent = n;
    d.append(b, span("", label));
    return d;
  }));
  const max = Math.max(1, ...stats.dist);
  $("ge-dist").replaceChildren(...stats.dist.map((n, k) => {
    const r = document.createElement("div"), b = span("b", n);
    const now = state.won && state.guesses.length === k + 1;
    r.className = "r";
    b.style.width = Math.max(8, 100 * n / max) + "%";
    if (now) b.classList.add("today");
    r.append(span("", k + 1), b);
    r.setAttribute("aria-label", `С ${k + 1}-й попытки: ${n}${now ? ", сегодня" : ""}`);
    return r;
  }));

  const next = nextGenre();
  $("ge-next").hidden = !next;
  $("ge-all").hidden = !!next;
  if (next) $("ge-next").textContent = "Следующий жанр: " + next.name;
  renderPlay();
  $("g-end").showModal ? $("g-end").showModal() : $("g-end").setAttribute("open", "");
  $("g-end").scrollTop = 0;
}

async function share() {
  $("ge-copied").textContent = await copyText(
    shareGuessText({ state: G.state, genre: G.genre.name, num: dayNumber(G.day), url: siteUrl() }));
}

/* ---- Таймер до новых песен ---- */
function startCountdown() {
  clearInterval(countdown);
  const tick = () => {
    $("g-countdown").textContent = formatCountdown(msUntilNextDay());
    if (G && utcDay() !== G.day) openGenre(G.genre.id); // наступил новый день
  };
  tick();
  if (G) countdown = setInterval(tick, 1000);
}

/* ---- Подсказки ---- */
let options = [], active = -1;
function renderList(items) {
  options = items;
  active = -1;
  $("g-list").replaceChildren(...items.map((song, k) => {
    const li = document.createElement("li");
    li.id = "ac-" + k;
    li.setAttribute("role", "option");
    li.setAttribute("aria-selected", "false");
    li.appendChild(songText(song, ""));
    // mousedown не отдаёт фокус; выбор — по click, чтобы список можно было листать пальцем
    li.addEventListener("mousedown", e => e.preventDefault());
    li.addEventListener("click", () => pick(song));
    return li;
  }));
  $("g-list").classList.toggle("show", items.length > 0);
  $("g-input").setAttribute("aria-expanded", String(items.length > 0));
  $("g-input").removeAttribute("aria-activedescendant");
}
const closeList = () => renderList([]);
function pick(song) {
  picked = song;
  closeList();
  say("");
  $("g-input").value = "";
  renderForm();
  $("g-action").focus(); // следующий Enter отправит ответ, а на телефоне закроется клавиатура
}
function unpick() {
  picked = null;
  renderForm();
  $("g-input").focus();
}
function moveActive(delta) {
  if (!options.length) return;
  active = (active + delta + options.length) % options.length;
  [...$("g-list").children].forEach((li, k) => li.setAttribute("aria-selected", String(k === active)));
  const li = $("g-list").children[active];
  li.scrollIntoView({ block: "nearest" });
  $("g-input").setAttribute("aria-activedescendant", li.id);
}
function onType() {
  const q = $("g-input").value;
  renderList(findSongs(allSongs(), q));
  say(q.trim() && !options.length
    ? (/[а-яё]/i.test(q) ? "Пишите латиницей: все песни англоязычные" : "Такой песни в списке нет — проверьте написание") : "");
}

/* ---- События (один раз при загрузке модуля) ---- */
$("g-back").onclick = leave;
$("g-play").onclick = playClip;
$("g-clear").onclick = unpick;
$("g-result").onclick = openEnd;
$("g-form").addEventListener("submit", e => { e.preventDefault(); submit(); });
$("ge-play").onclick = playFull;
$("ge-share").onclick = share;
$("ge-next").onclick = () => { const g = nextGenre(); if (g) openGenre(g.id); };
$("ge-close").onclick = () => $("g-end").close();
$("g-end").addEventListener("click", e => { if (e.target === $("g-end")) $("g-end").close(); });
$("g-end").addEventListener("close", () => { if (G) hush(); });
$("g-input").addEventListener("input", onType);
// Закрываем с задержкой, но не если игрок уже вернулся в поле
$("g-input").addEventListener("blur", () => setTimeout(() => { if (document.activeElement !== $("g-input")) closeList(); }, 100));
$("g-input").addEventListener("keydown", e => {
  if (e.key === "ArrowDown") { e.preventDefault(); moveActive(1); }
  else if (e.key === "ArrowUp") { e.preventDefault(); moveActive(-1); }
  else if (e.key === "Escape") closeList();
  else if (e.key === "Enter") {
    // Enter в поле только выбирает песню и никогда не тратит попытку
    e.preventDefault();
    const k = enterChoice(options.length, active);
    if (k >= 0) pick(options[k]);
  }
});
