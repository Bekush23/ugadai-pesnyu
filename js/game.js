/* Логика классической игры: состояние, варианты ответа, очки, рекорды.
   Здесь нет DOM, звука и таймеров — только данные. Поэтому это легко тестировать. */
import { ROUNDS, CLIP_SEC } from "./config.js";
import { shuffle } from "./tracks.js";

/* Новое состояние игры.
   mode: { type: "cat", id } или { type: "artist", query } */
export function createGame({ mode, label, recKey, pool, rounds = ROUNDS }) {
  const total = Math.min(rounds, pool.length);
  return {
    mode, label, recKey, pool,
    answers: pool.slice(0, total),   // правильные ответы по раундам
    spare: pool.slice(total),        // запас на случай битого превью
    total,
    round: 0,                        // номер текущего раунда, с нуля
    score: 0, streak: 0, bestStreak: 0, correct: 0,
    times: [],                       // время правильных ответов, сек
    history: [],                     // { track, ok, pts } по раундам
    current: null                    // { track, options } текущего раунда
  };
}

export const isArtistMode = game => game.mode.type === "artist";

/* 3 неверных варианта + правильный. По возможности — от разных артистов */
export function pickOptions(pool, correct, sameArtistAllowed = false) {
  const others = pool.filter(t => t.key !== correct.key);
  const diffArtist = shuffle(others.filter(t => sameArtistAllowed || t.artistKey !== correct.artistKey));
  const rest = shuffle(others.filter(t => !diffArtist.includes(t)));
  const chosen = [];
  const usedArtists = new Set([correct.artistKey]);
  for (const t of diffArtist) {
    if (chosen.length >= 3) break;
    if (!sameArtistAllowed && usedArtists.has(t.artistKey)) continue;
    chosen.push(t); usedArtists.add(t.artistKey);
  }
  for (const t of diffArtist.concat(rest)) {
    if (chosen.length >= 3) break;
    if (!chosen.includes(t)) chosen.push(t);
  }
  return shuffle([correct, ...chosen]);
}

/* Готовим текущий раунд: правильный трек и 4 варианта */
export function startRound(game) {
  const track = game.answers[game.round];
  game.current = { track, options: pickOptions(game.pool, track, isArtistMode(game)) };
  return game.current;
}

/* Очки за правильный ответ: 100–1000 за скорость, +10% за каждый ответ серии (макс. +50%) */
export function scoreFor(elapsedSec, streak) {
  const left = Math.max(0, CLIP_SEC - elapsedSec);
  const base = Math.max(100, Math.round(1000 * left / CLIP_SEC));
  const bonus = Math.min(0.5, 0.1 * (streak - 1));
  return { pts: Math.round(base * (1 + bonus)), bonus };
}

/* Правильный ли вариант */
export const isCorrect = (option, track) => !!option && option.key === track.key;

/* Ответ игрока. choice — индекс варианта или -1, если время вышло */
export function submitAnswer(game, choice, elapsedSec) {
  const { track, options } = game.current;
  const ok = choice >= 0 && isCorrect(options[choice], track);
  let pts = 0, bonus = 0;
  if (ok) {
    game.streak++; game.correct++;
    game.bestStreak = Math.max(game.bestStreak, game.streak);
    game.times.push(elapsedSec);
    ({ pts, bonus } = scoreFor(elapsedSec, game.streak));
    game.score += pts;
  } else {
    game.streak = 0;
  }
  game.history.push({ track, ok, pts });
  return { ok, pts, bonus, choice, timeout: choice < 0, track, options };
}

/* Превью не загрузилось: подменяем трек запасным или выкидываем раунд.
   Возвращает "replaced", "skipped" или "finished" */
export function replaceCurrent(game) {
  const spare = game.spare.shift();
  if (spare) { game.answers[game.round] = spare; return "replaced"; }
  game.answers.splice(game.round, 1);
  game.total = game.answers.length;
  return game.round >= game.total ? "finished" : "skipped";
}

/* Переход к следующему раунду. false — игра окончена */
export function nextRound(game) {
  game.round++;
  return game.round < game.total;
}

export const isLastRound = game => game.round + 1 >= game.total;

export function averageTime(game) {
  return game.times.length ? game.times.reduce((a, b) => a + b, 0) / game.times.length : null;
}

/* Обновляем рекорды (объект не мутируем) → { records, isNew, prevBest } */
export function applyRecord(records, recKey, score) {
  const prevBest = records[recKey] || 0;
  const isNew = score > prevBest && score > 0;
  const next = { ...records };
  if (isNew) next[recKey] = score;
  if (score > (next.all || 0)) next.all = score;
  return { records: next, isNew, prevBest };
}
