/* Тесты режима «Без лимита» */
import { test, assert, assertEqual } from "./harness.js";
import { pickFree, remember, repeatGap } from "../js/unlimited.js";
import { GENRES } from "../js/genres.js";
import { FREE_ARTIST_GAP } from "../js/config.js";
import { sharesArtist } from "../js/tracks.js";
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
