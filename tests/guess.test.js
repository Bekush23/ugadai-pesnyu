/* Тесты угадывания по попыткам: шаги, цвета строк, «Поделиться», песни дня по жанрам */
import { test, assert, assertEqual } from "./harness.js";
import { GUESS_STEPS } from "../js/config.js";
import { newGuessState, openSeconds, isLastTry, judge, applyTry, alreadyGuessed, actionFor, shareGuessText } from "../js/guess.js";
import { GENRES, genreById, songOfDay } from "../js/genres.js";
import { DAY_ZERO, dailyIndex, dayDate } from "../js/daily.js";
import { DAILY_SONGS } from "../js/daily-songs.js";
import { sharesArtist } from "../js/tracks.js";
import { sameSong } from "../js/guess.js";

const s = (artist, title, id) => ({ id, artist, title });
const ANSWER = s("Queen", "Bohemian Rhapsody", 1);
const QUEEN = s("Queen", "We Will Rock You", 2), ADELE = s("Adele", "Hello", 3);
const play = (...songs) => songs.reduce((st, x) => applyTry(st, x, ANSWER), newGuessState(5));

test("Попытки: отрывок растёт по шагам из конфига", () => {
  assertEqual(GUESS_STEPS, [0.1, 0.5, 2, 8, 15]);
  let st = newGuessState(1); const seen = [openSeconds(st)];
  for (let i = 0; i < GUESS_STEPS.length - 1; i++) { st = applyTry(st, null, ANSWER); seen.push(openSeconds(st)); }
  assertEqual(seen, GUESS_STEPS);
  assert(!st.done && isLastTry(st));
  st = applyTry(st, ADELE, ANSWER);
  assert(st.done && !st.won, "попытки кончились");
  assertEqual(applyTry(st, ANSWER, ANSWER), st, "после конца ответы не принимаются");
});

test("Попытки: другие шаги — другое число попыток", () => {
  const steps = [1, 3, 5];
  let st = newGuessState();
  for (let i = 0; i < 3; i++) st = applyTry(st, null, ANSWER, steps);
  assert(st.done);
});

test("Цвет строки: красная, жёлтая, зелёная, пропуск", () => {
  assertEqual(play(ADELE, QUEEN, null, ANSWER).guesses.map(g => g.type), ["wrong", "artist", "skip", "correct"]);
  assert(play(ADELE, ANSWER).won);
});

test("Жёлтая: совместный трек засчитывается за любого участника", () => {
  const duet = s("Lady Gaga & Bradley Cooper", "Shallow");
  assertEqual(judge(s("Lady Gaga", "Poker Face"), duet), "artist");
  assertEqual(judge(s("Bradley Cooper", "Maybe It's Time"), duet), "artist");
  assertEqual(judge(s("Nelly", "Dilemma"), s("Nelly Furtado", "Say It Right")), "wrong");
});

test("Та же песня: другой номер или пометка в названии не мешают, чужая одноимённая — мешает", () => {
  assertEqual(judge(s("Queen", "Bohemian Rhapsody (Remastered 2011)", 99), ANSWER), "correct");
  assertEqual(judge(s("Leona Lewis", "Happy", 5), s("Pharrell Williams", "Happy", 6)), "wrong");
});

test("Повтор той же песни виден, пропуски ему не мешают", () => {
  const st = play(null, ADELE);
  assert(alreadyGuessed(st, s("Adele", "Hello", 777)));
  assert(!alreadyGuessed(st, QUEEN));
});

test("Кнопка: Пропустить → Ответить, на последней попытке — Сдаться", () => {
  const st = newGuessState();
  assertEqual([actionFor(st, null), actionFor(st, ADELE)], ["skip", "answer"]);
  const last = play(null, null, null, null);
  assertEqual([actionFor(last, null), actionFor(last, ADELE)], ["giveup", "answer"]);
});

test("Поделиться: формат и без спойлера", () => {
  const txt = shareGuessText({ state: play(ADELE, QUEEN, null, ANSWER), genre: "Рок", num: 4, url: "https://e.com/" });
  assertEqual(txt, "🎵 Угадай песню · Рок #4 · 4/5\n🟥🟨⬛🟩⬜\nhttps://e.com/");
  assert(!/queen|adele|hello|rhapsody/i.test(txt));
  assert(shareGuessText({ state: play(null, null, null, null, null), genre: "Поп", num: 1 }).includes("· X/5\n⬛⬛⬛⬛⬛"));
  assert(shareGuessText({ state: play(ANSWER), genre: "Рок" }).startsWith("🎵 Угадай песню · Рок · 1/5"), "без номера дня");
});

/* ---- Жанры ---- */
// Первые 5 дней каждой вкладки: если тест упал, у игроков сменились прошедшие дни
const PINNED = [
  [1440881708, 254938549, 267954592, 273143828, 1866732797],
  [1714502827, 1440861225, 1485802967, 1487502476, 1440661561],
  [1377813298, 829910927, 574050495, 1440913644, 1440896193],
  [1440913399, 1441410404, 1440907557, 1440829630, 440733046],
  [207341076, 990422391, 1452870177, 400946439, 399891696],
  [1440818897, 1436738925, 1422675690, 1445048372, 1089260138],
  [1440939414, 280711410, 863835363, 479204873, 30475379]
];

test("Жанры: семь вкладок в нужном порядке", () => {
  assertEqual(GENRES.map(g => g.name), ["Хиты", "Поп", "Рок", "Хип-хоп", "2000-е", "2010-е", "Саундтреки"]);
});

test("Хиты продолжают прежнюю «Песню дня»: те же песни в те же дни", () => {
  for (let d = 0; d < 500; d++) {
    const old = DAILY_SONGS[dailyIndex(dayDate(DAY_ZERO + d), DAILY_SONGS.length)];
    assertEqual(songOfDay(genreById("hits"), DAY_ZERO + d).id, old[0]);
  }
});

test("Расписания: все одной длины, каждый номер есть в категории", () => {
  for (const g of GENRES) {
    assertEqual(g.schedule.length, DAILY_SONGS.length, g.name);
    assert(g.schedule.every(Boolean), g.name + ": номер не найден в categories.js");
  }
});

test("В один день песни всех вкладок разные (и на втором круге)", () => {
  for (let d = 0; d < DAILY_SONGS.length * 2; d++) {
    const songs = GENRES.map(g => songOfDay(g, DAY_ZERO + d));
    songs.forEach((a, i) => songs.slice(i + 1).forEach(b => assert(!sameSong(a, b), `день ${d + 1}: ${a.artist} — ${a.title}`)));
  }
});

test("Расписания жанров: в деле все песни, повтор не скоро, исполнитель не три дня подряд", () => {
  for (const g of GENRES.slice(1)) {
    assertEqual(new Set(g.schedule).size, g.songs.length, g.name + ": звучат все песни");
    const gap = Math.floor(g.songs.length * 0.6), last = new Map();
    g.schedule.forEach((x, i) => {
      if (last.has(x)) assert(i - last.get(x) > gap, `${g.name}: «${x.title}» через ${i - last.get(x)} дн.`);
      last.set(x, i);
      for (let k = 1; k <= 3 && i - k >= 0; k++) assert(!sharesArtist(x, g.schedule[i - k]), `${g.name}, день ${i + 1}: ${x.artist}`);
    });
  }
});

test("Уже назначенные дни не меняются: первые песни каждого жанра закреплены", () => {
  assertEqual(GENRES.map(g => g.schedule.slice(0, 5).map(x => x.id)), PINNED);
});
