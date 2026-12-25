/* Тесты ежедневного режима: выбор песни по дате, проверка ответа, попытки, статистика */
import { test, assert, assertEqual } from "./harness.js";
import {
  isKnownSong, enterChoice, STAGES, utcDay, dayNumber, dailyIndex, msUntilNextDay, formatCountdown,
  normalizeTitle, levenshtein, checkGuess, parseGuess,
  newDailyState, applyGuess, currentStage, alreadyTried, shareText,
  emptyStats, updateStats, visibleStreak, winRate
} from "../js/daily.js";
import { DAILY_SONGS } from "../js/daily-songs.js";
import { songSuggestions, findSuggestions } from "../js/catalog.js";

const at = iso => new Date(iso);
const track = (artist, title) => ({ artist, title });

/* ---- Выбор песни по дате ---- */
test("Песня дня одинакова весь день по UTC и меняется ровно в полночь UTC", () => {
  const n = DAILY_SONGS.length;
  const a = dailyIndex(at("2027-03-10T00:00:00Z"), n);
  assertEqual(dailyIndex(at("2027-03-10T12:34:56Z"), n), a, "днём");
  assertEqual(dailyIndex(at("2027-03-10T23:59:59.999Z"), n), a, "за миг до полуночи");
  assert(dailyIndex(at("2027-03-11T00:00:00Z"), n) !== a, "после полуночи — другая");
});

test("Часовой пояс игрока не влияет: один момент времени — одна песня", () => {
  const n = DAILY_SONGS.length;
  // Один и тот же момент, записанный в разных поясах
  assertEqual(dailyIndex(at("2027-01-05T02:00:00+03:00"), n), dailyIndex(at("2027-01-04T23:00:00Z"), n));
  assertEqual(dailyIndex(at("2027-01-04T20:00:00-05:00"), n), dailyIndex(at("2027-01-05T01:00:00Z"), n));
});

test("День №1 — 21.12.2026, дальше по порядку списка", () => {
  assertEqual(dayNumber(at("2026-12-21T05:00:00Z")), 1);
  assertEqual(dayNumber(at("2026-12-22T05:00:00Z")), 2);
  assertEqual(dailyIndex(at("2026-12-21T05:00:00Z"), DAILY_SONGS.length), 0);
  assertEqual(dailyIndex(at("2026-12-22T05:00:00Z"), DAILY_SONGS.length), 1);
});

test("Песни не повторяются, пока не кончится список", () => {
  const n = DAILY_SONGS.length, seen = new Set();
  const start = Date.UTC(2026, 11, 21, 12);
  for (let d = 0; d < n; d++) seen.add(dailyIndex(new Date(start + d * 86_400_000), n));
  assertEqual(seen.size, n);
});

test("Добавление песен в конец списка не меняет уже назначенные дни", () => {
  const n = DAILY_SONGS.length;
  for (let d = 0; d < n; d++) {
    const date = new Date(Date.UTC(2026, 11, 21, 12) + d * 86_400_000);
    assertEqual(dailyIndex(date, n + 50), dailyIndex(date, n), "день " + (d + 1));
  }
});

test("Список песен дня: без повторов номеров и с данными", () => {
  assert(DAILY_SONGS.length >= 365, "хотя бы на год: " + DAILY_SONGS.length);
  assertEqual(new Set(DAILY_SONGS.map(s => s[0])).size, DAILY_SONGS.length, "номера уникальны");
  DAILY_SONGS.forEach(s => assert(s[0] && s[1] && s[2], "строка " + JSON.stringify(s)));
});

test("Таймер до следующей песни", () => {
  assertEqual(msUntilNextDay(at("2027-01-01T23:59:00Z")), 60_000);
  assertEqual(formatCountdown(msUntilNextDay(at("2027-01-01T18:52:51Z"))), "05:07:09");
  assertEqual(utcDay(at("2027-01-01T23:59:59Z")) + 1, utcDay(at("2027-01-02T00:00:00Z")));
});

/* ---- Проверка ответа ---- */
test("normalizeTitle: регистр, The, скобки, пунктуация", () => {
  assertEqual(normalizeTitle("Bohemian Rhapsody (Remastered 2011)"), "bohemian rhapsody");
  assertEqual(normalizeTitle("The Real Slim Shady"), normalizeTitle("real slim shady"));
  assertEqual(normalizeTitle("Mr. Brightside"), normalizeTitle("mr brightside"));
  assertEqual(normalizeTitle("See You Again (feat. Charlie Puth)"), "see you again");
});

test("levenshtein", () => {
  assertEqual(levenshtein("kitten", "sitting"), 3);
  assertEqual(levenshtein("", "abc"), 3);
  assertEqual(levenshtein("same", "same"), 0);
  assertEqual(levenshtein("bohemain", "bohemian"), 1, "перестановка соседних — одна ошибка");
});

test("checkGuess: засчитывает опечатки, регистр, The, скобки", () => {
  const t = track("Queen", "Bohemian Rhapsody");
  assert(checkGuess("bohemian rhapsody", t), "регистр");
  assert(checkGuess("Bohemian Rapsody", t), "одна опечатка");
  assert(checkGuess("Bohemain Rhapsdoy", t), "две опечатки в длинном названии");
  assert(checkGuess("Bohemian Rhapsody (Remastered)", t), "скобки");
  assert(checkGuess("Queen — Bohemian Rhapsody", t), "формат подсказки");
  assert(checkGuess("queen - bohemian rhapsody", t), "через дефис");
  assert(checkGuess("The Queen — Bohemian Rhapsody", t), "The у исполнителя");
  assert(checkGuess("Killers — Mr Brightside", track("The Killers", "Mr. Brightside")), "The и точка");
});

test("checkGuess: не засчитывает чужие песни", () => {
  const t = track("Pharrell Williams", "Happy");
  assert(!checkGuess("Hello", t), "другое название");
  assert(!checkGuess("Leona Lewis — Happy", t), "то же название, другой исполнитель");
  assert(!checkGuess("Hapyy birthday", t), "слишком непохоже");
  assert(!checkGuess("Sky", track("Adele", "Skyfall")), "часть слова — не ответ");
  assert(!checkGuess("", t), "пусто");
  assert(!checkGuess("Rap", track("Eminem", "Rap God")), "короткое — строго");
});

test("checkGuess: точное название другой известной песни — не опечатка", () => {
  const known = new Set(["lose yourself", "love yourself", "when we were young", "when you were young", "sing", "ring"].map(normalizeTitle));
  assert(!checkGuess("Love Yourself", track("Eminem", "Lose Yourself"), known), "Love ≠ Lose");
  assert(!checkGuess("When You Were Young", track("Adele", "When We Were Young"), known));
  assert(checkGuess("Lose Yourslef", track("Eminem", "Lose Yourself"), known), "опечатка по-прежнему прощается");
  assert(!checkGuess("Ring", track("Ed Sheeran", "Sing")), "короткие названия — без опечаток");
});

test("checkGuess: совместные треки — подходит любой участник", () => {
  const t = track("Lady Gaga & Bradley Cooper", "Shallow");
  assert(checkGuess("Bradley Cooper — Shallow", t));
  assert(checkGuess("Lady Gaga — Shallow", t));
});

test("parseGuess", () => {
  assertEqual(parseGuess("Adele — Hello"), { artist: "Adele", title: "Hello" });
  assertEqual(parseGuess("Hello"), { artist: null, title: "Hello" });
});

/* ---- Попытки ---- */
test("Фрагмент растёт 1→2→4→7→11→16 после ошибок и пропусков", () => {
  const t = track("Adele", "Hello");
  let s = newDailyState(100);
  const seen = [currentStage(s)];
  s = applyGuess(s, "Skyfall", t); seen.push(currentStage(s));
  s = applyGuess(s, null, t); seen.push(currentStage(s));
  s = applyGuess(s, "Rolling", t); seen.push(currentStage(s));
  s = applyGuess(s, null, t); seen.push(currentStage(s));
  s = applyGuess(s, null, t); seen.push(currentStage(s));
  assertEqual(seen, STAGES);
  assert(!s.done, "ещё одна попытка");
  s = applyGuess(s, "Nope", t);
  assert(s.done && !s.won, "6 ошибок — проигрыш");
  assertEqual(applyGuess(s, "Hello", t), s, "после конца ответы не принимаются");
});

test("Победа с третьей попытки", () => {
  const t = track("Adele", "Hello");
  let s = newDailyState(1);
  s = applyGuess(s, "Skyfall", t); s = applyGuess(s, null, t); s = applyGuess(s, "hello", t);
  assert(s.done && s.won); assertEqual(s.guesses.map(g => g.type), ["wrong", "skip", "correct"]);
});

test("alreadyTried: тот же неверный ответ не тратит попытку", () => {
  const t = track("Adele", "Hello");
  const s = applyGuess(newDailyState(1), "Adele — Skyfall", t);
  assert(alreadyTried(s, "adele - skyfall"));
  assert(!alreadyTried(s, "Adele — Someone Like You"));
});

/* ---- Поделиться ---- */
test("shareText: сетка эмодзи без спойлера", () => {
  const t = track("Queen", "Bohemian Rhapsody");
  let s = newDailyState(1);
  s = applyGuess(s, "Queen — We Will Rock You", t); s = applyGuess(s, null, t); s = applyGuess(s, "Bohemian Rhapsody", t);
  const txt = shareText(s, 7, "https://example.com");
  assertEqual(txt, "🎵 Угадай песню — день #7  3/6\n🔊🟥⬛🟩⬜⬜⬜\nhttps://example.com");
  assert(!/queen|bohemian|rock you/i.test(txt), "нет названий и исполнителей");
  let lost = newDailyState(2);
  for (let i = 0; i < 6; i++) lost = applyGuess(lost, null, t);
  assert(shareText(lost, 8).includes("X/6"), "проигрыш — X/6");
});

/* ---- Статистика ---- */
test("Статистика: сыграно, победы, серия, распределение", () => {
  const t = track("Adele", "Hello");
  const win = (day, tries) => { let s = newDailyState(day); for (let i = 1; i < tries; i++) s = applyGuess(s, null, t); return applyGuess(s, "Hello", t); };
  const lose = day => { let s = newDailyState(day); for (let i = 0; i < 6; i++) s = applyGuess(s, null, t); return s; };
  let st = emptyStats();
  st = updateStats(st, win(10, 1));
  st = updateStats(st, win(11, 3));
  st = updateStats(st, win(11, 3));          // тот же день повторно — не считается
  assertEqual([st.played, st.won, st.streak], [2, 2, 2]);
  st = updateStats(st, lose(12));
  assertEqual([st.played, st.streak, st.maxStreak], [3, 0, 2]);
  st = updateStats(st, win(14, 6));          // пропустили 13-й — серия с нуля
  assertEqual(st.streak, 1);
  assertEqual(st.dist, [1, 0, 1, 0, 0, 1]);
  assertEqual(winRate(st), 75);
  assertEqual(visibleStreak(st, 15), 1, "завтра серия ещё жива");
  assertEqual(visibleStreak(st, 16), 0, "пропустили день — серия прервалась");
  assertEqual(updateStats(st, newDailyState(20)), st, "незаконченный день не считается");
});

/* ---- Ответ только из списка песен ---- */
test("isKnownSong: песня из списка принимается, в том числе с опечаткой", () => {
  const { items } = songSuggestions();
  for (const t of ["Queen — Bohemian Rhapsody", "bohemian rhapsody", "Bohemain Rapsody", "queen - bohemian rhapsody", "  Skyfall "]) {
    assert(isKnownSong(t, items), t);
  }
});

test("isKnownSong: случайный текст и песня не из списка не принимаются", () => {
  const { items } = songSuggestions();
  for (const t of ["", "   ", "абракадабра", "asdfghjkl", "Queen", "Queen — Asdfghjkl", "Nirvana — Bohemian Rhapsody", "Sky"]) {
    assert(!isKnownSong(t, items), JSON.stringify(t));
  }
});

test("isKnownSong: верный ответ принимается, даже если в iTunes песня названа иначе", () => {
  const today = track("Someone New", "Zzyzx Road Song");
  assert(!isKnownSong("Zzyzx Road Song", songSuggestions().items));
  assert(isKnownSong("Zzyzx Road Song", songSuggestions().items, today));
});

test("Каждая подсказка и каждая песня дня принимается как ответ", () => {
  const { items } = songSuggestions();
  for (const s of items) assert(isKnownSong(s.label, items), s.label);
  for (const [, artist, title] of DAILY_SONGS) assert(isKnownSong(`${artist} — ${title}`, items), title);
});

test("Enter при открытом списке берёт первую подсказку, если ничего не выбрано", () => {
  assertEqual(enterChoice(8, -1), 0, "ничего не выбрано");
  assertEqual(enterChoice(8, 3), 3, "выбрана стрелками");
  assertEqual(enterChoice(0, -1), -1, "список пуст — выбирать нечего");
  const list = findSuggestions("bohemian");
  assertEqual(list[enterChoice(list.length, -1)], "Queen — Bohemian Rhapsody");
});
