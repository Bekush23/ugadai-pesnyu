/* Тесты данных категорий (js/categories.js) */
import { test, assert, assertEqual } from "./harness.js";
import { CATS } from "../js/categories.js";
import { SCHEDULES } from "../js/schedules/index.js";
import { ROUNDS } from "../js/config.js";
import { parseArtists } from "../js/tracks.js";
import { sameSong } from "../js/guess.js";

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

test("Категории: внутри категории нет одной и той же песни под разными номерами", () => {
  for (const [id, cat] of Object.entries(CATS)) {
    cat.tracks.forEach((a, i) => cat.tracks.slice(i + 1).forEach(b =>
      assert(!sameSong({ artist: a[1], title: a[2] }, { artist: b[1], title: b[2] }), `${id}: ${a[1]} — ${a[2]} и ${b[2]}`)));
  }
});

test("Легендарные песни: обязательные исполнители на месте, у каждого 2–4 песни, с «Роком» не пересекаются", () => {
  const byArtist = new Map();
  for (const [, artist, title] of CATS.legends.tracks) {
    byArtist.set(artist, (byArtist.get(artist) || 0) + 1);
    assert(!CATS.rock.tracks.some(r => sameSong({ artist: r[1], title: r[2] }, { artist, title })), `есть и в «Роке»: ${artist} — ${title}`);
  }
  for (const a of ["Queen", "The Beatles", "Michael Jackson", "Frank Sinatra", "Alphaville", "a-ha", "Modern Talking", "Scorpions", "Boney M.", "Roxette"]) {
    assert(byArtist.has(a), "нет исполнителя " + a);
  }
  for (const [a, n] of byArtist) assert(n >= 2 && n <= 4, `${a}: ${n}`);
  assert(!CATS.movies, "«Саундтреки» заменены");
});

test("Русские хиты: 50–62 исполнителя, у каждого 2–4 песни, в других категориях их нет", () => {
  const byArtist = new Map();
  for (const [, artist, title] of CATS.russian.tracks) {
    byArtist.set(artist, (byArtist.get(artist) || 0) + 1);
    for (const [id, cat] of Object.entries(CATS)) {
      if (id === "russian") continue;
      assert(!cat.tracks.some(r => sameSong({ artist: r[1], title: r[2] }, { artist, title })), `есть и в «${cat.name}»: ${artist} — ${title}`);
    }
  }
  for (const a of ["Кино", "Сплин", "Би-2", "Земфира", "Агата Кристи", "Наутилус Помпилиус", "ДДТ", "Мумий Тролль", "Руки Вверх!", "Звери",
    "t.A.T.u.", "Валерий Меладзе", "Ирина Аллегрова", "Вирус!", "Блестящие", "Баста", "Макс Корж", "Монеточка", "Zivert", "JONY", "Тима Белорусских", "Клава Кока"]) {
    assert(byArtist.has(a), "нет исполнителя " + a);
  }
  assert(byArtist.size >= 50 && byArtist.size <= 62, "исполнителей: " + byArtist.size);
  for (const [a, n] of byArtist) assert(n >= 2 && n <= 4, `${a}: ${n}`);
  assert(CATS.russian.tracks.some(t => t[1] === "Полина Гагарина" && t[2] === "Кукушка"), "«Кукушка» остаётся");
});

test("Русские хиты: расписание готово, звучат все песни", () => {
  const ids = CATS.russian.tracks.map(t => t[0]);
  assertEqual(SCHEDULES.russian.length, SCHEDULES.pop.length);
  assert(SCHEDULES.russian.every(id => ids.includes(id)), "в расписании чужой номер");
  assertEqual(new Set(SCHEDULES.russian).size, ids.length, "звучат все песни");
});

test("Категории: у каждой песни есть год оригинала — по нему подбираются похожие варианты", () => {
  for (const [id, cat] of Object.entries(CATS)) {
    for (const [tid, artist, title, year] of cat.tracks) {
      assert(Number.isInteger(year) && year >= 1950 && year <= 2026, `${id}: год ${year} у «${title}» (${artist}, ${tid})`);
    }
  }
});

test("Зарубежные категории: 40–60 исполнителей — меньше повторов", () => {
  for (const id of ["pop", "y2000", "y2010", "rock", "hiphop", "legends"]) {
    const artists = new Set(CATS[id].tracks.map(t => parseArtists(t[1])[0]));
    assert(artists.size >= 40 && artists.size <= 60, `${id}: ${artists.size} исполнителей`);
  }
});
