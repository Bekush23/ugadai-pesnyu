/* Статистика угадывания по попыткам и перенос данных прежней «Песни дня».
   Только данные: без DOM и localStorage.
   Данные жанра: { stats, today, days, free, freeNow, recent }
     stats — статистика песен дня, today — сегодняшнее состояние,
     days  — прошедшие дни { номер: { ...состояние, live } }; live: true — сыгран вовремя
             и учтён в stats, false — сыгран из архива (в stats и серию не идёт),
     free  — статистика режима «Без лимита», freeNow — его начатая песня { song, state } или null,
     recent — номера песен, которые в нём недавно звучали. */
import { GUESS_STEPS } from "./config.js";
import { newGuessState, judge } from "./guess.js";

const TRIES = GUESS_STEPS.length;

export const emptyStats = (tries = TRIES) =>
  ({ played: 0, won: 0, streak: 0, maxStreak: 0, dist: new Array(tries).fill(0), lastWonDay: null, lastDay: null });

/* Распределение под другое число попыток: лишние столбики складываем в последний */
export function fitDist(dist, tries = TRIES) {
  const out = new Array(tries).fill(0);
  (dist || []).forEach((n, i) => { out[Math.min(i, tries - 1)] += n || 0; });
  return out;
}
const fitStats = (s, tries) => ({ ...emptyStats(tries), ...(s || {}), dist: fitDist(s?.dist, tries) });

function count(stats, state, streak) {
  const s = { ...stats, dist: [...stats.dist], played: stats.played + 1, streak };
  if (state.won) { s.won++; s.dist[state.guesses.length - 1]++; }
  s.maxStreak = Math.max(s.maxStreak, streak);
  return s;
}

/* Законченный день. Один день считается один раз */
export function countDay(stats, state) {
  if (!state.done || (stats.lastDay ?? -1) >= state.day) return stats;
  const streak = !state.won ? 0 : stats.lastWonDay === state.day - 1 ? stats.streak + 1 : 1;
  const s = { ...count(stats, state, streak), lastDay: state.day };
  if (state.won) s.lastWonDay = state.day;
  return s;
}

/* Законченная песня «Без лимита»: серия — побед подряд, без привязки к дням */
export const countFree = (stats, state) => state.done ? count(stats, state, state.won ? stats.streak + 1 : 0) : stats;

/* Серия для показа: если вчера не выиграли (и сегодня ещё нет) — серия прервалась */
export const visibleStreak = (stats, today) => stats.lastWonDay === today || stats.lastWonDay === today - 1 ? stats.streak : 0;
export const winRate = s => s.played ? Math.round(100 * s.won / s.played) : 0;

/* Среднее число попыток в угаданных песнях или null */
export function averageTries(stats) {
  return stats.won ? stats.dist.reduce((sum, n, i) => sum + n * (i + 1), 0) / stats.won : null;
}

/* График попыток появляется с CHART_MIN сыгранных: до этого столбики почти пустые.
   → подсказка вместо графика или null. free — «Без лимита» (считаем песни, а не дни) */
export const CHART_MIN = 3;
export function chartHint(played, { free = false } = {}) {
  const left = CHART_MIN - played;
  if (left <= 0) return null;
  const word = free ? (left === 1 ? "песню" : "песни") : (left === 1 ? "день" : "дня");
  return `Сыграйте ещё ${left} ${word}, чтобы увидеть график попыток`;
}

/* Статистика архива: только дни, сыгранные не вовремя */
export function archiveStats(days) {
  return Object.values(days).filter(d => d.done && !d.live).reduce((s, d) => count(s, d, 0), emptyStats());
}

/* ---- Общий счёт на главном экране ----
   all — { жанр: данные }, уже приведённые к сегодняшнему дню (rollGenre) */

/* Угадано песен во всех жанрах: песни дня, прошлые дни из архива и «Без лимита» */
export function guessedTotal(all) {
  let n = 0;
  for (const d of Object.values(all)) {
    n += (d.stats?.won || 0) + (d.free?.won || 0);
    n += Object.values(d.days || {}).filter(s => s.done && s.won && !s.live).length; // сыгранные вовремя уже в stats
  }
  return n;
}

/* Серия дней: сколько дней подряд сыграна (закончена) хотя бы одна песня дня в любом жанре.
   Сегодня ещё не играли — серия не прервана, считаем от вчера */
export function playedDays(all) {
  const played = new Set();
  for (const d of Object.values(all)) {
    if (d.today?.done) played.add(d.today.day);
    for (const s of Object.values(d.days || {})) if (s.done && s.live) played.add(s.day);
  }
  return played;
}
export function dayStreak(all, today) {
  const played = playedDays(all);
  let day = played.has(today) ? today : today - 1, n = 0;
  while (played.has(day)) { n++; day--; }
  return n;
}
/* Лучшая серия дней за всё время (по тем же правилам, что и dayStreak) */
export function bestDayStreak(all) {
  const played = playedDays(all);
  let best = 0;
  for (const day of played) {
    if (played.has(day - 1)) continue; // считаем только от начала каждой серии
    let n = 0;
    while (played.has(day + n)) n++;
    best = Math.max(best, n);
  }
  return best;
}

/* Приводим данные жанра к текущему дню. Вчерашний день уходит в days; если он не закончен,
   его можно доиграть в архиве с того же места */
export function rollGenre(data, day) {
  let stats = fitStats(data?.stats);
  const days = { ...(data?.days || {}) }, free = fitStats(data?.free), saved = data?.today;
  const rest = { days, free, freeNow: data?.freeNow || null, recent: data?.recent || [] };
  // Подстраховка: день закончен, но в статистику не попал (например, закрыли вкладку)
  if (saved?.done) stats = countDay(stats, saved);
  if (saved?.day === day) return { stats, today: saved, ...rest };
  if (saved?.guesses?.length && saved.day < day && !days[saved.day]) days[saved.day] = { ...saved, live: saved.done };
  return { stats, today: newGuessState(day), ...rest };
}

/* ---- Перенос прежней «Песни дня» (6 попыток, ответ текстом) во вкладку «Хиты» ---- */

function convertGuess(g, answer) {
  if (g.type === "skip") return { type: "skip", song: null };
  // Прежний ответ: "Исполнитель — Название" или просто название
  const [first, ...rest] = String(g.text || "").split(/\s+[—–-]\s+/);
  const song = rest.length ? { artist: first, title: rest.join(" - ") } : { artist: "", title: first };
  if (g.type === "correct") return { type: "correct", song: answer ? { artist: answer.artist, title: answer.title } : song };
  // Раньше жёлтых строк не было — узнаём, не угадан ли исполнитель. Прежнюю ошибку верной не делаем
  return { type: answer && judge(song, answer) === "artist" ? "artist" : "wrong", song };
}

function convertState(old, answer, tries) {
  let guesses = (old.guesses || []).map(g => convertGuess(g, answer));
  if (!old.done) guesses = guesses.slice(0, tries - 1);                      // хотя бы одна попытка остаётся
  else if (old.won) guesses = guesses.slice(-tries);                         // победа — последняя строка
  else guesses = guesses.slice(0, tries);
  const state = { day: old.day, guesses, done: !!old.done, won: !!old.won };
  if (old.live != null) state.live = !!old.live;
  return state;
}

/* old — прежнее хранилище { stats, today, days }, answerOf(day) — песня того дня */
export function migrateDaily(old, answerOf, tries = TRIES) {
  const convert = s => convertState(s, answerOf(s.day), tries);
  const data = { stats: fitStats(old?.stats, tries), days: {} };
  for (const [day, s] of Object.entries(old?.days || {})) data.days[day] = convert(s);
  if (old?.today) data.today = convert(old.today);
  return data;
}
