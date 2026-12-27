/* Тесты статистики по жанрам и переноса прежней «Песни дня» */
import { test, assert, assertEqual } from "./harness.js";
import { guessedTotal, dayStreak, chartHint, visibleStreak, winRate, emptyStats, countDay, countFree, averageTries, archiveStats, rollGenre, fitDist, migrateDaily } from "../js/stats.js";
import { newGuessState, applyTry } from "../js/guess.js";
import { genreData, saveToday, saveArchive, saveFree, startFree } from "../js/guess-store.js";
import { genreById, songOfDay } from "../js/genres.js";
import * as old from "../js/days.js";

const A = { artist: "Queen", title: "Bohemian Rhapsody" };
const D = old.DAY_ZERO + 20;
const game = (day, tries, won = true) => {
  let s = newGuessState(day);
  for (let i = 1; i < tries; i++) s = applyTry(s, null, A);
  return applyTry(s, won ? A : null, A);
};

/* Подставное хранилище браузера на время теста */
function withStorage(initial, fn) {
  const before = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const map = new Map(Object.entries(initial).map(([k, v]) => [k, JSON.stringify(v)]));
  const value = { getItem: k => map.has(k) ? map.get(k) : null, setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k) };
  Object.defineProperty(globalThis, "localStorage", { value, configurable: true, writable: true });
  try { fn(map); }
  finally { if (before) Object.defineProperty(globalThis, "localStorage", before); else delete globalThis.localStorage; }
}
const OLD = "ugadai-pesnyu-daily-v1";

test("Статистика дня: серия, распределение, один день — один раз", () => {
  let s = countDay(countDay(emptyStats(), game(D, 1)), game(D + 1, 3));
  assertEqual(countDay(s, game(D + 1, 1)), s, "тот же день повторно");
  assertEqual([s.played, s.won, s.streak, s.maxStreak, s.dist], [2, 2, 2, 2, [1, 0, 1, 0, 0]]);
  assertEqual(averageTries(s), 2);
  s = countDay(s, game(D + 2, 5, false));
  assertEqual([s.played, s.streak, s.maxStreak], [3, 0, 2]);
  assertEqual(averageTries(s), 2, "поражения в среднее не входят");
  assertEqual(countDay(s, game(D + 4, 1)).streak, 1, "пропуск дня — серия с нуля");
  assertEqual(averageTries(emptyStats()), null);
});

test("Без лимита: серия — побед подряд", () => {
  let s = emptyStats();
  for (const w of [true, true, false, true]) s = countFree(s, game(null, w ? 2 : 5, w));
  assertEqual([s.played, s.won, s.streak, s.maxStreak], [4, 3, 1, 2]);
  assertEqual(countFree(s, newGuessState()), s, "незаконченная не считается");
});

test("Смена числа попыток не теряет победы", () => {
  assertEqual(fitDist([1, 2, 3, 4, 5, 6]), [1, 2, 3, 4, 11]);
  assertEqual(fitDist([1, 2]), [1, 2, 0, 0, 0]);
});

test("Новый день: сыгранный уходит в архив, недоигранный можно продолжить", () => {
  const done = rollGenre({ today: game(D, 2) }, D + 1);
  assertEqual([done.today.day, done.days[D].live, done.stats.played], [D + 1, true, 1]);
  assertEqual(archiveStats(done.days).played, 0);
  const half = rollGenre({ today: applyTry(newGuessState(D), null, A) }, D + 1);
  assertEqual([half.days[D].live, half.days[D].guesses.length, half.stats.played], [false, 1, 0]);
  assertEqual(rollGenre(half, D + 1), half, "повторный вызов ничего не меняет");
});

test("Процент побед и показ серии", () => {
  const s = countDay(countDay(emptyStats(), game(D, 1)), game(D + 1, 5, false));
  assertEqual([winRate(s), winRate(emptyStats())], [50, 0]);
  const w = countDay(emptyStats(), game(D, 1));
  assertEqual([visibleStreak(w, D), visibleStreak(w, D + 1), visibleStreak(w, D + 2)], [1, 1, 0], "через день без игры серия прервана");
});

/* ---- Перенос ---- */
// Формат прежней версии: 6 попыток, ответ текстом «Исполнитель — Название»
const skips = n => Array.from({ length: n }, () => ({ type: "skip", text: null }));
const oldGame = (day, tries, won) =>
  ({ day, guesses: [...skips(tries - 1), won ? { type: "correct", text: "Bohemian Rhapsody" } : skips(1)[0]], done: true, won });

test("Перенос: серия, рекорд серии и проценты сохраняются, 6-я попытка идёт в 5-ю", () => {
  const st = { played: 3, won: 3, streak: 3, maxStreak: 3, dist: [0, 1, 0, 0, 1, 1], lastWonDay: D - 1, lastDay: D - 1 };
  const m = rollGenre(migrateDaily({ stats: st, today: oldGame(D - 1, 5, true) }, () => A), D);
  assertEqual(m.stats, { played: 3, won: 3, streak: 3, maxStreak: 3, dist: [0, 1, 0, 0, 2], lastWonDay: D - 1, lastDay: D - 1 });
  assertEqual(countDay(m.stats, game(D, 1)).streak, 4, "серия продолжается сегодня");
});

test("Перенос состояний: лишняя попытка убирается, исход прежний", () => {
  const m = migrateDaily({ days: {
    [D - 3]: { ...oldGame(D - 3, 6, true), live: true }, [D - 2]: { ...oldGame(D - 2, 6, false), live: false }
  } }, () => A);
  const [w, l] = [m.days[D - 3], m.days[D - 2]];
  assertEqual([w.won, w.done, w.live, w.guesses.length, w.guesses[4].type], [true, true, true, 5, "correct"]);
  assertEqual([l.won, l.done, l.live, l.guesses.length], [false, true, false, 5]);
});

test("Перенос начатого дня: остаётся хотя бы одна попытка, ошибка с верным исполнителем — жёлтая", () => {
  const wrong = text => ({ type: "wrong", text });
  const s = { day: D, guesses: [wrong("Queen — We Will Rock You"), wrong("Adele — Hello"), wrong("Hello"), ...skips(2)], done: false, won: false };
  const t = migrateDaily({ today: s }, () => A).today;
  assertEqual(t.guesses.map(g => g.type), ["artist", "wrong", "wrong", "skip"]);
  assertEqual(t.guesses[0].song, { artist: "Queen", title: "We Will Rock You" });
  assert(!t.done);
  assert(applyTry(t, A, A).won, "последнюю попытку можно сыграть");
});

/* ---- Хранилище целиком ---- */
test("Хранилище: первый запуск переносит «Песню дня» в «Хиты», старая запись цела", () => {
  const st = { played: 2, won: 2, streak: 2, maxStreak: 2, dist: [1, 1, 0, 0, 0, 0], lastWonDay: D - 1, lastDay: D - 1 };
  withStorage({ [OLD]: { stats: st, today: oldGame(D - 1, 2, true) } }, map => {
    const before = map.get(OLD);
    assertEqual(genreData("hits", D).stats.streak, 2);
    assertEqual(genreData("rock", D).stats.played, 0, "в другие жанры ничего не попало");
    const rock = songOfDay(genreById("rock"), D);
    saveToday("rock", applyTry(newGuessState(D), rock, rock));   // первая запись — в другом жанре
    assertEqual(genreData("hits", D).stats.streak, 2, "перенос не потерялся");
    assertEqual(genreData("hits", D).days[D - 1].won, true);
    assertEqual(genreData("rock", D).stats.streak, 1);
    assertEqual(map.get(OLD), before);
  });
});

test("Хранилище: повторное сохранение законченного дня не удваивает статистику", () => {
  withStorage({}, () => {
    saveToday("pop", game(D, 2)); saveToday("pop", game(D, 2));
    assertEqual(genreData("pop", D).stats.played, 1);
  });
});

test("Хранилище: архив и «Без лимита» не трогают серию и статистику дня", () => {
  withStorage({}, () => {
    const today = old.utcDay();
    saveToday("pop", game(today, 1));
    const before = genreData("pop").stats;
    saveArchive("pop", game(today - 1, 3)); saveFree("pop", { id: 1, artist: "A", title: "B" }, game(null, 4));
    const d = genreData("pop");
    assertEqual(d.stats, before);
    assertEqual([archiveStats(d.days).played, d.free.played, d.today.won], [1, 1, true]);
    // «Без лимита»: начатая песня хранится, законченная — уже только в статистике
    const song = genreById("pop").songs[3];
    startFree("pop", song, newGuessState());
    assertEqual([genreData("pop").freeNow.song.id, genreData("pop").recent], [song.id, [song.id]]);
    saveFree("pop", song, game(null, 5, false));
    assertEqual([genreData("pop").freeNow, genreData("pop").free.played, genreData("pop").stats.played], [null, 2, 1]);
  });
});

test("Хранилище: сыгранный вовремя день из архива не перезаписать, вкладка с вчерашним днём не портит новый", () => {
  withStorage({}, () => {
    const today = old.utcDay();
    saveToday("pop", game(today - 1, 1));
    saveToday("pop", game(today, 2));                       // наступил новый день
    saveArchive("pop", game(today - 1, 5, false));
    assert(genreData("pop").days[today - 1].won, "результат вовремя сохранён");
    saveToday("rock", game(today, 2));
    saveToday("rock", game(today - 1, 3));                  // забытая вкладка доиграла вчерашний
    const d = genreData("rock");
    assertEqual([d.today.day, d.stats.played, d.days[today - 1].live], [today, 1, false]);
  });
});

test("Хранилище: испорченные данные не ломают игру", () => {
  for (const bad of ["мусор", [], 5, null]) {
    withStorage({ "ugadai-pesnyu-guess-v1": bad, [OLD]: bad }, () => assertEqual(genreData("hits", D).stats, emptyStats()));
  }
});

/* ---- Общий счёт на главном экране ---- */
const day = (d, won, live) => ({ ...game(d, won ? 2 : 5, won), live }); // проигрыш — все 5 попыток

test("счёт: угадано — песни дня, архив и «Без лимита», без двойного счёта", () => {
  const all = {
    rock: { stats: { ...emptyStats(), won: 3 }, free: { ...emptyStats(), won: 5 },
      days: { [D - 1]: day(D - 1, true, true), [D - 2]: day(D - 2, true, false), [D - 3]: day(D - 3, false, false) } },
    "mix-all": { stats: emptyStats(), free: { ...emptyStats(), won: 2 }, days: {} }
  };
  // 3 дня + 5 без лимита + 1 архивный (сыгранный вовремя уже в stats) + 2 в смеси
  assertEqual(guessedTotal(all), 11);
  assertEqual(guessedTotal({}), 0);
});

test("счёт: серия дней — подряд, в любом жанре, проигрыш тоже считается", () => {
  const all = {
    rock: { today: game(D, 1), days: { [D - 1]: day(D - 1, false, true) } },
    pop: { today: newGuessState(D), days: { [D - 2]: day(D - 2, true, true), [D - 4]: day(D - 4, true, true) } }
  };
  assertEqual(dayStreak(all, D), 3);           // D, D−1, D−2; D−3 пропущен
  // Сегодня ещё не сыграно: серия от вчера не прервана
  assertEqual(dayStreak({ rock: { today: newGuessState(D + 1), days: { [D]: day(D, true, true), [D - 1]: day(D - 1, true, true) } } }, D + 1), 2);
  // Архивный день (сыгран не вовремя) серию не продлевает
  assertEqual(dayStreak({ rock: { today: newGuessState(D), days: { [D - 1]: day(D - 1, true, false) } } }, D), 0);
  assertEqual(dayStreak({}, D), 0);
});

test("пустая статистика: подсказка вместо графика, пока сыграно меньше 3", () => {
  assertEqual(chartHint(0), "Сыграйте ещё 3 дня, чтобы увидеть график попыток");
  assertEqual(chartHint(2), "Сыграйте ещё 1 день, чтобы увидеть график попыток");
  assertEqual(chartHint(1, { free: true }), "Сыграйте ещё 2 песни, чтобы увидеть график попыток");
  assertEqual(chartHint(3), null);
  assertEqual(chartHint(40), null);
});
