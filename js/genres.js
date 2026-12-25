/* Жанры угадывания по попыткам и песня дня для каждого из них */
import { CATS } from "./categories.js";
import { DAILY_SONGS } from "./daily-songs.js";
import { DAY_ZERO } from "./days.js";
import { SCHEDULES } from "./schedules/index.js";
import { sameSong } from "./guess.js";
import { normalizeTitle, sharesArtist } from "./tracks.js";

const toSong = ([id, artist, title]) => ({ id, artist, title });
const byId = Object.fromEntries(Object.entries(CATS).map(([cat, c]) => [cat, new Map(c.tracks.map(t => [t[0], toSong(t)]))]));

/* Порядок вкладок. country — магазин iTunes (stores.js), songs — все песни жанра, schedule — песни по дням (день №1 — первая) */
const genre = (id, name) => ({ id, name, country: CATS[id].country, songs: [...byId[id].values()], schedule: SCHEDULES[id].map(n => byId[id].get(n)) });
const hits = DAILY_SONGS.map(toSong);
export const GENRES = [
  { id: "hits", name: "Хиты", songs: hits, schedule: hits }, // бывшая «Песня дня»
  genre("pop", "Поп"),
  genre("rock", "Рок"),
  genre("hiphop", "Хип-хоп"),
  genre("y2000", "2000-е"),
  genre("y2010", "2010-е"),
  genre("legends", "Легенды"),
  genre("russian", "Русские")
];

/* ---- «Без лимита» на главном экране: песни нескольких жанров вперемешку ---- */

/* Песни жанров одним списком. Одна и та же песня бывает в нескольких жанрах — берём её один раз.
   country остаётся у каждой песни: в смеси они из разных магазинов */
function mixSongs(parts) {
  const byTitle = new Map(), out = [];
  for (const g of parts) for (const s of g.songs) {
    const key = normalizeTitle(s.title), same = byTitle.get(key) || [];
    if (same.some(x => sameSong(x, s))) continue;
    byTitle.set(key, [...same, s]);
    out.push(g.country ? { ...s, country: g.country } : s);
  }
  return out;
}
const mix = (id, tab, name, parts) => {
  let songs = null; // собираем, только когда понадобится
  return { id, tab, name, parts, get songs() { return songs ??= mixSongs(parts); } };
};
const russian = GENRES.find(g => g.id === "russian");
/* Порядок кнопок. У «Русских» песни и статистика общие с вкладкой жанра */
export const MIXES = [
  mix("mix-all", "Все", "Все песни", GENRES),
  mix("mix-foreign", "Зарубежные", "Зарубежные", GENRES.filter(g => g !== russian)),
  russian
];
export const genreById = id => GENRES.find(g => g.id === id) || MIXES.find(g => g.id === id);

/* Номера, которые «Без лимита» сегодня не выдаёт: иначе он раскрыл бы песни дня */
export function songsOfToday(genre, day) {
  const today = (genre.parts || [genre]).map(g => songOfDay(g, day));
  return new Set(genre.songs.filter(s => today.some(t => sharesArtist(t, s) && sameSong(t, s))).map(s => s.id));
}

/* Песня жанра в этот день. offset — запасная, если основной нет в iTunes: сдвиг одинаков
   у всех игроков, поэтому песня остаётся общей */
export function songOfDay(genre, day, offset = 0) {
  const n = genre.schedule.length;
  return genre.schedule[(((day - DAY_ZERO + offset) % n) + n) % n];
}
