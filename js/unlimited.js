/* «Без лимита»: выбор следующей случайной песни жанра. Только расчёты. */
import { FREE_ARTIST_GAP } from "./config.js";
import { sharesArtist } from "./tracks.js";

/* Сколько последних песен помнить и не повторять: до 60, но не больше половины жанра */
export const repeatGap = songs => Math.min(60, Math.floor(songs.length / 2));

/* songs — песни жанра, recent — номера уже звучавших (новые в конце),
   skip — номера, которые нельзя выдать (сегодняшняя песня, нет в iTunes),
   ready — уже загруженные: при прочих равных берём их, чтобы реже спрашивать iTunes.
   Среди 10 песен подряд исполнители не повторяются, даже в совместных треках. Если выбрать
   не из чего, правило ослабляется понемногу. Нет ни одной песни — null. */
export function pickFree(songs, recent, { skip = new Set(), ready = new Set() } = {}, random = Math.random) {
  const byId = new Map(songs.map(s => [s.id, s]));
  const allowed = songs.filter(s => !skip.has(s.id));
  const heard = new Set(recent.slice(-repeatGap(songs)));
  const fresh = allowed.filter(s => !heard.has(s.id));
  const last = recent.map(id => byId.get(id)).filter(Boolean);
  let ok = [];
  for (let gap = FREE_ARTIST_GAP - 1; gap >= 0 && !ok.length; gap--) {
    const near = gap ? last.slice(-gap) : [];
    ok = fresh.filter(s => !near.some(p => sharesArtist(p, s)));
  }
  if (!ok.length) ok = allowed;
  const loaded = ok.filter(s => ready.has(s.id));
  if (loaded.length) ok = loaded;
  return ok.length ? ok[Math.floor(random() * ok.length)] : null;
}

/* Из какого магазина брать следующую песню. В «Все» русских песен раз в пять меньше, поэтому сначала
   выбираем магазин (шансы равны), а потом песню: русские и зарубежные звучат примерно поровну */
export function pickStore(songs, storeOfSong, random = Math.random) {
  const stores = [...new Set(songs.map(storeOfSong))];
  return stores[Math.floor(random() * stores.length)];
}

/* Запомнить песню как прозвучавшую */
export const remember = (songs, recent, id) => [...recent, id].slice(-Math.max(repeatGap(songs), FREE_ARTIST_GAP));
