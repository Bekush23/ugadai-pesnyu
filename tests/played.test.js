/* Тесты памяти о сыгранном: свежий пул, сброс старых, исполнители прошлой партии */
import { test, assert, assertEqual } from "./harness.js";
import { beginGame, rememberRound, freshPool, normalizeEntry, songId } from "../js/played.js";
import { createGame } from "../js/game.js";
import { artistsOf } from "../js/tracks.js";

let nextId = 1;
const song = artist => {
  const id = nextId++;
  return { id, title: "Song " + id, key: "song " + id, artist, artistKey: artist.toLowerCase(), preview: "p" + id, art: "", url: "" };
};
const category = (artists, per) => artists.flatMap(a => Array.from({ length: per }, () => song(a)));
const ARTISTS = Array.from({ length: 30 }, (_, i) => "Artist " + i);
const silent = () => {};

/* Сыграть партию и запомнить её ответы, как это делает main.js */
function playGame(pool, entry, rounds = 10) {
  entry = beginGame(entry);
  const g = createGame({ mode: { type: "cat", id: "x" }, label: "X", recKey: "x", pool, rounds, memory: entry, warn: silent });
  for (const t of g.answers) entry = rememberRound(entry, t);
  return { game: g, entry };
}

test("память: испорченные данные не ломают игру", () => {
  assertEqual(normalizeEntry(null), { keys: [], last: [], cur: [] });
  assertEqual(normalizeEntry({ keys: "x", last: [1, "a"], cur: {} }), { keys: [], last: ["a"], cur: [] });
});

test("память: хранит не больше лимита, самые старые уходят", () => {
  let e = beginGame(null);
  const songs = category(["A"], 7);
  for (const t of songs) e = rememberRound(e, t, 5);
  assertEqual(e.keys, songs.slice(2).map(songId));
});

test("память: повторная песня переезжает в конец, а не дублируется", () => {
  const [a, b] = category(["A"], 2);
  const e = rememberRound(rememberRound(rememberRound(null, a), b), a);
  assertEqual(e.keys, [songId(b), songId(a)]);
});

test("память: сыгранные песни не попадают в свежий пул", () => {
  const pool = category(ARTISTS, 2);
  let e = null;
  for (const t of pool.slice(0, 20)) e = rememberRound(e, t);
  const { pool: fresh } = freshPool(pool, e, 10);
  assertEqual(fresh.length, pool.length - 20);
  assert(fresh.every(t => !e.keys.includes(songId(t))));
});

test("память: если свежих не хватает, возвращаются самые старые", () => {
  const pool = category(ARTISTS.slice(0, 6), 2); // 12 песен
  let e = null;
  for (const t of pool.slice(0, 8)) e = rememberRound(e, t); // свежих 4
  const { pool: fresh } = freshPool(pool, e, 10);
  assertEqual(fresh.length, 10);
  // Вернулись 6 самых старых, 2 последние сыгранные по-прежнему исключены
  assert(fresh.includes(pool[0]) && fresh.includes(pool[5]));
  assert(!fresh.includes(pool[6]) && !fresh.includes(pool[7]));
});

test("память: песни, пропавшие из пула, не мешают", () => {
  const pool = category(ARTISTS.slice(0, 3), 4);
  const gone = category(["Gone"], 50);
  let e = null;
  for (const t of gone) e = rememberRound(e, t);
  assertEqual(freshPool(pool, e, 10).pool.length, pool.length);
});

test("память: 10 партий подряд по 10 раундов — ни одного повтора ответа", () => {
  const pool = category(ARTISTS, 5); // 150 песен
  let e = null;
  const seen = new Set();
  for (let i = 0; i < 10; i++) {
    const r = playGame(pool, e);
    e = r.entry;
    for (const t of r.game.answers) {
      assert(!seen.has(songId(t)), `песня ${t.title} повторилась в партии ${i + 1}`);
      seen.add(songId(t));
    }
  }
});

test("память: после исчерпания пула игра продолжается без потерь раундов", () => {
  const pool = category(ARTISTS.slice(0, 12), 1); // 12 песен, 10 раундов
  let e = null;
  for (let i = 0; i < 5; i++) {
    const r = playGame(pool, e);
    e = r.entry;
    assertEqual(r.game.total, 10);
  }
});

test("память: исполнители прошлой партии не повторяются, пока есть другие", () => {
  const pool = category(ARTISTS, 3); // 30 исполнителей, по 10 на партию
  for (let run = 0; run < 20; run++) {
    const a = playGame(pool, null);
    const prev = new Set(a.game.answers.flatMap(artistsOf));
    const b = playGame(pool, a.entry);
    assert(b.game.answers.flatMap(artistsOf).every(x => !prev.has(x)), "исполнитель из прошлой партии вернулся");
  }
});

test("память: исполнитель прошлой партии звучит, если без него не набрать раундов", () => {
  const pool = category(ARTISTS.slice(0, 12), 3); // 12 исполнителей
  const a = playGame(pool, null);
  const b = playGame(pool, a.entry);
  assertEqual(b.game.total, 10);
  assertEqual(new Set(b.game.answers.flatMap(artistsOf)).size, 10, "в партии исполнители всё равно разные");
});

test("память: запасные треки — сначала свежие", () => {
  const pool = category(ARTISTS, 2);
  let e = null;
  for (const t of pool.slice(0, 30)) e = rememberRound(e, t);
  const g = createGame({ mode: { type: "cat", id: "x" }, label: "X", recKey: "x", pool, memory: beginGame(e), warn: silent });
  const played = new Set(e.keys);
  const firstPlayed = g.spare.findIndex(t => played.has(songId(t)));
  assert(firstPlayed > 0 && g.spare.slice(firstPlayed).every(t => played.has(songId(t))), "свежие и сыгранные перемешались");
});
