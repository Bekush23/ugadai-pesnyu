/* Тесты рекордов по артистам и «Поделиться» в классике */
import { test, assert, assertEqual } from "./harness.js";
import { recordKey, applyRecord, shareClassicText } from "../js/game.js";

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
