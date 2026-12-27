/* Тесты достижений и «Моей статистики»: всё считается из уже сохранённых данных */
import { test, assert, assertEqual } from "./harness.js";
import { evaluate, unlockedIds, newlyUnlocked, notices, applyClassicBest, playerStats, genreWins, firstNoteWins,
  bestGenreDay, archiveDays, bestFreeStreak, bestSurvival, ACHIEVEMENTS, GENRE_FEATS } from "../js/achievements.js";
import { bestDayStreak, emptyStats } from "../js/stats.js";
import { normalizeFeats } from "../js/storage.js";
import { ICONS } from "../js/icons.js";
import { GENRES } from "../js/genres.js";

const T = 1000; // «сегодня»
const st = (day, tries, won = true, live) => {
  const s = { day, guesses: new Array(tries).fill({ type: "skip" }), done: true, won };
  if (live != null) s.live = live;
  return s;
};
const stats = (won, dist = [won, 0, 0, 0, 0]) => ({ ...emptyStats(), played: won, won, dist });
const byId = list => Object.fromEntries(list.map(a => [a.id, a]));

test("Достижения: у каждого есть иконка, уникальный id, цель; жанры — все 8 вкладок", () => {
  const ids = ACHIEVEMENTS.map(a => a.id);
  assertEqual(new Set(ids).size, ids.length, "id не повторяются");
  for (const a of ACHIEVEMENTS) {
    assert(ICONS[a.icon], "иконка " + a.icon);
    assert(a.goal >= 1 && a.title && a.desc, a.id);
  }
  assertEqual(GENRE_FEATS.map(g => g[0]), GENRES.map(g => g.id));
  assertEqual(ACHIEVEMENTS.length, 18);
});

test("Новый игрок: ничего не открыто, прогресс нулевой", () => {
  const list = evaluate({});
  assertEqual(unlockedIds(list), []);
  assert(list.every(a => a.value === 0 && !a.done));
});

test("Угадано в жанре: вовремя, архив и «Без лимита»; сыгранное вовремя не считаем дважды", () => {
  const d = { stats: stats(10), free: stats(12), days: { 990: st(990, 2, true, true), 991: st(991, 3, true, false), 992: st(992, 5, false, false) } };
  assertEqual(genreWins(d), 10 + 12 + 1);
  assertEqual(genreWins(undefined), 0);
  const a = byId(evaluate({ all: { rock: d } }));
  assertEqual([a["genre-rock"].value, a["genre-rock"].done], [23, false]);
  const b = byId(evaluate({ all: { rock: { ...d, free: stats(15) } } }));
  assertEqual([b["genre-rock"].value, b["genre-rock"].done], [25, true], "прогресс не больше цели");
  assertEqual(b["genre-pop"].value, 0);
});

test("С первой ноты: первая попытка в песне дня или архиве; «Без лимита» не считается", () => {
  assertEqual(firstNoteWins({ hits: { stats: stats(1, [0, 1, 0, 0, 0]), free: stats(3, [3, 0, 0, 0, 0]) } }), 0);
  assertEqual(firstNoteWins({ hits: { stats: stats(1, [1, 0, 0, 0, 0]) } }), 1);
  assertEqual(firstNoteWins({ pop: { stats: stats(0), days: { 5: st(5, 1, true, false), 6: st(6, 1, false, false) } } }), 1);
  assertEqual(firstNoteWins({ "mix-all": { stats: stats(1, [1, 0, 0, 0, 0]) } }), 0, "смеси — не песни дня");
});

test("Меломан: все жанры угаданы вовремя в один день", () => {
  const all = {};
  GENRES.forEach((g, i) => { all[g.id] = { today: st(T, 2, i !== 3), days: { [T - 1]: st(T - 1, 1, true, true) } }; });
  assertEqual(bestGenreDay(all), 8, "вчера — все восемь");
  all.rock.days[T - 1] = st(T - 1, 1, true, false); // этот день рок доигран из архива — не вовремя
  assertEqual(bestGenreDay(all), 7);
  assert(!byId(evaluate({ all })).meloman.done);
  all.rock.days[T - 1].live = true;
  assert(byId(evaluate({ all })).meloman.done);
  assertEqual(bestGenreDay({}), 0);
});

test("Серия дней: лучшая за всё время, проигрыш тоже день игры, архив — нет", () => {
  const days = {};
  for (let d = T - 20; d < T - 11; d++) days[d] = st(d, 5, false, true);  // 9 дней подряд
  days[T - 5] = st(T - 5, 1, true, true);
  days[T - 4] = st(T - 4, 1, true, false);                                // из архива — не в серию
  const all = { hits: { days, today: st(T, 1) }, pop: { days: { [T - 11]: st(T - 11, 2, true, true) } } };
  assertEqual(bestDayStreak(all), 10, "9 дней хитов и следующий день попа");
  const a = byId(evaluate({ all }));
  assertEqual([a.week.done, a.month.value], [true, 10]);
  assertEqual(bestDayStreak({}), 0);
});

test("Архивариус, Марафон и Выживший", () => {
  const all = { hits: { days: { 1: st(1, 5, false, false), 2: st(2, 1, true, false), 3: st(3, 1, true, true), 4: { day: 4, guesses: [], done: false, live: false } } },
    "mix-all": { free: { ...stats(20), maxStreak: 16 } }, pop: { free: { ...stats(3), maxStreak: 3 } } };
  assertEqual(archiveDays(all), 2, "законченные дни из архива, и проигранные тоже");
  assertEqual(bestFreeStreak(all), 16, "смеси тоже считаются");
  assertEqual(bestSurvival({ "survival:rock": 12, "survival:pop": 21, all: 900 }), 21);
  assertEqual(bestSurvival(undefined), 0);
  const a = byId(evaluate({ all, records: { "survival:rock": 20 } }));
  assertEqual([a.archive.value, a.marathon.done, a.survivor.done], [2, true, true]);
});

test("Первая пластинка: любая угаданная песня, и в классике тоже", () => {
  assert(!byId(evaluate({ all: { hits: { stats: stats(0) } } })).first.done);
  assert(byId(evaluate({ classicCorrect: 1 })).first.done);
  assert(byId(evaluate({ all: { "mix-all": { free: stats(1) } } })).first.done);
});

test("Классика: лучшее число угаданных по уровням, только полные партии", () => {
  const g = (level, correct, total = 10, type = "cat") => ({ mode: { type }, level: { id: level }, correct, total });
  let best = applyClassicBest({}, g("hard", 7));
  best = applyClassicBest(best, g("hard", 5));
  assertEqual(best, { hard: 7 });
  assertEqual(applyClassicBest(best, g("hard", 9, 10, "survival")), best, "выживание не в счёт");
  assertEqual(applyClassicBest(best, g("expert", 6, 6)), best, "короткая партия по артисту не в счёт");
  const before = { hard: 7 };
  best = applyClassicBest(before, g("hard", 10));
  assertEqual([before.hard, best.hard], [7, 10], "объект не мутируем");
  const a = byId(evaluate({ classicBest: { hard: 10, expert: 4 } }));
  assertEqual([a.flawless.done, a.expert.value, a.expert.done], [true, 4, false]);
  assertEqual(applyClassicBest(undefined, g("easy", 3)), { easy: 3 });
});

test("Новые достижения для уведомления: только открытые и ещё не показанные", () => {
  const list = evaluate({ classicCorrect: 3, records: { "survival:pop": 25 } });
  assertEqual(newlyUnlocked(list, []).map(a => a.id), ["first", "survivor"]);
  assertEqual(newlyUnlocked(list, ["first"]).map(a => a.id), ["survivor"]);
  assertEqual(newlyUnlocked(list, null).map(a => a.id), ["first", "survivor"]);
});

test("Хранилище достижений: испорченные данные не ломают игру", () => {
  assertEqual(normalizeFeats(null), { classicBest: {}, seen: null });
  assertEqual(normalizeFeats({ classicBest: { hard: 7, easy: "x", medium: -1 }, seen: ["first", 5] }), { classicBest: { hard: 7 }, seen: ["first"] });
  assertEqual(normalizeFeats({ classicBest: "плохо", seen: "нет" }), { classicBest: {}, seen: null });
});

test("Моя статистика: всего, лучшая серия, любимый жанр, средняя попытка, рекорды", () => {
  const all = {
    hits: { stats: stats(4, [1, 1, 2, 0, 0]), today: st(T, 1) },
    rock: { stats: stats(2, [0, 0, 0, 2, 0]), free: stats(5), days: { [T - 1]: st(T - 1, 4, true, true) } },
    "mix-all": { free: stats(30) }
  };
  const s = playerStats({ all, records: { all: 800, "all@hard": 1500, "survival:rock": 14 }, classicBest: { hard: 7 }, classicCorrect: 9 });
  assertEqual(s.guessed, 4 + 2 + 5 + 30 + 9);
  assertEqual(s.bestStreak, 2);
  assertEqual(s.favorite, { id: "rock", name: "Рок", won: 7 }, "смеси в любимый жанр не идут");
  assertEqual(s.avgTry, (1 + 2 + 6 + 8) / 6);
  assertEqual(s.classic.map(l => [l.id, l.score, l.best]), [["easy", 800, 0], ["medium", 0, 0], ["hard", 1500, 7], ["expert", 0, 0]]);
  assertEqual(s.survival, 14);
  const empty = playerStats({});
  assertEqual([empty.guessed, empty.bestStreak, empty.favorite, empty.avgTry, empty.survival], [0, 0, null, null, 0]);
});

test("Уведомления: первый запуск — одна сводка за прошлые игры, потом по одному", () => {
  const list = evaluate({ classicCorrect: 3, records: { "survival:pop": 25 } });
  assertEqual(notices(list, null), { seen: ["first", "survivor"], toasts: [{ icon: "award", title: "За прошлые игры", text: "Открыто 2 достижения" }] });
  assertEqual(notices(evaluate({}), null), { seen: [], toasts: [] }, "новый игрок: молча запоминаем пустой список");
  const next = notices(list, ["first"]);
  assertEqual(next.seen, ["first", "survivor"]);
  assertEqual(next.toasts, [{ icon: "heart", title: "Достижение открыто", text: "Выживший" }]);
  assertEqual(notices(list, next.seen).toasts, [], "второй раз не показываем");
  const many = evaluate({ classicCorrect: 1, all: { "mix-all": { free: { ...emptyStats(), won: 0, maxStreak: 20 } } }, records: { "survival:x": 20 }, classicBest: { hard: 10, expert: 10 } });
  assertEqual(notices(many, null).toasts[0].text, "Открыто 5 достижений");
  const one = evaluate({ classicCorrect: 1 });
  assertEqual(notices(one, null).toasts[0].text, "Открыто 1 достижение");
});
