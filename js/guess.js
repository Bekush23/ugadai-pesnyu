/* Правила угадывания по попыткам. Только данные: без DOM, звука и сети.
   Песня здесь — { id?, artist, title }, как в наших списках.
   Состояние — { day, guesses: [{ type, song }], done, won }.
   type: "wrong" — не та песня и не тот исполнитель, "artist" — исполнитель верный, песня нет,
   "correct" — угадано, "skip" — пропуск (song = null). */
import { GUESS_STEPS } from "./config.js";
import { normalizeTitle } from "./daily.js";
import { sharesArtist } from "./tracks.js";

export const newGuessState = (day = null) => ({ day, guesses: [], done: false, won: false });

/* Сколько секунд открыто сейчас */
export const openSeconds = (state, steps = GUESS_STEPS) => steps[Math.min(state.guesses.length, steps.length - 1)];
export const isLastTry = (state, steps = GUESS_STEPS) => state.guesses.length === steps.length - 1;

/* Одна и та же песня: совпал номер или название вместе с исполнителем
   (одна песня бывает в списках под разными номерами) */
export const sameSong = (a, b) =>
  (a.id != null && a.id === b.id) || (normalizeTitle(a.title) === normalizeTitle(b.title) && sharesArtist(a, b));

/* Совместный трек — песня каждого участника: угадан любой из них — исполнитель верный */
export function judge(song, answer) {
  if (sameSong(song, answer)) return "correct";
  return sharesArtist(song, answer) ? "artist" : "wrong";
}

/* Ответ или пропуск (song = null) → новое состояние (старое не меняем) */
export function applyTry(state, song, answer, steps = GUESS_STEPS) {
  if (state.done) return state;
  const type = song ? judge(song, answer) : "skip";
  const guesses = [...state.guesses, { type, song: song ? { artist: song.artist, title: song.title } : null }];
  const won = type === "correct";
  return { ...state, guesses, won, done: won || guesses.length >= steps.length };
}

/* Эту песню уже называли — попытку второй раз не тратим */
export const alreadyGuessed = (state, song) => state.guesses.some(g => g.song && sameSong(g.song, song));

/* Что делает кнопка под полем: "answer" — песня выбрана, "giveup" — последняя попытка, "skip" */
export const actionFor = (state, song, steps = GUESS_STEPS) =>
  song ? "answer" : isLastTry(state, steps) ? "giveup" : "skip";

/* «Поделиться» без названий: 🎵 Угадай песню · Рок #4 · 3/5 */
const EMOJI = { wrong: "🟥", artist: "🟨", skip: "⬛", correct: "🟩" };
export function shareGuessText({ state, genre, num = null, url = "" }, steps = GUESS_STEPS) {
  const cells = state.guesses.map(g => EMOJI[g.type]);
  while (cells.length < steps.length) cells.push("⬜");
  const score = `${state.won ? state.guesses.length : "X"}/${steps.length}`;
  return [`🎵 Угадай песню · ${genre}${num == null ? "" : " #" + num} · ${score}`, cells.join(""), url].filter(Boolean).join("\n");
}
