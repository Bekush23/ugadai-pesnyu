/* Подбор песен для игры: категории (по вшитым номерам) и поиск по артисту */
import { CATS } from "./categories.js";
import { DAILY_SONGS } from "./daily-songs.js";
import { dailyIndex, utcDay, normalizeTitle } from "./daily.js";
import { PER_ARTIST, MIN_ARTIST_POOL } from "./config.js";
import { itunes } from "./itunes.js";
import { cacheGet, cacheSet } from "./storage.js";
import { shuffle, norm, hasWords, isGood, toTrack, dedupe, capPerArtist, normalizeArtist } from "./tracks.js";

const LOOKUP_CHUNK = 150; // столько номеров влезает в один запрос lookup

/* Сырые ответы iTunes по списку номеров → Map(trackId → результат) */
async function lookupIds(ids, opts) {
  const found = new Map();
  for (let i = 0; i < ids.length; i += LOOKUP_CHUNK) {
    const d = await itunes({ id: ids.slice(i, i + LOOKUP_CHUNK).join(","), entity: "song" }, "lookup", opts);
    for (const r of d.results || []) if (r.kind === "song") found.set(r.trackId, r);
  }
  return found;
}

/* Пул песен категории. Пропавшие из iTunes треки просто не попадут в игру,
   а в консоль выведется подсказка запустить tools/check-tracks.html */
export async function buildCategoryPool(catId, { onProgress, onRetry } = {}) {
  const cat = CATS[catId];
  const ck = "cat:" + catId;
  let list = cacheGet(ck);
  if (!list) {
    const found = await lookupIds(cat.tracks.map(t => t[0]), { onRetry });
    list = [];
    let missing = 0;
    for (const [id, , , year] of cat.tracks) {
      const r = found.get(id);
      if (!r || !r.previewUrl) { missing++; continue; }
      const t = toTrack(r, catId);
      if (year) t.year = year; // год оригинала из наших данных, не из iTunes
      list.push(t);
    }
    if (missing) {
      console.warn(`[Угадай песню] «${cat.name}»: ${missing} из ${cat.tracks.length} треков недоступны в iTunes. ` +
                   `Список — на странице tools/check-tracks.html`);
    }
    list = dedupe(list);
    if (list.length) cacheSet(ck, list);
  }
  if (cat.years) list = list.filter(t => !t.year || (t.year >= cat.years[0] && t.year <= cat.years[1]));
  const pool = shuffle(capPerArtist(shuffle(list), PER_ARTIST));
  onProgress?.(pool.length);
  return pool;
}

/* Для страницы проверки: какие треки категории пропали из iTunes или потеряли превью */
export async function checkCategory(catId, opts) {
  const cat = CATS[catId];
  const found = await lookupIds(cat.tracks.map(t => t[0]), opts);
  const rows = cat.tracks.map(([id, artist, title, year]) => ({ id, artist, title, year }));
  return {
    total: rows.length,
    missing: rows.filter(t => !found.has(t.id)),
    noPreview: rows.filter(t => found.has(t.id) && !found.get(t.id).previewUrl)
  };
}

/* Пул песен одного артиста по запросу игрока → { pool, name } */
export async function buildArtistPool(query, { onRetry } = {}) {
  const ck = "q:" + norm(query);
  const cached = cacheGet(ck);
  if (cached) return { pool: shuffle(cached.pool), name: cached.name };
  const r = await fetchArtistPool(query, onRetry);
  if (r.pool.length >= MIN_ARTIST_POOL) cacheSet(ck, r);
  return r;
}

async function fetchArtistPool(query, onRetry) {
  const d = await itunes({ term: query, entity: "song", attribute: "artistTerm", limit: 200 }, "search", { onRetry });
  const res = (d.results || []).filter(r => r.kind === "song");
  if (!res.length) return { pool: [], name: query };
  // Основной артист — самый частый artistId среди треков, где имя похоже на запрос
  const counts = new Map();
  const nq = norm(query);
  for (const r of res) {
    const n = norm(r.artistName);
    const w = (n === nq ? 3 : 0) + (n.includes(nq) || nq.includes(n) ? 1 : 0);
    if (!w) continue;
    const c = counts.get(r.artistId) || { n: 0, name: r.artistName };
    c.n += w; counts.set(r.artistId, c);
  }
  let mainId = null, mainName = query, top = 0;
  for (const [id, c] of counts) if (c.n > top) { top = c.n; mainId = id; mainName = c.name; }
  if (mainId == null) return { pool: [], name: query };
  const list = res.filter(r => isGood(r) && (r.artistId === mainId || hasWords(r.artistName, mainName)));
  return { pool: shuffle(dedupe(list.map(r => toTrack(r, "artist")))), name: mainName };
}

/* ---- Ежедневный режим ---- */

/* Песня дня. Если трек пропал из iTunes или без превью — берём следующий по списку.
   Сдвиг одинаков у всех игроков, поэтому песня дня у всех остаётся общей. */
export async function loadDailyTrack(date = new Date(), { onRetry } = {}) {
  const ck = "daily:" + utcDay(date);
  const hit = cacheGet(ck);
  if (hit) return hit;
  const ids = [];
  for (let off = 0; off < 5; off++) ids.push(DAILY_SONGS[dailyIndex(date, DAILY_SONGS.length, off)][0]);
  const found = await lookupIds(ids, { onRetry });
  const r = ids.map(id => found.get(id)).find(r => r && r.previewUrl);
  if (!r) throw new Error("no-daily");
  const t = toTrack(r, "daily");
  cacheSet(ck, t);
  return t;
}

/* Подсказки для поля ввода: все песни игры в виде «Исполнитель — Название».
   known — нормализованные названия (чтобы отличать опечатку от другой песни) */
let suggestionCache = null;
export function songSuggestions() {
  if (suggestionCache) return suggestionCache;
  const rows = [...Object.values(CATS).flatMap(c => c.tracks), ...DAILY_SONGS];
  const seen = new Set(), items = [], known = new Set();
  for (const [, artist, title] of rows) {
    const key = normalizeArtist(artist) + "|" + normalizeTitle(title);
    known.add(normalizeTitle(title));
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({ artist, title, label: `${artist} — ${title}`, hay: norm(artist + " " + title) });
  }
  items.sort((a, b) => a.label.localeCompare(b.label));
  suggestionCache = { items, known };
  return suggestionCache;
}

/* Поиск подсказок: все слова запроса должны встречаться в «исполнитель название» */
export function findSuggestions(query, limit = 8) {
  const words = norm(query).split(" ").filter(Boolean);
  if (!words.length) return [];
  const { items } = songSuggestions();
  const q = words.join(" ");
  // Сначала то, что начинается с запроса, потом где слово начинается с запроса, потом остальное
  const rank = it => it.hay.startsWith(q) ? 0 : (" " + it.hay).includes(" " + words[0]) ? 1 : 2;
  return items
    .filter(it => words.every(w => it.hay.includes(w)))
    .map(it => ({ it, r: rank(it) }))
    .sort((a, b) => a.r - b.r)
    .slice(0, limit)
    .map(x => x.it.label);
}
