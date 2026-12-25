/* Тесты режима «Без лимита» */
import { test, assert, assertEqual } from "./harness.js";
import { pickFree, pickStore, remember, repeatGap } from "../js/unlimited.js";
import { GENRES, MIXES, genreById, songOfDay, songsOfToday } from "../js/genres.js";
import { storeOf } from "../js/stores.js";
import { sameSong } from "../js/guess.js";
import { DAY_ZERO } from "../js/days.js";
import { FREE_ARTIST_GAP } from "../js/config.js";
import { artistsOf, sharesArtist } from "../js/tracks.js";
import { rollGenre } from "../js/stats.js";

/* Повторяемая «случайность», чтобы тест не падал через раз */
function seeded(seed) {
  return () => (seed = (seed * 48271) % 2147483647) / 2147483647;
}

test("Без лимита: 10 песен подряд без повтора исполнителей, в каждом жанре", () => {
  for (const g of GENRES) {
    const random = seeded(7), played = [];
    let recent = [];
    for (let i = 0; i < 300; i++) {
      const s = pickFree(g.songs, recent, {}, random);
      for (const p of played.slice(-(FREE_ARTIST_GAP - 1))) assert(!sharesArtist(p, s), `${g.name}: ${p.artist} и ${s.artist}`);
      assert(!played.slice(-repeatGap(g.songs)).some(p => p.id === s.id), `${g.name}: повтор ${s.title}`);
      played.push(s);
      recent = remember(g.songs, recent, s.id);
    }
    assert(new Set(played.map(s => s.id)).size > Math.min(300, g.songs.length) * 0.6, `${g.name}: выпадает мало разных песен`);
  }
});

test("Без лимита: запрещённые песни не выпадают, загруженные — в первую очередь", () => {
  const songs = GENRES[1].songs, keep = songs[5];
  const skip = new Set(songs.filter(s => s !== keep).map(s => s.id));
  assertEqual(pickFree(songs, [], { skip }).id, keep.id);
  assertEqual(pickFree(songs, [keep.id], { skip }).id, keep.id, "лучше повтор, чем ничего");
  assertEqual(pickFree(songs, [], { ready: new Set([keep.id]) }).id, keep.id);
  assertEqual(pickFree(songs, [], { skip: new Set(songs.map(s => s.id)) }), null);
});

test("Без лимита: начатая песня и список прозвучавших переживают смену дня", () => {
  const freeNow = { song: { id: 1, artist: "A", title: "B" }, state: { day: null, guesses: [], done: false, won: false } };
  const d = rollGenre({ freeNow, recent: [3, 1] }, 20900);
  assertEqual([d.freeNow, d.recent], [freeNow, [3, 1]]);
  assertEqual([rollGenre(undefined, 1).freeNow, rollGenre(undefined, 1).recent], [null, []]);
});

/* ---- Переключатель «Все / Зарубежные / Русские» ---- */
const [all, foreign, russian] = MIXES;

/* Одна и та же песня — всегда общий исполнитель, поэтому сравниваем только песни с общими исполнителями: так в сотни раз быстрее */
const byArtist = new Map();
for (const s of all.songs) for (const a of artistsOf(s)) byArtist.set(a, [...byArtist.get(a) || [], s]);
const near = s => [...new Set(artistsOf(s).flatMap(a => byArtist.get(a) || []))];

test("Смеси: все песни на месте, повторов нет, русские только там, где нужно", () => {
  assertEqual(MIXES.map(m => m.tab || m.name), ["Все", "Зарубежные", "Русские"]);
  assertEqual(MIXES.map(m => genreById(m.id) === m), [true, true, true]);
  assert(russian === genreById("russian"), "«Русские» — та же вкладка, статистика общая");
  assert(!foreign.songs.some(s => s.country), "в «Зарубежных» нет песен из русского магазина");
  assertEqual(all.songs.length, foreign.songs.length + russian.songs.length);
  assertEqual(all.songs.filter(s => storeOf(s) === "RU").length, russian.songs.length);
  for (const a of all.songs) assert(!near(a).some(b => b !== a && sameSong(a, b)), `повтор: ${a.artist} — ${a.title}`);
  for (const g of GENRES) for (const s of g.songs) assert(near(s).some(x => sameSong(x, s)), `потерялась: ${s.title}`);
});

test("Смеси: русские и зарубежные поровну, исполнители не повторяются 10 песен подряд", () => {
  const random = seeded(11), played = [];
  let recent = [];
  for (let i = 0; i < 400; i++) {
    const store = pickStore(all.songs, storeOf, random);
    const s = pickFree(all.songs, recent, { skip: new Set(all.songs.filter(x => storeOf(x) !== store).map(x => x.id)) }, random);
    for (const p of played.slice(-(FREE_ARTIST_GAP - 1))) assert(!sharesArtist(p, s), `${p.artist} и ${s.artist}`);
    played.push(s);
    recent = remember(all.songs, recent, s.id);
  }
  const ru = played.filter(s => storeOf(s) === "RU").length;
  assert(ru > 160 && ru < 240, "русских из 400: " + ru);
});

test("Смеси: сегодняшние песни дня не раскрываются, даже если у них другой номер", () => {
  for (let d = 0; d < 30; d++) {
    const skip = songsOfToday(all, DAY_ZERO + d);
    for (const g of GENRES) {
      const t = songOfDay(g, DAY_ZERO + d);
      assert(near(t).some(s => sameSong(s, t)) && !near(t).some(s => sameSong(s, t) && !skip.has(s.id)), `день ${d + 1}: ${t.title}`);
    }
  }
});
