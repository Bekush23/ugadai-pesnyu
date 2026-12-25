/* Экран угадывания по попыткам: вкладки жанров, плеер, выбор песни, окно в конце.
   Правила — в guess.js, статистика — в stats.js, здесь только отрисовка и нажатия. */
import { GUESS_STEPS, PAST_DAYS } from "./config.js";
import { GENRES, MIXES, genreById, songsOfToday } from "./genres.js";
import { loadMix, saveMix } from "./storage.js";
import { loadGenreTrack, loadFreeTrack, allSongs } from "./catalog.js";
import { findSongs, enterChoice } from "./search.js";
import { newGuessState, applyTry, openSeconds, isLastTry, alreadyGuessed, actionFor, shareGuessText } from "./guess.js";
import { genreData, saveToday, saveArchive, startFree, saveFree } from "./guess-store.js";
import { averageTries, visibleStreak, winRate, archiveStats } from "./stats.js";
import { utcDay, dayNumber, dayDate, archiveDays, msUntilNextDay, formatCountdown } from "./days.js";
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

/* Открытая песня: { genre, day, archive, free, mix, state, answer, track, sound };
   archive — день уже прошёл, free — «Без лимита» (day = null),
   mix — «Без лимита» с главного экрана: вместо жанров там кнопки MIXES */
let G = null;
let picked = null;     // песня, выбранная из подсказок
let playing = null;    // "clip" — отрывок на экране, "full" — песня целиком в окне
let opening = 0;       // растёт при каждом открытии: устаревшая загрузка видит, что её обогнали
let countdown = 0;
let goBack = null;

/* ---- Карточка на главном экране ---- */
const stateMark = s => !s ? "new" : s.done ? (s.won ? "won" : "lost") : s.guesses.length ? "started" : "new";
const progress = g => stateMark(genreData(g.id).today);
const MARK = { won: "✔", lost: "✘", started: "…", new: "" };
const MARK_WORD = { won: ", угадано", lost: ", не угадано", started: ", начато", new: "" };
export function renderGuessCard() {
  const done = GENRES.filter(g => genreData(g.id).today.done).length;
  const started = GENRES.find(g => progress(g) === "started");
  $("dc-num").textContent = "Песни дня #" + dayNumber();
  $("dc-status").textContent = done === GENRES.length ? "Все сыграны ✔"
    : started ? "Продолжить: " + started.name : done ? `Сыграно ${done} из ${GENRES.length}` : "Новые песни!";
  renderFreeCard();
}

/* ---- «Без лимита» на главном экране ---- */
const chosenMix = () => MIXES.find(m => m.id === loadMix()) || MIXES[0];
const mixTab = m => m.tab || m.name;
function renderFreeCard() {
  const now = chosenMix(), { free, freeNow } = genreData(now.id);
  $("fc-mix").replaceChildren(...MIXES.map(m => {
    const b = document.createElement("button");
    b.textContent = mixTab(m);
    b.setAttribute("aria-pressed", String(m === now));
    b.onclick = () => { saveMix(m.id); renderFreeCard(); $("fc-mix").querySelector('[aria-pressed="true"]').focus(); };
    return b;
  }));
  $("fc-status").textContent = free.played ? `Угадано ${free.won} из ${free.played}` : "";
  $("fc-play").textContent = freeNow?.state.guesses.length ? "Продолжить" : "Играть";
}
export function openMix(back) {
  goBack = back;
  return openFree(chosenMix().id, true);
}

/* С главного экрана: сначала начатая песня, потом первая несыгранная */
export function openGuess(back) {
  goBack = back;
  const by = p => GENRES.find(g => progress(g) === p);
  return openGenre((by("started") || by("new") || GENRES[0]).id);
}

const openFree = (id, mix = false) => openGenre(id, null, mix);
/* day: сегодня, прошедший день или null — «Без лимита» */
async function openGenre(id, day = utcDay(), mix = false) {
  const token = ++opening;
  unlockClip(); // в обработчике нажатия: иначе iPhone не разрешит звук
  halt();
  homeError("");
  const genre = genreById(id), free = day === null, archive = !free && day < utcDay();
  showLoading();
  $("loading-text").textContent = `Загружаем песню: ${genre.name}…`;
  let song, sound;
  try {
    const opts = {
      onRetry: (sec, n) => { if (token === opening) loadingNote(`iTunes не ответил — пробуем ещё раз через ${sec}${NB}с (попытка ${n} из 3)…`); }
    };
    if (free) {
      const { freeNow, recent } = genreData(id), skip = songsOfToday(genre, utcDay());
      // Начатую песню продолжаем; нетронутую меняем, если за это время она стала песней дня
      const keep = freeNow && (freeNow.state.guesses.length || !skip.has(freeNow.song.id));
      song = await loadFreeTrack(genre, { song: keep ? freeNow.song : null, recent, skip }, opts);
    } else song = await loadGenreTrack(genre, day, opts);
    sound = await loadSound(song.track.preview);
  } catch (e) {
    if (token !== opening) return;
    console.warn("Песня не загрузилась:", e);
    goBack();
    homeError("Не получилось загрузить песню. Проверьте интернет и попробуйте ещё раз через минуту.");
    return;
  }
  if (token !== opening) return;
  const data = genreData(id);
  let state = archive ? data.days[day] || newGuessState(day) : data.today;
  if (free) {
    const same = data.freeNow?.song.id === song.answer.id;
    state = same ? data.freeNow.state : newGuessState();
    if (!same) startFree(id, song.answer, state);
  }
  G = { genre, day, archive, free, mix, state, ...song, sound };
  picked = null;
  $("g-input").value = "";
  closeList();
  render();
  show("scr-guess");
  centerTab("g-tabs");
  startCountdown();
}

/* ---- Прошлые дни ---- */

/* Плитка дня: номер, дата, отметка */
function dayTile(genre, { day, num: n, state }, locked) {
  const b = document.createElement("button"), p = stateMark(state);
  const date = dayDate(day).toLocaleDateString("ru-RU", { day: "numeric", month: "short", timeZone: "UTC" });
  b.className = "day " + p;
  b.append(span("day-n", "#" + n), span("day-d", date), span("day-m", MARK[p] || "▶"));
  b.setAttribute("aria-label", `День ${n}, ${date}${MARK_WORD[p] || ", не сыгран"}`);
  if (G?.archive && G.day === day && G.genre === genre) b.setAttribute("aria-current", "true");
  else if (locked) { b.disabled = true; b.title = "Сначала закончите эту песню"; }
  b.onclick = () => { if (!b.hasAttribute("aria-current")) openGenre(genre.id, day); };
  return b;
}
const pastDays = genre => archiveDays(genreData(genre.id).days, utcDay());

function renderPast() {
  const all = pastDays(G.genre), locked = isLocked();
  $("g-past").hidden = G.free || !all.length;
  $("g-days").replaceChildren(...all.slice(0, PAST_DAYS).map(d => dayTile(G.genre, d, locked)));
  $("g-all-days").disabled = locked;
}

/* Полный список дней жанра. Отсюда можно посмотреть и другие жанры */
function openArchive(genre) {
  opening++;
  halt();
  G = null;
  const all = pastDays(genre), { won, played } = archiveStats(genreData(genre.id).days);
  $("arch-title").textContent = "Прошлые дни: " + genre.name;
  $("arch-sum").textContent = played ? `Угадано ${won} из ${played}` : "";
  $("arch-tabs").replaceChildren(...GENRES.map(g => {
    const b = document.createElement("button");
    b.className = "g-tab";
    b.textContent = g.name;
    if (g === genre) b.setAttribute("aria-current", "true");
    b.onclick = () => { if (g !== genre) openArchive(g); };
    return b;
  }));
  $("arch-days").replaceChildren(...all.map(d => dayTile(genre, d, false)));
  $("arch-empty").hidden = all.length > 0;
  $("arch-back").onclick = () => openGenre(genre.id);
  show("scr-archive");
  centerTab("arch-tabs");
}
const centerTab = id => $(id).querySelector("[aria-current]")?.scrollIntoView({ block: "nearest", inline: "center" });

/* Остановить звук и таймер, закрыть окно */
function halt() {
  stopSound();
  playing = null;
  clearInterval(countdown);
  if ($("g-end").open) $("g-end").close();
}
/* Из прошедшего дня — к списку дней, из сегодняшнего — в меню */
function leave() {
  if (G?.archive) { openArchive(G.genre); return; }
  opening++;
  halt();
  G = null;
  goBack();
}

/* ---- Отрисовка ---- */
/* Песня начата и не закончена: уйти на другую можно только через «←» */
const isLocked = () => G.state.guesses.length > 0 && !G.state.done;

function render() {
  const { genre, day, archive, free, state } = G, n = state.guesses.length;
  $("g-num").textContent = free ? genre.name + " ∞" : `${archive ? "Архив: " : ""}${genre.name} #${dayNumber(day)}`;
  $("g-num").setAttribute("aria-label", free ? genre.name + ", без лимита" : $("g-num").textContent);
  $("g-next").hidden = free;
  $("g-back").textContent = archive ? "← Дни" : "← Меню";
  $("g-back").setAttribute("aria-label", archive ? "К прошлым дням" : "В меню");
  $("g-left").textContent = state.done ? (state.won ? "Угадано!" : "Не угадано") : `Попытка ${n + 1}/${TRIES}`;
  renderTabs();
  renderMode();
  renderBar();
  renderTries();
  renderForm();
  renderPast();
}

/* Переключатель «Песня дня / Без лимита» */
function renderMode() {
  const locked = isLocked();
  $("g-mode").hidden = G.mix;
  for (const [id, on] of [["g-mode-day", !G.free], ["g-mode-free", G.free]]) {
    $(id).setAttribute("aria-pressed", String(on));
    $(id).disabled = locked && !on;
    $(id).title = locked && !on ? "Сначала закончите эту песню" : "";
  }
}

function renderTabs() {
  const locked = isLocked();
  const box = $("g-tabs");
  box.innerHTML = "";
  box.setAttribute("aria-label", G.mix ? "Какие песни" : "Жанры");
  for (const g of G.mix ? MIXES : GENRES) {
    const b = document.createElement("button"), p = G.free ? "new" : progress(g), mark = MARK[p]; // отметки — только о песнях дня
    b.className = "g-tab " + p;
    const label = G.mix ? mixTab(g) : g.name;
    b.textContent = label + (mark ? " " + mark : "");
    b.setAttribute("aria-label", label + MARK_WORD[p]);
    if (g === G.genre) b.setAttribute("aria-current", "true");
    if (locked && (g !== G.genre || G.archive)) { b.disabled = true; b.title = "Сначала закончите эту песню"; }
    // Из архива вкладка ведёт к сегодняшней песне, из «Без лимита» — к «Без лимита» другого жанра
    b.onclick = () => {
      if (g === G.genre && !G.archive) return;
      if (G.mix) saveMix(g.id);
      openGenre(g.id, G.free ? null : utcDay(), G.mix);
    };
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
  if (G.free) saveFree(G.genre.id, G.answer, G.state);
  else (G.archive ? saveArchive : saveToday)(G.genre.id, G.state);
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
  const { state, track, genre, day, archive, free } = G, data = genreData(genre.id);
  // Дни из архива не влияют на серию и статистику дня — у них свой счёт
  const stats = free ? data.free : archive ? archiveStats(data.days) : data.stats;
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

  $("ge-stats-title").textContent = (free ? "Без лимита: " : archive ? "Архив: " : "Статистика: ") + genre.name;
  const avg = averageTries(stats);
  $("ge-stats").replaceChildren(...[
    [stats.played, "сыграно"], [winRate(stats) + "%", "побед"], archive ? [stats.won, "угадано"] : [free ? stats.streak : visibleStreak(stats, day), "серия"],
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
    const now = state.won && state.guesses.length === k + 1 && !(archive && state.live);
    r.className = "r";
    b.style.width = Math.max(8, 100 * n / max) + "%";
    if (now) b.classList.add("today");
    r.append(span("", k + 1), b);
    r.setAttribute("aria-label", `С ${k + 1}-й попытки: ${n}${now ? ", эта песня" : ""}`);
    return r;
  }));

  const next = archive || free ? null : nextGenre();
  $("ge-all").hidden = !!next || archive || free;
  $("ge-next").textContent = free ? "Следующая песня" : archive ? "К прошлым дням"
    : next ? "Следующий жанр: " + next.name : "Играть без лимита";
  renderPlay();
  $("g-end").showModal ? $("g-end").showModal() : $("g-end").setAttribute("open", "");
  $("g-end").scrollTop = 0;
}

async function share() {
  $("ge-copied").textContent = await copyText(
    shareGuessText({ state: G.state, genre: G.genre.name + (G.free ? " · без лимита" : G.archive ? " · архив" : ""), num: G.free ? null : dayNumber(G.day), url: siteUrl() }));
}

/* ---- Таймер до новых песен ---- */
function startCountdown() {
  clearInterval(countdown);
  const tick = () => {
    $("g-countdown").textContent = formatCountdown(msUntilNextDay());
    if (G && !G.archive && !G.free && utcDay() !== G.day) openGenre(G.genre.id); // наступил новый день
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
    ? "Такой песни в списке нет — проверьте написание" + (/[а-яё]/i.test(q) ? ". Зарубежные песни пишите латиницей" : "") : "");
}

/* ---- События (один раз при загрузке модуля) ---- */
$("g-back").onclick = leave;
$("g-play").onclick = playClip;
$("g-clear").onclick = unpick;
$("g-result").onclick = openEnd;
$("g-form").addEventListener("submit", e => { e.preventDefault(); submit(); });
$("ge-play").onclick = playFull;
$("ge-share").onclick = share;
$("g-all-days").onclick = () => openArchive(G.genre);
$("ge-next").onclick = () => { 
  if (G.archive) { leave(); return; }
  const next = G.free ? null : nextGenre();
  if (next) openGenre(next.id); else openFree(G.genre.id, G.mix);
};
$("g-mode-day").onclick = () => { if (G.free) openGenre(G.genre.id); };
$("g-mode-free").onclick = () => { if (!G.free) openFree(G.genre.id); };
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
