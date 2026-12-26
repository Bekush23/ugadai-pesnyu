/* Режим «Выживание»: играем, пока не будет 3 ошибок, отрывок с каждым раундом короче.
   Только данные: без DOM и звука. Партия — обычная игра классики (js/game.js) уровня «Средний»
   (похожие варианты, случайное место отрывка) с жизнями и длиной отрывка по раундам. */
import { createGame, nextRound } from "./game.js";

export const SURVIVAL_LIVES = 3;
// Раунды 1–3 по 10 с, потом 7, 5, 3, 2 и дальше по 1 с
const CLIPS = [10, 10, 10, 7, 5, 3, 2];
export const SURVIVAL_LAST_CLIP = 1;
// Столько песен готовим сразу; дальше добираем из запаса
const BATCH = 40;
// Сколько секунд на ответ: столько же, сколько на среднем
export const SURVIVAL_ANSWER_SEC = 10;

/* Длина отрывка в раунде round (с нуля) */
export const survivalClip = round => CLIPS[round] ?? SURVIVAL_LAST_CLIP;

export function createSurvival({ catId, label, pool, memory = null, warn }) {
  const game = createGame({
    mode: { type: "survival", id: catId }, label, recKey: survivalKey(catId),
    pool, rounds: Math.min(BATCH, pool.length), memory, level: "medium", warn
  });
  game.lives = SURVIVAL_LIVES;
  game.level = { ...game.level, answer: SURVIVAL_ANSWER_SEC };
  return game;
}

export const isSurvival = game => game.mode.type === "survival";
export const survivalKey = catId => "survival:" + catId;

/* После ответа: ошибка забирает жизнь. true — партия окончена */
export function loseLifeIf(game, result) {
  if (!result.ok) game.lives = Math.max(0, game.lives - 1);
  return game.lives === 0;
}

/* Следующий раунд. Песни кончились — добираем из запаса (сначала свежие, потом сыгранные).
   false — играть больше нечего (жизни кончились или пул исчерпан целиком) */
export function nextSurvivalRound(game) {
  if (game.lives === 0) return false;
  if (game.round + 1 >= game.answers.length && game.spare.length) {
    game.answers.push(game.spare.shift());
    game.total = game.answers.length;
  }
  return nextRound(game);
}

/* Сколько раундов продержался: все сыгранные раунды, включая последний, с третьей ошибкой */
export const survivedRounds = game => game.history.length;

/* «23 раунда» по-русски */
export function roundsWord(n) {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return `${n} раунд`;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return `${n} раунда`;
  return `${n} раундов`;
}

/* Сердечки: ❤️ — оставшиеся жизни, 🖤 — потерянные */
export const hearts = lives => "❤️".repeat(lives) + "🖤".repeat(SURVIVAL_LIVES - lives);

/* «Поделиться»: 🎵 Выживание · Рок · 23 раунда, сердечки и ход партии без названий песен */
export function shareSurvivalText(game, label, url = "") {
  return [
    `🎵 Выживание · ${label} · ${roundsWord(survivedRounds(game))} ${hearts(game.lives)}`,
    game.history.map(h => h.ok ? "✅" : "❌").join(""),
    url
  ].filter(Boolean).join("\n");
}

/* Рекорд — число раундов, по каждой категории свой (объект не мутируем) */
export function applySurvivalRecord(records, catId, rounds) {
  const key = survivalKey(catId);
  const prevBest = records[key] || 0;
  const isNew = rounds > prevBest;
  return { records: isNew ? { ...records, [key]: rounds } : records, isNew, prevBest };
}
