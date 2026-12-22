/* Подбор песен для игры: категории и поиск по артисту */
import { CATS } from "./categories.js";
import { PER_ARTIST, MIN_POOL, MIN_ARTIST_POOL } from "./config.js";
import { itunes } from "./itunes.js";
import { cacheGet, cacheSet } from "./storage.js";
import {
  shuffle, norm, hasWords, startsWithArtist, titleKey,
  isGood, yearOf, toTrack, dedupe, capPerArtist
} from "./tracks.js";

/* Топ песен артиста через поиск (запасной путь для категорий) */
async function tracksForArtist(artist, cat, years) {
  const ck = "a:" + norm(artist) + (years ? ":" + years.join("-") : "");
  let top = cacheGet(ck);
  if (!top) {
    const d = await itunes({ term: artist, entity: "song", attribute: "artistTerm", limit: 100 });
    let list = (d.results || []).filter(r => isGood(r) && startsWithArtist(r.artistName, artist));
    if (years) list = list.filter(r => { const y = yearOf(r); return y >= years[0] && y <= years[1]; });
    top = dedupe(list.map(r => toTrack(r, cat))).slice(0, 10); // 10 самых популярных
    cacheSet(ck, top);
  }
  return shuffle(top).slice(0, PER_ARTIST);
}

/* Треки по точным номерам: один запрос lookup на всю категорию */
async function tracksByIds(ids, cat) {
  const ck = "ids:" + cat;
  let list = cacheGet(ck);
  if (!list) {
    const d = await itunes({ id: ids.join(","), entity: "song" }, "lookup");
    list = dedupe((d.results || []).filter(r => r.kind === "song" && r.previewUrl).map(r => toTrack(r, cat)));
    if (list.length) cacheSet(ck, list);
  }
  return list;
}

/* Одна песня по названию и артисту */
async function trackForSong([title, artist], cat) {
  const ck = "s:" + norm(title + " " + artist);
  const hit = cacheGet(ck);
  if (hit) return hit;
  const d = await itunes({ term: title + " " + artist, entity: "song", limit: 15 });
  const ok = (d.results || []).filter(r => isGood(r) && hasWords(r.artistName, artist));
  const k = titleKey(title);
  const best = ok.find(r => titleKey(r.trackName) === k) || ok.find(r => titleKey(r.trackName).startsWith(k));
  const res = best ? [toTrack(best, cat)] : [];
  cacheSet(ck, res);
  return res;
}

/* Пул песен категории. onProgress(n) — сколько уже найдено */
export async function buildCategoryPool(catId, onProgress) {
  const cat = CATS[catId];
  if (cat.ids) {
    const jobs = [tracksByIds(cat.ids, catId)];
    if (cat.songs) jobs.push(...shuffle(cat.songs).slice(0, 10).map(s => trackForSong(s, catId)));
    const res = await Promise.allSettled(jobs);
    const all = [];
    res.forEach(r => { if (r.status === "fulfilled") all.push(...r.value); });
    const pool = capPerArtist(shuffle(dedupe(all)), PER_ARTIST);
    onProgress?.(pool.length);
    if (pool.length >= MIN_POOL || !cat.artists) return shuffle(pool);
  }
  // Запасной путь: поиск по артистам категории
  const seen = new Set();
  let pool = [];
  const sources = shuffle(cat.artists);
  const want = 22;
  const batchSize = cat.years ? 8 : 6;
  let i = 0;
  while (pool.length < want && i < sources.length) {
    const batch = sources.slice(i, i + batchSize); i += batchSize;
    const res = await Promise.allSettled(batch.map(s => tracksForArtist(s, catId, cat.years)));
    const fresh = [];
    res.forEach(r => { if (r.status === "fulfilled") fresh.push(...r.value); });
    pool = pool.concat(dedupe(shuffle(fresh), seen));
    onProgress?.(pool.length);
  }
  return shuffle(pool);
}

/* Пул песен одного артиста по запросу игрока → { pool, name } */
export async function buildArtistPool(query) {
  const ck = "q:" + norm(query);
  const cached = cacheGet(ck);
  if (cached) return { pool: shuffle(cached.pool), name: cached.name };
  const r = await fetchArtistPool(query);
  if (r.pool.length >= MIN_ARTIST_POOL) cacheSet(ck, r);
  return r;
}

async function fetchArtistPool(query) {
  const d = await itunes({ term: query, entity: "song", attribute: "artistTerm", limit: 200 });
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
