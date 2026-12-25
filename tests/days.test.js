/* Тесты дней и поиска в подсказках */
import { test, assert, assertEqual } from "./harness.js";
import { DAY_ZERO, utcDay, dayDate, dayNumber, msUntilNextDay, formatCountdown, archiveDays } from "../js/days.js";
import { findSongs, enterChoice, levenshtein, songIndex } from "../js/search.js";
import { normalizeTitle } from "../js/tracks.js";
import { allSongs } from "../js/catalog.js";
import { GENRES } from "../js/genres.js";
import { sameSong } from "../js/guess.js";

const at = iso => new Date(iso);

test("День по UTC: у всех один, меняется ровно в полночь", () => {
  assertEqual(utcDay(at("2027-03-10T23:59:59.999Z")), utcDay(at("2027-03-10T00:00:00Z")));
  assertEqual(utcDay(at("2027-03-11T00:00:00Z")), utcDay(at("2027-03-10T00:00:00Z")) + 1);
  assertEqual(utcDay(at("2027-01-05T02:00:00+03:00")), utcDay(at("2027-01-04T23:00:00Z")), "часовой пояс не важен");
  assertEqual(dayNumber(utcDay(at("2026-12-21T05:00:00Z"))), 1);
  assertEqual(utcDay(dayDate(DAY_ZERO + 3)), DAY_ZERO + 3);
});

test("Таймер до новых песен", () => {
  assertEqual(msUntilNextDay(at("2027-01-01T23:59:00Z")), 60_000);
  assertEqual(formatCountdown(msUntilNextDay(at("2027-01-01T18:52:51Z"))), "05:07:09");
});

test("Список прошедших дней: от вчера до дня №1", () => {
  assertEqual(archiveDays({ [DAY_ZERO]: { done: true } }, DAY_ZERO + 3).map(d => [d.num, !!d.state]), [[3, false], [2, false], [1, true]]);
  assertEqual(archiveDays({}, DAY_ZERO), []);
});

test("normalizeTitle: регистр, The, скобки, пунктуация", () => {
  assertEqual(normalizeTitle("Bohemian Rhapsody (Remastered 2011)"), "bohemian rhapsody");
  assertEqual(normalizeTitle("The Real Slim Shady"), normalizeTitle("real slim shady"));
  assertEqual(normalizeTitle("Mr. Brightside"), normalizeTitle("mr brightside"));
});

test("levenshtein: перестановка соседних букв — одна ошибка", () => {
  assertEqual([levenshtein("kitten", "sitting"), levenshtein("", "abc"), levenshtein("bohemain", "bohemian")], [3, 3, 1]);
});

const first = q => { const r = findSongs(allSongs(), q)[0]; return r && `${r.title} — ${r.artist}`; };

test("Подсказки: по названию, исполнителю, вместе и в любом порядке", () => {
  const want = "Bohemian Rhapsody — Queen";
  for (const q of ["bohem", "BOHEMIAN RHAPSODY", "queen bohemian", "rhapsody queen", "bohemian rhapsody — queen"]) assertEqual(first(q), want, q);
});

test("Подсказки: опечатки прощаются", () => {
  for (const q of ["bohemain", "bohemian rapsody", "quen bohemian"]) assertEqual(first(q), "Bohemian Rhapsody — Queen", q);
  assertEqual(first("skyfal"), "Skyfall — Adele");
});

test("Подсказки: «Легенды» находятся, дефисы и точки писать не обязательно", () => {
  for (const q of ["aha take on me", "a-ha take", "take on me"]) assertEqual(first(q), "Take On Me — a-ha", q);
  assert(findSongs(allSongs(), "aha").every(s => s.artist === "a-ha"), "по «aha» — только a-ha");
  assertEqual(first("cheri lady"), "Cheri, Cheri Lady — Modern Talking");
  assertEqual(first("rasputin"), "Rasputin — Boney M.");
});

test("Подсказки: пусто для случайного текста, кириллицы и пустой строки", () => {
  for (const q of ["", "   ", "zzzqqq", "щщпрст"]) assertEqual(findSongs(allSongs(), q), [], JSON.stringify(q));
  assert(findSongs(allSongs(), "a").length <= 8);
});

test("Каждую песню каждого жанра можно найти и выбрать", () => {
  const index = allSongs();
  for (const g of GENRES) for (const s of g.songs) {
    assert(index.some(it => sameSong(it, s)), `${g.name}: нет в подсказках ${s.artist} — ${s.title}`);
    assert(findSongs(index, `${s.title} ${s.artist}`, 8).some(it => sameSong(it, s)), `${g.name}: не находится ${s.artist} — ${s.title}`);
  }
});

test("Подсказки без повторов", () => {
  assertEqual(songIndex([{ artist: "Adele", title: "Hello" }, { artist: "adele", title: "Hello (Remastered)" }]).length, 1);
});

test("Enter берёт первую подсказку, если стрелками ничего не выбрано", () => {
  assertEqual([enterChoice(8, -1), enterChoice(8, 3), enterChoice(0, -1)], [0, 3, -1]);
});
