/* Экран угадывания по попыткам: вкладки жанров, плеер, выбор песни, окно в конце.
   Правила — в guess.js, статистика — в stats.js, здесь только отрисовка и нажатия. */
import { GUESS_STEPS, PAST_DAYS } from "./config.js";
import { GENRES, MIXES, genreById, songsOfToday } from "./genres.js";
import { saveMix, loadClassicCorrect } from "./storage.js";
import { loadGenreTrack, loadFreeTrack, allSongs } from "./catalog.js";
import { createSongInput, songText } from "./song-input.js";
import { newGuessState, applyTry, openSeconds, isLastTry, alreadyGuessed, actionFor, shareGuessText } from "./guess.js";
import { genreData, allGenreData, saveToday, saveArchive, startFree, saveFree } from "./guess-store.js";
import { averageTries, visibleStreak, winRate, archiveStats, guessedTotal, dayStreak, chartHint } from "./stats.js";
import { utcDay, dayNumber, dayDate, archiveDays, msUntilNextDay, formatCountdown } from "./days.js";
import { unlockClip, loadSound, playSound, stopSound, soundLength } from "./clip.js";
import { appleMusicUrl } from "./tracks.js";
import { copyText, siteUrl } from "./share.js";
import { icon, withIcon } from "./icons.js";
import { $, show, showLoading, loadingNote, homeError } from "./ui.js";
import { checkAchievements } from "./achievements-ui.js";

const TRIES = GUESS_STEPS.length;
const NB = "\u00a0";
// Значок и подпись у каждой строки: различить их можно и без цвета
const ROW = {
  wrong: ["x", "мимо"], artist: ["contrast", "исполнитель верный"], correct: ["check", "угадано"], skip: ["skip-forward", ""]
};
const num = n => String(+n.toFixed(1)).replace(".", ",");
const secWord = n => !Number.isInteger(n) ? "секунды" : n === 1 ? "секунду" : n >= 2 && n <= 4 ? "секунды" : "секунд";
const seconds = n => num(n) + NB + secWord(n);

/* Открытая песня: { genre, day, archive, free, mix, state, answer, track, sound };
   archive — день уже прошёл, free — «Без лимита» (day = null),
   mix — «Без лимита» с главного экрана: вместо жанров там кнопки MIXES */
let G = null;
let playing = null;    // "clip" — отрывок на экране, "full" — песня целиком в окне
let opening = 0;       // растёт при каждом открытии: устаревшая загрузка видит, что её обогнали
let countdown = 0;
let goBack = null;

/* ---- «Песни дня» на главном экране: кружок на каждый жанр и кнопка «Играть» ---- */
const stateMark = s => !s ? "new" : s.done ? (s.won ? "won" : "lost") : s.guesses.length ? "started" : "new";
const progress = g => stateMark(genreData(g.id).today);
const MARK = { won: "check", lost: "x", started: "ellipsis", new: "" }; // иконки
const MARK_WORD = { won: ", угадано", lost: ", не угадано", started: ", начато", new: "" };
const nobreak = name => name.replace("-", "\u2011"); // «Хип‑хоп» не переносится
/* Какой жанр открыть: начатый, потом первый несыгранный, а если всё сыграно — первый */
const nextToPlay = () => GENRES.find(g => progress(g) === "started") || GENRES.find(g => progress(g) === "new");

export function renderGuessCard(onOpen) {
  const marks = GENRES.map(progress), done = marks.filter(p => p === "won" || p === "lost").length, next = nextToPlay();
  $("dc-num").textContent = "Песни дня #" + dayNumber();
  $("dc-status").textContent = `${done}\u00a0/\u00a0${GENRES.length}`;
  $("dc-status").setAttribute("aria-label", `Сыграно ${done} из ${GENRES.length}`);
  $("daily-dots").replaceChildren(...GENRES.map((g, k) => {
    const b = document.createElement("button"), p = marks[k], dot = document.createElement("i");
    b.className = "dot " + p + (g === next ? " now" : "");
    if (MARK[p]) dot.append(icon(MARK[p]));
    b.append(dot, nobreak(g.name));
    b.setAttribute("aria-label", g.name + (MARK_WORD[p] || ", не сыграно"));
    b.onclick = () => openGuess(onOpen, g.id);
    return b;
  }));
  const play = $("daily-play");
  withIcon(play, "play", !next ? "Все сыграны — итоги" : progress(next) === "started" ? "Продолжить: " + next.name : done ? "Играть: " + next.name : "Играть");
  play.classList.toggle("accent", !!next);
  play.onclick = () => openGuess(onOpen);
  renderTally();
}

/* Общий счёт: «Угадано песен: N · Серия дней: N»; пока ничего не угадано — подсказка. Нажатие — «Моя статистика» */
function renderTally() {
  const all = allGenreData(), guessed = guessedTotal(all) + loadClassicCorrect(), streak = dayStreak(all, utcDay());
  const el = $("home-tally");
  el.setAttribute("aria-label", "Моя статистика");
  if (!guessed && !streak) { el.replaceChildren("Угадайте первую песню — здесь появится счёт", icon("chevron-right")); return; }
  const b = n => { const x = document.createElement("b"); x.textContent = n.toLocaleString("ru-RU"); return x; };
  el.replaceChildren("Угадано песен: ", b(guessed), " · Серия дней: ", b(streak), icon("chevron-right"));
}

/* ---- Экран «Без лимита»: смеси (все, зарубежные, русские) и жанры по отдельности ---- */
const mixTab = m => m.tab || m.name;
const FREE_GENRES = GENRES.filter(g => !MIXES.includes(g)); // «Русские» — уже среди смесей
let freeBack = null;
function freeRow(g, isMix) {
  const { free, freeNow } = genreData(g.id), b = document.createElement("button");
  b.className = "list-row";
  const started = freeNow?.state.guesses.length && !freeNow.state.done;
  b.innerHTML = '<span class="lr-tx"><span class="lr-name"></span><span class="lr-sub"></span></span>';
  b.querySelector(".lr-name").textContent = g.name;
  b.querySelector(".lr-sub").textContent = started ? "Продолжить начатую песню" : free.played ? `Угадано ${free.won} из ${free.played}` : "Ещё не играли";
  b.append(icon("chevron-right"));
  b.onclick = () => { if (isMix) saveMix(g.id); goBack = () => showFree(freeBack); openGenre(g.id, null, isMix); };
  return b;
}
export function showFree(back) {
  freeBack = back;
  $("free-mixes").replaceChildren(...MIXES.map(m => freeRow(m, true)));
  $("free-genres").replaceChildren(...FREE_GENRES.map(g => freeRow(g, false)));
  homeError("");
  show("scr-free");
}
/* Подпись на карточке главного экрана: сколько угадано без лимита во всех смесях и жанрах */
export function freeSummary() {
  let won = 0, played = 0, started = false;
  for (const g of [...MIXES, ...FREE_GENRES]) {
    const { free, freeNow } = genreData(g.id);
    won += free.won; played += free.played;
    started ||= !!(freeNow?.state.guesses.length && !freeNow.state.done);
  }
  return started ? "Продолжить" : played ? `Угадано ${won} из ${played}` : "Начать";
}

/* С главного экрана: жанр id или сначала начатая песня, потом первая несыгранная */
export function openGuess(back, id = null) {
  goBack = back;
  return openGenre(id || (nextToPlay() || GENRES[0]).id);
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
  field.reset();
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
  const m = span("day-m", "");
  m.append(icon(MARK[p] || "play"));
  b.append(span("day-n", "#" + n), span("day-d", date), m);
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
  if (free) withIcon($("g-num"), "infinity", genre.name, { after: true });
  else $("g-num").textContent = `${archive ? "Архив: " : ""}${genre.name} #${dayNumber(day)}`;
  $("g-num").setAttribute("aria-label", free ? genre.name + ", без лимита" : $("g-num").textContent);
  $("g-next").hidden = free;
  withIcon($("g-back"), "arrow-left", archive ? "Дни" : free ? "Назад" : "Меню");
  $("g-back").setAttribute("aria-label", archive ? "К прошлым дням" : free ? "К выбору «Без лимита»" : "В меню");
  $("g-left").textContent = state.done ? (state.won ? "Угадано!" : "Не угадано") : `Попытка ${n + 1}/${TRIES}`;
  renderTabs();
  renderBar();
  renderTries();
  renderForm();
  renderPast();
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
    b.textContent = label;
    if (mark) b.append(icon(mark));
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
  withIcon($("g-play"), on ? "stop" : "play");
  $("g-play").setAttribute("aria-label", on ? "Остановить" : "Слушать " + seconds(clipSeconds()));
  $("g-hint").textContent = "Слушать " + seconds(clipSeconds());
  withIcon($("ge-play"), playing === "full" ? "stop" : "play", playing === "full" ? "Стоп" : "30" + NB + "секунд");
}

function renderTries() {
  const { state } = G, list = $("g-tries");
  list.innerHTML = "";
  for (let k = 0; k < (state.done ? state.guesses.length : TRIES); k++) {
    const g = state.guesses[k], li = document.createElement("li");
    if (g) {
      const [iconName, label] = ROW[g.type];
      li.className = g.type;
      const ic = span("ic", "");
      ic.append(icon(iconName));
      li.append(ic, g.song ? songText(g.song, "tx") : span("tx", "Пропуск"));
      if (label) li.append(span("tag", label));
    } else {
      li.className = k === state.guesses.length ? "now" : "empty";
      if (li.className === "now") li.append(span("ic", String(k + 1)), span("tx", seconds(GUESS_STEPS[k]) + " — ваш ответ?"));
    }
    list.appendChild(li);
  }
}
function span(cls, text) { const s = document.createElement("span"); s.className = cls; s.textContent = text; return s; }

function renderForm() {
  const { state } = G, action = actionFor(state, field.picked);
  $("g-form").hidden = state.done;
  $("g-result").hidden = !state.done;
  if (state.done) return;
  field.render();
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
  const picked = field.picked;
  if (picked && alreadyGuessed(G.state, picked)) { say("Эта песня уже была — выберите другую"); return; }
  if (!picked && field.hasText()) {
    // В поле остался текст: скорее всего, игрок хотел ответить, а не пропустить
    say("Выберите песню из списка подсказок или очистите поле, чтобы пропустить");
    $("g-input").focus();
    return;
  }
  hush();
  G.state = applyTry(G.state, picked, G.answer);
  if (G.free) saveFree(G.genre.id, G.answer, G.state);
  else (G.archive ? saveArchive : saveToday)(G.genre.id, G.state);
  field.reset();
  render();
  const last = G.state.guesses[G.state.guesses.length - 1].type;
  if (G.state.done) { say(G.state.won ? "Верно!" : "Попытки закончились"); openEnd(); checkAchievements(); return; }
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
  // Пока сыграно мало — подсказка вместо столбиков с нулями
  const hint = chartHint(stats.played, { free });
  if (hint) { $("ge-dist").replaceChildren(Object.assign(document.createElement("p"), { className: "d-hint-chart", textContent: hint })); }
  const max = Math.max(1, ...stats.dist);
  if (!hint) $("ge-dist").replaceChildren(...stats.dist.map((n, k) => {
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
const field = createSongInput(
  { input: $("g-input"), list: $("g-list"), ac: $("g-ac"), picked: $("g-picked"), pickedSong: $("g-picked-song"), clear: $("g-clear") },
  {
    songs: allSongs, say,
    onChange(song) {
      renderForm();
      if (song) $("g-action").focus(); // следующий Enter отправит ответ, а на телефоне закроется клавиатура
    }
  }
);

/* ---- События (один раз при загрузке модуля) ---- */
$("g-back").onclick = leave;
$("g-play").onclick = playClip;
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
$("ge-close").onclick = () => $("g-end").close();
$("g-end").addEventListener("click", e => { if (e.target === $("g-end")) $("g-end").close(); });
$("g-end").addEventListener("close", () => { if (G) hush(); });
