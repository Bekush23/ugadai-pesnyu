/* Тесты логики игры: исполнители, подбор ответов и вариантов, очки */
import { test, assert, assertEqual } from "./harness.js";
import { parseArtists, normalizeArtist, sharesArtist, artistsOf, cleanTitle, titleKey } from "../js/tracks.js";
import { pickAnswers, pickOptions, createGame, startRound, submitAnswer, nextRound, scoreFor, applyRecord, replaceCurrent } from "../js/game.js";

/* ---- Тестовые данные ---- */
let nextId = 1;
const song = (artist, title = "Song " + nextId) => {
  const id = nextId++;
  return { id, title, key: "song " + id, artist, artistKey: artist.toLowerCase(), preview: "p" + id, art: "", url: "" };
};
/* Категория: artists × perArtist песен */
const category = (artists, perArtist = 3) => artists.flatMap(a => Array.from({ length: perArtist }, () => song(a)));

const BIG = [
  "Eminem", "Rihanna", "Drake", "Adele", "Queen", "Nirvana", "The Weeknd", "Dua Lipa",
  "Sia", "Coldplay", "Muse", "Lorde", "Avicii", "Usher", "Akon"
];

/* Нет ли общих исполнителей внутри списка треков */
function hasRepeats(tracks) {
  const seen = new Set();
  for (const t of tracks) for (const a of artistsOf(t)) { if (seen.has(a)) return true; seen.add(a); }
  return false;
}
const silent = () => {};

/* ---- Разбор исполнителей ---- */
test("parseArtists: совместные треки разбираются на участников", () => {
  assertEqual(parseArtists("Eminem feat. Rihanna"), ["eminem", "rihanna"]);
  assertEqual(parseArtists("Eminem ft. Rihanna"), ["eminem", "rihanna"]);
  assertEqual(parseArtists("Nelly featuring City Spud"), ["nelly", "city spud"]);
  assertEqual(parseArtists("Lady Gaga & Bradley Cooper"), ["lady gaga", "bradley cooper"]);
  assertEqual(parseArtists("Beyoncé, JAY-Z & Childish Gambino"), ["beyonce", "jay z", "childish gambino"]);
  assertEqual(parseArtists("Calvin Harris x Dua Lipa"), ["calvin harris", "dua lipa"]);
  assertEqual(parseArtists("Ariana Grande with The Weeknd"), ["ariana grande", "weeknd"]);
  assertEqual(parseArtists("Eminem (feat. Rihanna)"), ["eminem", "rihanna"]);
});

test("parseArtists: одиночные имена не ломаются", () => {
  assertEqual(parseArtists("Lil Nas X"), ["lil nas x"]);
  assertEqual(parseArtists("AC/DC"), ["ac dc"]);
  assertEqual(parseArtists("P!nk"), ["pink"]);
  assertEqual(parseArtists(""), []);
});

test("normalizeArtist: регистр, The, пробелы, диакритика", () => {
  assertEqual(normalizeArtist("The Weeknd"), "weeknd");
  assertEqual(normalizeArtist("  the   KILLERS "), "killers");
  assertEqual(normalizeArtist("Beyoncé"), "beyonce");
  assertEqual(normalizeArtist("JAŸ-Z"), normalizeArtist("JAY-Z"));
});

test("sharesArtist: любое пересечение — повтор", () => {
  assert(sharesArtist(song("Eminem feat. Rihanna"), song("Rihanna")), "Eminem feat. Rihanna ↔ Rihanna");
  assert(sharesArtist(song("The Killers"), song("Killers")), "The Killers ↔ Killers");
  assert(sharesArtist(song("Calvin Harris x Dua Lipa"), song("Dua Lipa & Elton John")), "Dua Lipa в обоих");
  assert(!sharesArtist(song("Nelly"), song("Nelly Furtado")), "Nelly ≠ Nelly Furtado");
});

/* ---- Правильные ответы ---- */
test("pickAnswers: 10 раундов без повторов исполнителей (500 игр)", () => {
  for (let i = 0; i < 500; i++) {
    const pool = category(BIG, 3);
    const { answers } = pickAnswers(pool, 10, { warn: silent });
    assertEqual(answers.length, 10, "раундов");
    assert(!hasRepeats(answers), "повтор: " + answers.map(t => t.artist).join(", "));
    assertEqual(new Set(answers.map(t => t.key)).size, 10, "разные песни");
  }
});

test("pickAnswers: совместный трек считается песней обоих", () => {
  for (let i = 0; i < 500; i++) {
    const pool = [...category(BIG, 2), song("Eminem feat. Rihanna"), song("Drake & Rihanna"), song("Rihanna x Sia")];
    const { answers } = pickAnswers(pool, 10, { warn: silent });
    assert(!hasRepeats(answers), "повтор: " + answers.map(t => t.artist).join(", "));
  }
});

test("pickAnswers: маленькая категория — повторы редкие и равномерные, есть предупреждение", () => {
  for (let i = 0; i < 300; i++) {
    const warnings = [];
    const pool = category(["Queen", "Nirvana", "Muse", "Oasis"], 5);
    const { answers } = pickAnswers(pool, 10, { warn: m => warnings.push(m) });
    assertEqual(answers.length, 10, "игра не сломалась");
    assertEqual(new Set(answers.map(t => t.key)).size, 10, "песни не повторяются");
    const counts = {};
    answers.forEach(t => { counts[t.artist] = (counts[t.artist] || 0) + 1; });
    assert(Math.max(...Object.values(counts)) <= 3, "максимум ceil(10/4)=3 раза: " + JSON.stringify(counts));
    assertEqual(warnings.length, 1, "одно предупреждение");
  }
});

test("pickAnswers: хватает исполнителей — предупреждения нет", () => {
  const warnings = [];
  pickAnswers(category(BIG, 2), 10, { warn: m => warnings.push(m) });
  assertEqual(warnings.length, 0);
});

test("pickAnswers: режим «по артисту» — один исполнитель, песни разные", () => {
  const pool = category(["Coldplay"], 14);
  const { answers, spare } = pickAnswers(pool, 10, { uniqueArtists: false, warn: silent });
  assertEqual(answers.length, 10);
  assertEqual(new Set(answers.map(t => t.key)).size, 10, "песни разные");
  assertEqual(spare.length, 4, "запас");
});

/* ---- Варианты ответа ---- */
test("pickOptions: 4 кнопки, исполнители не повторяются (500 раундов)", () => {
  const pool = [...category(BIG, 3), song("Eminem feat. Rihanna"), song("Drake & Adele")];
  for (let i = 0; i < 500; i++) {
    const correct = pool[i % pool.length];
    const opts = pickOptions(pool, correct, { warn: silent });
    assertEqual(opts.length, 4, "кнопок");
    assertEqual(opts.filter(o => o.key === correct.key).length, 1, "ровно один правильный");
    assert(!hasRepeats(opts), "повтор на кнопках: " + opts.map(t => t.artist).join(" | "));
  }
});

test("pickOptions: мало исполнителей — неверные никогда не от исполнителя правильного", () => {
  const pool = category(["Queen", "Muse"], 6);
  for (let i = 0; i < 300; i++) {
    const correct = pool[i % pool.length];
    const opts = pickOptions(pool, correct, { warn: silent });
    assertEqual(opts.length, 4, "кнопок");
    assertEqual(new Set(opts.map(t => t.key)).size, 4, "песни разные");
    opts.filter(o => o !== correct).forEach(o => assert(!sharesArtist(o, correct), "совпал с правильным: " + o.artist));
  }
});

test("pickOptions: режим «по артисту» — 4 разные песни", () => {
  const pool = category(["Adele"], 8);
  const opts = pickOptions(pool, pool[0], { artistMode: true });
  assertEqual(opts.length, 4);
  assertEqual(new Set(opts.map(t => t.key)).size, 4);
});

/* ---- Игра целиком ---- */
test("Полная игра: 10 раундов, ни правильные ответы, ни кнопки не повторяют исполнителей", () => {
  for (let n = 0; n < 100; n++) {
    const game = createGame({ mode: { type: "cat", id: "t" }, label: "", recKey: "t", pool: category(BIG, 3), warn: silent });
    do {
      const { track, options } = startRound(game);
      assert(!hasRepeats(options), "кнопки");
      submitAnswer(game, options.indexOf(track), 1);
    } while (nextRound(game));
    assert(!hasRepeats(game.history.map(h => h.track)), "правильные ответы");
    assertEqual(game.correct, 10);
  }
});

test("Замена битого превью не создаёт повтор исполнителя", () => {
  for (let n = 0; n < 200; n++) {
    const game = createGame({ mode: { type: "cat", id: "t" }, label: "", recKey: "t", pool: category(BIG, 3), warn: silent });
    game.round = 4;
    assertEqual(replaceCurrent(game), "replaced");
    assert(!hasRepeats(game.answers), "после замены: " + game.answers.map(t => t.artist).join(", "));
  }
});

/* ---- Очки и рекорды ---- */
test("scoreFor: скорость и бонус за серию (не больше +50%)", () => {
  assertEqual(scoreFor(0, 1), { pts: 1000, bonus: 0 });
  assertEqual(scoreFor(10, 1).pts, 100, "минимум 100");
  assertEqual(scoreFor(5, 3).pts, 600, "500 × 1.2");
  assertEqual(scoreFor(5, 20).pts, 750, "бонус ограничен 50%");
});

test("applyRecord: новый рекорд и общий рекорд", () => {
  const r = applyRecord({ all: 100, pop: 50 }, "pop", 300);
  assert(r.isNew); assertEqual(r.prevBest, 50); assertEqual(r.records, { all: 300, pop: 300 });
  assert(!applyRecord({ pop: 999 }, "pop", 10).isNew, "меньше рекорда — не рекорд");
});

/* ---- Названия ---- */
test("cleanTitle / titleKey: хвосты версий не мешают", () => {
  assertEqual(cleanTitle("Bohemian Rhapsody - Remastered 2011"), "Bohemian Rhapsody");
  assertEqual(cleanTitle("Love Story (Taylor's Version)"), "Love Story");
  assertEqual(titleKey('Happy (From "Despicable Me 2")'), "happy");
  assertEqual(titleKey("See You Again (feat. Charlie Puth)"), titleKey("See You Again"));
});
