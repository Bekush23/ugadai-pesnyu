/* Жанры угадывания по попыткам и песня дня для каждого из них */
import { CATS } from "./categories.js";
import { DAILY_SONGS } from "./daily-songs.js";
import { DAY_ZERO } from "./days.js";
import { SCHEDULES } from "./schedules/index.js";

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
export const genreById = id => GENRES.find(g => g.id === id);

/* Песня жанра в этот день. offset — запасная, если основной нет в iTunes: сдвиг одинаков
   у всех игроков, поэтому песня остаётся общей */
export function songOfDay(genre, day, offset = 0) {
  const n = genre.schedule.length;
  return genre.schedule[(((day - DAY_ZERO + offset) % n) + n) % n];
}
