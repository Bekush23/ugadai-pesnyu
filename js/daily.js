/* Логика ежедневного режима «Песня дня». Только данные: без DOM, звука и сети. */
import { norm, cleanTitle, normalizeArtist, parseArtists } from "./tracks.js";

/* Длина фрагмента на каждой попытке, сек. Ошибка или пропуск открывают следующий шаг */
export const STAGES = [1, 2, 4, 7, 11, 16];
export const MAX_TRIES = STAGES.length;

const DAY_MS = 86_400_000;
/* День №1 — 21 декабря 2026 (UTC) */
export const DAY_ZERO = Date.UTC(2026, 11, 21) / DAY_MS;

/* ---- Дата ---- */

/* Номер дня по UTC: у всех игроков в мире один и тот же, меняется в полночь UTC */
export function utcDay(date = new Date()) {
  return Math.floor(date.getTime() / DAY_MS);
}

/* Номер «Песни дня» для показа: #1, #2, … */
export const dayNumber = (date = new Date()) => utcDay(date) - DAY_ZERO + 1;

/* Сколько миллисекунд до следующей песни (полночь UTC) */
export function msUntilNextDay(date = new Date()) {
  return (utcDay(date) + 1) * DAY_MS - date.getTime();
}

/* "05:07:09" */
export function formatCountdown(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const p = n => String(n).padStart(2, "0");
  return `${p(Math.floor(s / 3600))}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`;
}

/* Индекс песни дня в списке длиной len. offset — сдвиг, если песня недоступна в iTunes.
   Список уже перемешан, поэтому подряд идущие дни берут подряд идущие строки:
   повторов нет, пока список не кончится, а новые песни в конце не меняют прошлые дни. */
export function dailyIndex(date, len, offset = 0) {
  const n = utcDay(date) - DAY_ZERO + offset;
  return ((n % len) + len) % len;
}

/* ---- Сравнение ответа ---- */

/* Название в простом виде: регистр, «The», скобки вроде (Remastered), feat., пунктуация */
export function normalizeTitle(t) {
  return norm(cleanTitle(t)
    .replace(/[\(\[][^\)\]]*[\)\]]/g, " ")   // любые скобки: (Remastered), (feat. X), [Live]
    .replace(/\s+-\s+.*$/, ""))               // хвост « - Single Version»
    .replace(/^the /, "").trim();
}

/* Расстояние Дамерау–Левенштейна: сколько букв нужно заменить, вставить, удалить
   или переставить местами соседние («Bohemain» → «Bohemian» — одна ошибка, а не две) */
export function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
}

/* Сколько опечаток прощаем: короткие слова — строго, длинные — мягче */
const allowedTypos = len => len <= 4 ? 0 : len <= 7 ? 1 : len <= 14 ? 2 : 3;

const fuzzyEqual = (a, b) => !!a && !!b && levenshtein(a, b) <= allowedTypos(Math.max(a.length, b.length));

/* Разбираем ввод игрока: "Исполнитель — Название", "Исполнитель - Название" или просто "Название" */
export function parseGuess(text) {
  const parts = String(text || "").split(/\s+[—–-]\s+/);
  if (parts.length >= 2) return { artist: parts[0], title: parts.slice(1).join(" - ") };
  return { artist: null, title: parts[0] };
}

/* Засчитываем ли ответ. Если исполнитель указан, он тоже должен совпасть
   (иначе «Happy» любого исполнителя засчитывалась бы за «Happy» Pharrell).
   knownTitles — Set нормализованных названий всех песен игры: если игрок ввёл
   точное название ДРУГОЙ известной песни («Love Yourself» вместо «Lose Yourself»),
   это не опечатка, а другой ответ — не засчитываем. */
export function checkGuess(text, track, knownTitles = null) {
  const g = parseGuess(text);
  const guess = normalizeTitle(g.title), want = normalizeTitle(track.title);
  if (guess !== want && knownTitles?.has(guess)) return false;
  const titleOk = fuzzyEqual(guess, want);
  if (!titleOk) return false;
  if (!g.artist) return true;
  const wantArtists = parseArtists(track.artist);
  const given = parseArtists(g.artist);
  return given.some(a => wantArtists.some(w => fuzzyEqual(a, w)));
}

/* Есть ли введённая песня в списке игры (опечатки прощаем так же, как в ответе).
   Нет — это не ответ, а случайный текст: попытку за него не снимаем.
   songs: [{ artist, title }], track — песня дня: её название в iTunes может чуть
   отличаться от списка, поэтому верный ответ принимаем в любом случае. */
export function isKnownSong(text, songs, track = null) {
  return (!!track && checkGuess(text, track)) || songs.some(s => checkGuess(text, s));
}

/* Какую подсказку берёт Enter: выбранную стрелками, а если не выбрана — первую.
   count — сколько подсказок открыто, active — номер выбранной или -1. Нет подсказок — -1 */
export const enterChoice = (count, active) => count ? Math.max(0, active) : -1;

/* ---- Состояние дня ----
   { day, guesses: [{ type: "wrong" | "skip" | "correct", text }], done, won } */
export function newDailyState(day) {
  return { day, guesses: [], done: false, won: false };
}

/* Сколько секунд фрагмента открыто сейчас */
export const currentStage = state => STAGES[Math.min(state.guesses.length, MAX_TRIES - 1)];

/* Ответ или пропуск (text = null). Возвращает новое состояние (старое не меняем) */
export function applyGuess(state, text, track, knownTitles = null) {
  if (state.done) return state;
  const type = text == null ? "skip" : (checkGuess(text, track, knownTitles) ? "correct" : "wrong");
  const guesses = [...state.guesses, { type, text: text ?? null }];
  const won = type === "correct";
  const done = won || guesses.length >= MAX_TRIES;
  return { ...state, guesses, done, won };
}

/* Этот же неверный ответ уже был (не тратим попытку повторно) */
export function alreadyTried(state, text) {
  const n = normalizeTitle(parseGuess(text).title) + "|" + normalizeArtist(parseGuess(text).artist || "");
  return state.guesses.some(g => g.text && normalizeTitle(parseGuess(g.text).title) + "|" +
    normalizeArtist(parseGuess(g.text).artist || "") === n);
}

/* ---- «Поделиться»: сетка эмодзи без спойлера ---- */
const EMOJI = { wrong: "🟥", skip: "⬛", correct: "🟩" };

export function shareText(state, num, url = "", archive = false) {
  const cells = state.guesses.map(g => EMOJI[g.type]);
  while (cells.length < MAX_TRIES) cells.push("⬜");
  const score = state.won ? `${state.guesses.length}/${MAX_TRIES}` : `X/${MAX_TRIES}`;
  return [`🎵 Угадай песню — день #${num}${archive ? " (архив)" : ""}  ${score}`, `🔊${cells.join("")}`, url].filter(Boolean).join("\n");
}

/* ---- Статистика ----
   { played, won, streak, maxStreak, dist: [6 чисел — побед с 1-й…6-й попытки], lastWonDay, lastDay } */
export function emptyStats() {
  return { played: 0, won: 0, streak: 0, maxStreak: 0, dist: [0, 0, 0, 0, 0, 0], lastWonDay: null, lastDay: null };
}

/* Учитываем законченный день. Один день считается один раз */
export function updateStats(stats, state) {
  if (!state.done || stats.lastDay === state.day) return stats;
  const s = { ...stats, dist: [...stats.dist], played: stats.played + 1, lastDay: state.day };
  if (state.won) {
    s.won++;
    s.dist[state.guesses.length - 1]++;
    s.streak = stats.lastWonDay === state.day - 1 ? stats.streak + 1 : 1;
    s.maxStreak = Math.max(s.maxStreak, s.streak);
    s.lastWonDay = state.day;
  } else {
    s.streak = 0;
  }
  return s;
}

/* Серия для показа: если вчера не выиграли (и сегодня ещё нет) — серия прервалась */
export function visibleStreak(stats, today) {
  return stats.lastWonDay === today || stats.lastWonDay === today - 1 ? stats.streak : 0;
}

export const winRate = s => s.played ? Math.round(100 * s.won / s.played) : 0;

/* ---- Архив ----
   Всё хранилище режима: { stats, today, days }.
   days: { номер дня: { ...состояние, live } }. live: true — день сыгран вовремя и уже учтён
   в общей статистике; false — сыгран из архива, в общую статистику и серию не идёт. */
export const dayDate = day => new Date(day * DAY_MS);

/* Приводим сохранённое к текущему дню. Наступил новый день — вчерашний уходит в days;
   если он не закончен, его можно доиграть в архиве с того же места. */
export function rollover(data, day) {
  let stats = { ...emptyStats(), ...(data?.stats || {}) };
  const days = { ...(data?.days || {}) };
  const saved = data?.today;
  // Подстраховка: день закончен, но в статистику не попал (например, закрыли вкладку)
  if (saved?.done && (stats.lastDay ?? -1) < saved.day) stats = updateStats(stats, saved);
  if (saved?.day === day) return { stats, today: saved, days };
  if (saved?.guesses?.length && saved.day < day && !days[saved.day]) days[saved.day] = { ...saved, live: saved.done };
  return { stats, today: newDailyState(day), days };
}

/* Прошедшие дни от нового к старому: [{ day, num, state | null }] */
export function archiveDays(days, today) {
  const out = [];
  for (let day = today - 1; day >= DAY_ZERO; day--) out.push({ day, num: day - DAY_ZERO + 1, state: days[day] || null });
  return out;
}

/* Статистика архива: только дни, сыгранные из архива */
export function archiveStats(days) {
  const s = { played: 0, won: 0, dist: [0, 0, 0, 0, 0, 0] };
  for (const d of Object.values(days)) {
    if (d.live || !d.done) continue;
    s.played++;
    if (d.won) { s.won++; s.dist[d.guesses.length - 1]++; }
  }
  return s;
}
