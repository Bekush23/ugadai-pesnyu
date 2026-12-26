/* Тесты уровней сложности: варианты, очки, ответ текстом, рекорды, место отрывка */
import { test, assert, assertEqual } from "./harness.js";
import { LEVELS, LEVEL_IDS, levelOf, describeLevel, clipStart } from "../js/levels.js";
import { optionsFor, similarOptions, createGame, startRound, submitAnswer, scoreFor, recordKey, applyRecord, SIMILAR_YEARS } from "../js/game.js";
import { artistsOf, sharesArtist } from "../js/tracks.js";

let nextId = 1;
const song = (artist, year) => {
  const id = nextId++;
  return { id, title: "Song " + id, key: "song " + id, artist, artistKey: artist.toLowerCase(), year, preview: "p" + id, art: "", url: "" };
};
const silent = () => {};
const distinctArtists = opts => new Set(opts.flatMap(artistsOf)).size === opts.flatMap(artistsOf).length;

/* 40 исполнителей по 4 песни, годы 1970–2019: у каждого исполнителя свой год */
const POOL = Array.from({ length: 40 }, (_, i) => Array.from({ length: 4 }, () => song("Artist " + i, 1970 + Math.floor(i * 1.25)))).flat();

test("уровни: четыре уровня с нужными длинами, временем и множителями", () => {
  assertEqual(LEVEL_IDS, ["easy", "medium", "hard", "expert"]);
  assertEqual(LEVEL_IDS.map(id => LEVELS[id].clip), [10, 5, 2, 2]);
  assertEqual(LEVEL_IDS.map(id => LEVELS[id].mult), [1, 1.5, 2, 3]);
  assertEqual(levelOf("nonsense").id, "easy");
  assert(describeLevel(LEVELS.medium).includes("×1,5"));
});

test("лёгкий: 4 варианта, разные исполнители", () => {
  for (let i = 0; i < 50; i++) {
    const c = POOL[i * 3];
    const o = optionsFor(POOL, c, "artists", { warn: silent });
    assertEqual(o.length, 4);
    assert(o.includes(c) && distinctArtists(o));
  }
});

test(`средний: неверные варианты в пределах ±${SIMILAR_YEARS} лет, исполнители разные`, () => {
  for (let i = 0; i < 60; i++) {
    const c = POOL[(i * 7) % POOL.length];
    const o = similarOptions(POOL, c, { warn: silent });
    assertEqual(o.length, 4);
    assert(o.includes(c) && distinctArtists(o), "исполнители повторились");
    for (const t of o) assert(Math.abs(t.year - c.year) <= SIMILAR_YEARS, `${t.year} далеко от ${c.year}`);
  }
});

test("средний: если близких по году мало, добираем самыми близкими", () => {
  const pool = [song("A", 1990), song("B", 1991), song("C", 2010), song("D", 2015), song("E", 1960)];
  const o = similarOptions(pool, pool[0], { warn: silent });
  const years = o.filter(t => t !== pool[0]).map(t => t.year).sort();
  assertEqual(years, [1991, 2010, 2015]);
});

test("средний: у песни без года — варианты как на лёгком", () => {
  const pool = [song("A"), song("B"), song("C"), song("D"), song("E")];
  const o = similarOptions(pool, pool[0], { warn: silent });
  assertEqual(o.length, 4);
  assert(distinctArtists(o));
});

test("сложный: все 4 варианта — песни одного исполнителя", () => {
  for (let i = 0; i < 40; i++) {
    const c = POOL[i * 4 + 1];
    const o = optionsFor(POOL, c, "sameArtist", { warn: silent });
    assertEqual(o.length, 4);
    assert(o.every(t => sharesArtist(t, c)), "чужой исполнитель");
    assertEqual(new Set(o.map(t => t.key)).size, 4, "одна песня дважды");
  }
});

test("сложный: если у исполнителя меньше 4 песен — варианты как на среднем", () => {
  const pool = [...POOL, song("Lonely", 1990), song("Lonely", 1991)];
  const c = pool[pool.length - 1];
  const o = optionsFor(pool, c, "sameArtist", { warn: silent });
  assertEqual(o.length, 4);
  assert(distinctArtists(o), "должны быть разные исполнители");
  for (const t of o) assert(Math.abs(t.year - c.year) <= SIMILAR_YEARS);
});

test("эксперт: вариантов нет", () => {
  assertEqual(optionsFor(POOL, POOL[0], "none"), []);
});

test("игра по артисту: на любом уровне варианты — его песни", () => {
  const pool = Array.from({ length: 8 }, () => song("Solo", 2000));
  for (const kind of ["artists", "similar", "sameArtist"]) assertEqual(optionsFor(pool, pool[0], kind, { artistMode: true }).length, 4);
});

test("очки: множитель уровня и окно ответа", () => {
  assertEqual(scoreFor(0, 1).pts, 1000);
  assertEqual(scoreFor(0, 1, { window: 10, mult: 1.5 }).pts, 1500);
  assertEqual(scoreFor(5, 1, { window: 10, mult: 2 }).pts, 1000);
  assertEqual(scoreFor(10, 1, { window: 20, mult: 3 }).pts, 1500);
  assertEqual(scoreFor(30, 1, { window: 20, mult: 3 }).pts, 300, "минимум 100 тоже умножается");
  assertEqual(scoreFor(0, 6, { mult: 2 }).pts, 3000, "серия +50% и множитель");
});

test("игра: уровень задаёт варианты и очки раунда", () => {
  const g = createGame({ mode: { type: "cat", id: "x" }, label: "X", recKey: "x", pool: POOL, level: "hard", warn: silent });
  const { track, options } = startRound(g);
  assert(options.every(t => sharesArtist(t, track)));
  const r = submitAnswer(g, options.indexOf(track), 0);
  assert(r.ok);
  assertEqual(r.pts, 2000);
});

test("эксперт: ответ текстом — верный, исполнитель верный, мимо, время вышло", () => {
  const g = createGame({ mode: { type: "cat", id: "x" }, label: "X", recKey: "x", pool: POOL, rounds: 4, level: "expert", warn: silent });
  let { track } = startRound(g);
  assertEqual(g.current.options, []);
  let r = submitAnswer(g, { artist: track.artist, title: track.title }, 2);
  assert(r.ok && !r.partial);
  assertEqual(r.pts, 2700, "20 с на ответ, ×3");

  g.round++; ({ track } = startRound(g));
  r = submitAnswer(g, { artist: track.artist, title: "Совсем другая" }, 1);
  assert(!r.ok && r.partial && !r.timeout);

  g.round++; ({ track } = startRound(g));
  r = submitAnswer(g, { artist: "Someone Else", title: "Other" }, 1);
  assert(!r.ok && !r.partial);

  g.round++; startRound(g);
  r = submitAnswer(g, null, 20);
  assert(!r.ok && r.timeout);
  assertEqual(g.correct, 1);
  assertEqual(g.streak, 0);
});

test("рекорды: лёгкий уровень — прежние ключи, остальные — свои", () => {
  assertEqual(recordKey({ type: "cat", id: "rock" }), "rock");
  assertEqual(recordKey({ type: "cat", id: "rock" }, "", "easy"), "rock");
  assertEqual(recordKey({ type: "cat", id: "rock" }, "", "expert"), "rock@expert");
  assertEqual(recordKey({ type: "artist" }, "Queen", "hard"), "artist:queen@hard");
  const { records, isNew } = applyRecord({ rock: 5000, all: 5000 }, "rock@medium", 3000, "all@medium");
  assert(isNew);
  assertEqual(records, { rock: 5000, all: 5000, "rock@medium": 3000, "all@medium": 3000 });
});

test("место отрывка: целиком в превью; без randomStart — в первых 15 с", () => {
  for (const r of [0, 0.5, 0.999]) {
    const s = clipStart(30, 5, true, () => r);
    assert(s >= 0 && s + 5 <= 30, "вылез за конец: " + s);
    assert(clipStart(30, 10, false, () => r) <= 15);
  }
  assert(clipStart(30, 2, true, () => 0.999) > 25, "случайное место — по всему превью");
  assertEqual(clipStart(NaN, 2, true, () => 0), 0);
  assertEqual(clipStart(1, 2, true, () => 0.9), 0, "превью короче отрывка — с начала");
});

test("сложный: правильные ответы — у исполнителей, у которых хватает песен на 4 варианта", () => {
  // 12 исполнителей по 5 песен и 20 исполнителей по 2 песни
  const big = Array.from({ length: 12 }, (_, i) => Array.from({ length: 5 }, () => song("Big " + i, 2000))).flat();
  const small = Array.from({ length: 20 }, (_, i) => Array.from({ length: 2 }, () => song("Small " + i, 2000))).flat();
  for (let run = 0; run < 20; run++) {
    const g = createGame({ mode: { type: "cat", id: "x" }, label: "X", recKey: "x", pool: [...small, ...big], level: "hard", warn: silent });
    assert(g.answers.every(t => t.artist.startsWith("Big")), "ответ у исполнителя с 2 песнями");
    for (let r = 0; r < g.total; r++) { g.round = r; const { track, options } = startRound(g); assert(options.every(o => sharesArtist(o, track))); }
  }
});
