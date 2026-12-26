/* Память о сыгранном в классике: какие песни уже были правильными ответами.
   Здесь нет DOM и localStorage — только данные, их легко тестировать.

   Запись по категории: { keys, last, cur }
     keys — последние PLAYED_LIMIT правильных ответов, от старых к новым;
     cur  — исполнители текущей (последней начатой) партии;
     last — исполнители партии перед ней: их в новой партии ставим в конец очереди. */
import { artistsOf } from "./tracks.js";
import { PLAYED_LIMIT } from "./config.js";

export const songId = t => String(t.id ?? t.key);

const asList = v => Array.isArray(v) ? v.filter(x => typeof x === "string") : [];

/* Приводим сохранённое к правильному виду: данные могли испортиться */
export function normalizeEntry(raw) {
  return { keys: asList(raw?.keys), last: asList(raw?.last), cur: asList(raw?.cur) };
}

/* Новая партия: исполнители прошлой становятся «недавними» */
export function beginGame(raw) {
  const e = normalizeEntry(raw);
  return { keys: e.keys, last: e.cur.length ? e.cur : e.last, cur: [] };
}

/* Раунд сыгран: запоминаем песню и её исполнителей. Старые записи сверх лимита уходят */
export function rememberRound(raw, track, limit = PLAYED_LIMIT) {
  const e = normalizeEntry(raw);
  const id = songId(track);
  const keys = [...e.keys.filter(k => k !== id), id].slice(-limit);
  const cur = [...new Set([...e.cur, ...artistsOf(track)])];
  return { keys, last: e.last, cur };
}

/* Песни для правильных ответов: пул без недавно сыгранных.
   Если свежих меньше need, возвращаем в игру самые старые из сыгранных,
   ровно столько, сколько не хватает. → { pool, keys }: keys — память без «вернувшихся» песен */
export function freshPool(pool, raw, need) {
  const e = normalizeEntry(raw);
  const inPool = new Set(pool.map(songId));
  // Только то, что ещё есть в пуле: песни, пропавшие из iTunes, место не занимают
  let keys = e.keys.filter(k => inPool.has(k));
  const want = Math.min(need, pool.length);
  const short = want - (pool.length - keys.length);
  if (short > 0) keys = keys.slice(short);
  const played = new Set(keys);
  return { pool: pool.filter(t => !played.has(songId(t))), keys };
}
