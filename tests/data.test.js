/* Тесты данных категорий (js/categories.js) */
import { test, assert, assertEqual } from "./harness.js";
import { CATS } from "../js/categories.js";
import { ROUNDS } from "../js/config.js";
import { parseArtists } from "../js/tracks.js";

test("Категории: у каждого трека есть номер, исполнитель и название", () => {
  for (const [id, cat] of Object.entries(CATS)) {
    for (const t of cat.tracks) {
      assert(Number.isInteger(t[0]) && t[0] > 0, `${id}: плохой номер ${t[0]}`);
      assert(t[1] && t[2], `${id}: нет исполнителя или названия у ${t[0]}`);
    }
  }
});

test("Категории: номера треков не повторяются внутри категории", () => {
  for (const [id, cat] of Object.entries(CATS)) {
    const ids = cat.tracks.map(t => t[0]);
    assertEqual(new Set(ids).size, ids.length, id);
  }
});

test("Десятилетия: у каждого трека указан год, и он внутри десятилетия", () => {
  for (const [id, cat] of Object.entries(CATS)) {
    if (!cat.years) continue;
    for (const [tid, artist, title, year] of cat.tracks) {
      assert(Number.isInteger(year), `${id}: нет года у «${title}» (${artist})`);
      assert(year >= cat.years[0] && year <= cat.years[1], `${id}: «${title}» (${artist}) — ${year} вне ${cat.years.join("–")}`);
    }
  }
});

test(`Категории: хватает разных исполнителей на ${ROUNDS} раундов без повторов`, () => {
  for (const [id, cat] of Object.entries(CATS)) {
    const artists = new Set(cat.tracks.map(t => parseArtists(t[1])[0]));
    assert(artists.size >= ROUNDS + 3, `${id}: всего ${artists.size} исполнителей — нужно хотя бы ${ROUNDS + 3}`);
  }
});
