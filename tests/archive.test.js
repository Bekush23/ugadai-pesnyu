/* Тесты архива песен дня, «Поделиться» в классике и рекордов по артистам */
import { test, assert, assertEqual } from "./harness.js";
import {
  DAY_ZERO, rollover, archiveDays, archiveStats, dayDate, utcDay,
  newDailyState, applyGuess, updateStats, emptyStats, visibleStreak, shareText
} from "../js/daily.js";
import { recordKey, applyRecord, shareClassicText } from "../js/game.js";

const T = { artist: "Adele", title: "Hello" };
const play = (day, tries, won = true) => {
  let s = newDailyState(day);
  for (let i = 1; i < tries; i++) s = applyGuess(s, null, T);
  return applyGuess(s, won ? "Hello" : null, T);
};
const D0 = DAY_ZERO + 10;

test("Новый день: вчерашний сыгранный уходит в архив как сыгранный вовремя", () => {
  const today = play(D0, 2);
  const r = rollover({ stats: updateStats(emptyStats(), today), today }, D0 + 1);
  assertEqual(r.today, newDailyState(D0 + 1));
  assert(r.days[D0].live && r.days[D0].won);
  assertEqual(r.stats.played, 1);
  assertEqual(archiveStats(r.days).played, 0, "в статистику архива не попал");
});

test("Новый день: недоигранный можно продолжить в архиве, нетронутый не сохраняется", () => {
  const half = applyGuess(newDailyState(D0), "Skyfall", T);
  const r = rollover({ today: half }, D0 + 1);
  assertEqual([r.days[D0].live, r.days[D0].guesses.length], [false, 1]);
  assertEqual(rollover({ today: newDailyState(D0) }, D0 + 1).days, {});
});

test("rollover: тот же день не меняется, повторный вызов ничего не портит", () => {
  const today = applyGuess(newDailyState(D0), null, T);
  const once = rollover({ today, stats: emptyStats(), days: {} }, D0);
  assertEqual(once.today, today);
  assertEqual(rollover(once, D0), once);
});

test("rollover: пустое хранилище и данные старой версии (без days)", () => {
  assertEqual(rollover({}, D0), { stats: emptyStats(), today: newDailyState(D0), days: {} });
  const old = { stats: emptyStats(), today: play(D0 - 3, 6, false) }; // закончен, но не посчитан
  const r = rollover(old, D0);
  assertEqual([r.stats.played, r.days[D0 - 3].live], [1, true]);
});

test("Архив не влияет на общую серию и статистику", () => {
  let stats = updateStats(emptyStats(), play(D0 - 2, 1));   // позавчера выиграли, вчера пропустили
  const data = rollover({ stats, today: newDailyState(D0), days: { [D0 - 1]: { ...play(D0 - 1, 3), live: false } } }, D0);
  assertEqual(data.stats, stats, "общая статистика прежняя");
  assertEqual(visibleStreak(data.stats, D0), 0, "пропуск вчера не «залечен» архивом");
  assertEqual(archiveStats(data.days), { played: 1, won: 1, dist: [0, 0, 1, 0, 0, 0] });
});

test("archiveStats: поражения считаются, недоигранные — нет", () => {
  const days = {
    1: { ...play(1, 6, false), live: false }, 2: { ...play(2, 1), live: false },
    3: { ...applyGuess(newDailyState(3), null, T), live: false }, 4: { ...play(4, 1), live: true }
  };
  assertEqual(archiveStats(days), { played: 2, won: 1, dist: [1, 0, 0, 0, 0, 0] });
});

test("Список архива: от вчера до дня №1, без сегодняшнего", () => {
  const list = archiveDays({ [DAY_ZERO]: play(DAY_ZERO, 1) }, DAY_ZERO + 3);
  assertEqual(list.map(d => d.num), [3, 2, 1]);
  assert(list[2].state && !list[0].state);
  assertEqual(archiveDays({}, DAY_ZERO), [], "в первый день архив пуст");
  assertEqual(utcDay(dayDate(DAY_ZERO + 3)), DAY_ZERO + 3);
});

test("shareText: архивный день помечен", () => {
  assert(shareText(play(D0, 2), 11, "", true).startsWith("🎵 Угадай песню — день #11 (архив)  2/6"));
});

test("Рекорды: у каждого артиста свой", () => {
  const mode = { type: "artist", query: "x" };
  assertEqual(recordKey({ type: "cat", id: "pop" }), "pop");
  assertEqual(recordKey(mode, "The Killers"), recordKey(mode, "killers"), "написание не важно");
  assert(recordKey(mode, "Adele") !== recordKey(mode, "Coldplay"));
  assert(recordKey(mode, "東京") !== recordKey(mode, "大阪"), "нелатинские имена не сливаются");
  let { records } = applyRecord({}, recordKey(mode, "Adele"), 5000);
  const r = applyRecord(records, recordKey(mode, "Coldplay"), 300);
  assert(r.isNew && r.prevBest === 0, "рекорд Adele не мешает Coldplay");
  assertEqual(r.records.all, 5000);
});

test("Поделиться классикой: категория, угадано, очки, лучшая серия", () => {
  const txt = shareClassicText({ correct: 8, total: 10, score: 7240, bestStreak: 5 }, "Рок", "https://e.com/");
  assertEqual(txt, "🎵 Угадай песню — Рок\n✅ Угадано: 8/10\n🏆 Очки: 7240\n🔥 Лучшая серия: 5\nhttps://e.com/");
});
