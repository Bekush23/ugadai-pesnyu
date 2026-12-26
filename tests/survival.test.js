/* Тесты «Выживания»: длина отрывка, жизни, бесконечные раунды, рекорд, «Поделиться» */
import { test, assert, assertEqual } from "./harness.js";
import { survivalClip, createSurvival, loseLifeIf, nextSurvivalRound, survivedRounds, roundsWord, hearts, shareSurvivalText, applySurvivalRecord, SURVIVAL_LIVES } from "../js/survival.js";
import { startRound, submitAnswer } from "../js/game.js";
import { sharesArtist } from "../js/tracks.js";
import { beginGame } from "../js/played.js";

let nextId = 1;
const song = (artist, year = 2000) => {
  const id = nextId++;
  return { id, title: "Song " + id, key: "song " + id, artist, artistKey: artist.toLowerCase(), year, preview: "p" + id, art: "", url: "" };
};
const pool = (artists, per) => Array.from({ length: artists }, (_, i) => Array.from({ length: per }, () => song("Artist " + i, 1990 + i % 20))).flat();
const silent = () => {};

/* Сыграть раунд: ok — угадать или ошибиться. → закончилась ли партия */
function play(g, ok) {
  const { track, options } = startRound(g);
  const wrong = options.findIndex(o => o !== track);
  const r = submitAnswer(g, ok ? options.indexOf(track) : wrong, 1);
  return loseLifeIf(g, r);
}

test("выживание: отрывок 10, 10, 10, 7, 5, 3, 2, дальше по 1 с", () => {
  assertEqual(Array.from({ length: 12 }, (_, i) => survivalClip(i)), [10, 10, 10, 7, 5, 3, 2, 1, 1, 1, 1, 1]);
  assertEqual(survivalClip(500), 1);
});

test("выживание: три ошибки — конец, правильные ответы жизни не тратят", () => {
  const g = createSurvival({ catId: "rock", label: "Рок", pool: pool(30, 3), warn: silent });
  assertEqual(g.lives, SURVIVAL_LIVES);
  const plan = [true, false, true, true, false, true, false];
  plan.forEach((ok, i) => {
    const over = play(g, ok);
    assertEqual(over, i === plan.length - 1, "раунд " + (i + 1));
    if (!over) assert(nextSurvivalRound(g));
  });
  assertEqual(g.lives, 0);
  assertEqual(survivedRounds(g), 7);
  assert(!nextSurvivalRound(g), "после третьей ошибки раундов нет");
});

test("выживание: варианты как на среднем — разные исполнители", () => {
  const g = createSurvival({ catId: "rock", label: "Рок", pool: pool(30, 3), warn: silent });
  const { track, options } = startRound(g);
  assertEqual(options.length, 4);
  assert(options.filter(o => o !== track).every(o => !sharesArtist(o, track)));
  assertEqual(g.level.options, "similar");
});

test("выживание: можно играть дольше первой порции песен, пока есть песни", () => {
  const p = pool(25, 4); // 100 песен
  const g = createSurvival({ catId: "pop", label: "Поп", pool: p, warn: silent });
  let n = 0;
  while (n < 150) { play(g, true); n++; if (!nextSurvivalRound(g)) break; }
  assertEqual(n, 100, "все песни пула по одному разу");
  assertEqual(new Set(g.history.map(h => h.track.key)).size, 100, "без повторов");
});

test("выживание: память о сыгранном — свежие песни раньше", () => {
  const p = pool(30, 2);
  let entry = beginGame(null);
  entry = { ...entry, keys: p.slice(0, 20).map(t => String(t.id)) };
  const g = createSurvival({ catId: "pop", label: "Поп", pool: p, memory: entry, warn: silent });
  const first = g.answers.slice(0, 40).map(t => String(t.id));
  assert(first.every(id => !entry.keys.includes(id)), "сыгранная песня в первой порции");
});

test("выживание: склонение «раунд»", () => {
  assertEqual([1, 2, 5, 11, 12, 21, 23, 104, 111].map(roundsWord),
    ["1 раунд", "2 раунда", "5 раундов", "11 раундов", "12 раундов", "21 раунд", "23 раунда", "104 раунда", "111 раундов"]);
});

test("выживание: «Поделиться» — категория, раунды, сердечки, ход партии без названий", () => {
  const g = createSurvival({ catId: "rock", label: "Рок", pool: pool(30, 3), warn: silent });
  [true, true, false].forEach(ok => { play(g, ok); nextSurvivalRound(g); });
  const text = shareSurvivalText(g, "Рок", "https://example.org/");
  assertEqual(text, "🎵 Выживание · Рок · 3 раунда ❤️❤️🖤\n✅✅❌\nhttps://example.org/");
  assert(!text.includes("Song"), "спойлер");
  assertEqual(hearts(0), "🖤🖤🖤");
});

test("выживание: рекорд по категории — число раундов", () => {
  let r = applySurvivalRecord({}, "rock", 12);
  assert(r.isNew);
  assertEqual(r.records, { "survival:rock": 12 });
  r = applySurvivalRecord(r.records, "rock", 10);
  assert(!r.isNew);
  assertEqual(r.prevBest, 12);
  assertEqual(applySurvivalRecord(r.records, "pop", 3).records, { "survival:rock": 12, "survival:pop": 3 });
});
