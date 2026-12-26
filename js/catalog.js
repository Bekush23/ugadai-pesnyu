/* Подбор песен для игры: категории (по вшитым номерам) и поиск по артисту */
import { CATS } from "./categories.js";
import { GENRES, songOfDay } from "./genres.js";
import { sameText } from "./translit.js";
import { songIndex } from "./search.js";
import { pickFree, pickStore } from "./unlimited.js";
import { PER_ARTIST, MIN_ARTIST_POOL } from "./config.js";
import { itunes } from "./itunes.js";
import { storeOf, storeForQuery, DEFAULT_STORE } from "./stores.js";
import { cacheGet, cacheSet } from "./storage.js";
import { shuffle, norm, hasWords, isGood, toTrack, dedupe, capPerArtist } from "./tracks.js";

const LOOKUP_CHUNK = 150; // столько номеров влезает в один запрос lookup

/* Сырые ответы iTunes по списку номеров → Map(trackId → результат). opts: { country, onRetry } */
async function lookupIds(ids, opts = {}) {
  const found = await lookupIn(ids, opts);
  // Чего нет в магазине категории, спрашиваем в основном: например, Полины Гагариной в RU нет
  const rest = ids.filter(id => !found.get(id)?.previewUrl);
  if (rest.length && (opts.country || DEFAULT_STORE) !== DEFAULT_STORE) {
    try {
      for (const [id, r] of await lookupIn(rest, { ...opts, country: DEFAULT_STORE })) found.set(id, r);
    } catch (e) {
      if (!found.size) throw e; // остальные песни есть — играем без недостающих
    }
  }
  return found;
}

async function lookupIn(ids, opts) {
  const found = new Map();
  for (let i = 0; i < ids.length; i += LOOKUP_CHUNK) {
    const d = await itunes({ id: ids.slice(i, i + LOOKUP_CHUNK).join(","), entity: "song" }, "lookup", opts);
    for (const r of d.results || []) if (r.kind === "song") found.set(r.trackId, r);
  }
  return found;
}

/* Трек категории или жанра. В магазинах других стран имена записаны вразнобой, поэтому там берём свои */
const ownTrack = (r, cat, id, { artist, title }) =>
  toTrack(cat.country ? { ...r, artistName: artist, trackName: title } : r, id);

/* Пул песен категории. Пропавшие из iTunes треки просто не попадут в игру,
   а в консоль выведется подсказка запустить tools/check-tracks.html */
export async function buildCategoryPool(catId, { onProgress, onRetry } = {}) {
  const cat = CATS[catId];
  // В ключе — число треков: список пополнили, и старый кэш (без новых песен и годов) не подходит
  const ck = `cat:${catId}:${cat.tracks.length}`;
  let list = cacheGet(ck);
  if (!list) {
    const found = await lookupIds(cat.tracks.map(t => t[0]), { country: storeOf(cat), onRetry });
    list = [];
    let missing = 0;
    for (const [id, artist, title, year] of cat.tracks) {
      const r = found.get(id);
      if (!r || !r.previewUrl) { missing++; continue; }
      const t = ownTrack(r, cat, catId, { artist, title });
      if (year) t.year = year; // год оригинала из наших данных, не из iTunes
      list.push(t);
    }
    if (missing) {
      console.warn(`[Угадай песню] «${cat.name}»: ${missing} из ${cat.tracks.length} треков недоступны в iTunes. ` +
                   `Список — на странице tools/check-tracks.html`);
    }
    // Повторов в наших списках нет (это проверяют тесты), а две разные «Невесты» нужны обе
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
  const found = await lookupIds(cat.tracks.map(t => t[0]), { ...opts, country: storeOf(cat) });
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
  const d = await itunes({ term: query, entity: "song", attribute: "artistTerm", limit: 200 }, "search",
    { country: storeForQuery(query), onRetry });
  const res = (d.results || []).filter(r => r.kind === "song");
  if (!res.length) return { pool: [], name: query };
  // Основной артист — самый частый artistId среди треков, где имя похоже на запрос
  const counts = new Map();
  const nq = norm(query);
  for (const r of res) {
    const n = norm(r.artistName);
    if (!n) continue;
    const w = sameText(n, nq) ? 4 : n.includes(nq) || nq.includes(n) ? 1 : 0;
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

/* ---- Угадывание по попыткам ---- */

const SPARE = 4; // запасных песен на случай, если основной нет в iTunes

/* Песня жанра в этот день → { track, answer }: track — из iTunes (звук, обложка), answer — строка
   нашего списка, с ней сравниваем ответ. За один запрос загружаем все жанры дня из того же магазина: у iTunes лимит.
   Нет основной песни — берём следующую по списку, одинаково у всех игроков. */
export async function loadGenreTrack(genre, day, { onRetry } = {}) {
  const key = id => `guess:${day}:${id}`;
  const hit = cacheGet(key(genre.id));
  if (hit) return hit;
  const country = storeOf(genre);
  const rows = GENRES.filter(g => storeOf(g) === country).map(g => ({ g, songs: Array.from({ length: SPARE + 1 }, (_, off) => songOfDay(g, day, off)) }));
  const found = await lookupIds([...new Set(rows.flatMap(r => r.songs.map(s => s.id)))], { country, onRetry });
  let result = null;
  for (const { g, songs } of rows) {
    const answer = songs.find(s => found.get(s.id)?.previewUrl);
    if (!answer) continue;
    const value = { answer, track: ownTrack(found.get(answer.id), g, g.id, answer) };
    cacheSet(key(g.id), value);
    if (g.id === genre.id) result = value;
  }
  if (!result) throw new Error("no-song");
  return result;
}

const FREE_BATCH = 10; // столько песен «Без лимита» узнаём у iTunes за один запрос
const freeByStore = {}; // магазин → Map(номер песни → track или null, если её там нет)

/* Песня «Без лимита» → { track, answer }. song — продолжить начатую, иначе случайная новая;
   skip — номера, которые сейчас выдавать нельзя */
export async function loadFreeTrack(genre, { song = null, recent = [], skip = new Set() }, { onRetry } = {}) {
  const source = s => s.country ? s : genre; // в смеси жанров магазин указан у песни
  const country = song ? storeOf(source(song)) : pickStore(genre.songs, s => storeOf(source(s)));
  const freeTracks = freeByStore[country] ??= new Map();
  const lookup = async songs => {
    const need = songs.filter(s => !freeTracks.has(s.id));
    if (!need.length) return;
    const found = await lookupIds(need.map(s => s.id), { country, onRetry });
    for (const s of need) freeTracks.set(s.id, found.get(s.id)?.previewUrl ? ownTrack(found.get(s.id), source(s), genre.id, s) : null);
  };
  if (song) {
    await lookup([song]);
    if (freeTracks.get(song.id)) return { track: freeTracks.get(song.id), answer: song };
  }
  const next = seen => {
    const ids = genre.songs.map(s => s.id);
    const elsewhere = genre.songs.filter(s => storeOf(source(s)) !== country).map(s => s.id);
    return pickFree(genre.songs, seen, {
      skip: new Set([...skip, ...elsewhere, ...ids.filter(id => freeTracks.get(id) === null)]),
      ready: new Set(ids.filter(id => freeTracks.get(id)))
    });
  };
  for (let tries = 0; tries < 3; tries++) {
    const answer = next(recent);
    if (!answer) break;
    if (!freeTracks.has(answer.id)) {
      // Заодно спрашиваем про случайные песни на потом: у iTunes лимит запросов
      const spare = shuffle(genre.songs.filter(s => storeOf(source(s)) === country && !freeTracks.has(s.id) && s.id !== answer.id));
      await lookup([answer, ...spare.slice(0, FREE_BATCH - 1)]);
    }
    if (freeTracks.get(answer.id)) return { track: freeTracks.get(answer.id), answer };
  }
  throw new Error("no-song");
}

/* Все песни игры для подсказок */
let index = null;
export const allSongs = () => index ??= songIndex([
  ...Object.values(CATS).flatMap(c => c.tracks.map(([, artist, title]) => ({ artist, title }))),
  ...GENRES[0].songs
]);
