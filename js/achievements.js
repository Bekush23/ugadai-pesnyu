/* Достижения и общая статистика игрока. Только данные: без DOM и localStorage.
   Всё считается из уже сохранённого, поэтому прошлые игры засчитываются сразу.
   ctx — {
     all            — { жанр или смесь: данные }, приведённые к сегодняшнему дню (allGenreData),
     records        — рекорды классики (loadRecords): очки по категориям и уровням, "survival:<кат>" — раунды,
     classicBest    — { уровень: лучшее число угаданных в партии из 10 } (с версии с достижениями),
     classicCorrect — сколько правильных ответов дано в классике (loadClassicCorrect)
   } */
import { guessedTotal, bestDayStreak } from "./stats.js";
import { LEVELS, LEVEL_IDS } from "./levels.js";
import { levelSuffix } from "./game.js";
import { ROUNDS } from "./config.js";

/* Жанры песни дня: id, название и достижение «25 угаданных в жанре» */
export const GENRE_FEATS = [
  ["hits", "Хиты", "star", "Хитмейкер"],
  ["pop", "Поп", "mic", "Поп-эксперт"],
  ["rock", "Рок", "zap", "Свой в роке"],
  ["hiphop", "Хип-хоп", "headphones", "На битах"],
  ["y2000", "2000-е", "disc-3", "Дитя нулевых"],
  ["y2010", "2010-е", "smartphone", "Десятые наизусть"],
  ["legends", "Легенды", "crown", "Знаток легенд"],
  ["russian", "Русские", "flag", "Наш формат"]
];
export const GENRE_GOAL = 25;
const GENRE_IDS = GENRE_FEATS.map(g => g[0]);

const genres = all => GENRE_IDS.map(id => all[id]).filter(Boolean);
const states = d => [...(d.today ? [d.today] : []), ...Object.values(d.days || {})];
/* Сегодняшний день лежит в today, прошедшие — в days; один день не считаем дважды */
const allStates = d => {
  const seen = new Set();
  return states(d).filter(s => !seen.has(s.day) && seen.add(s.day));
};

/* Угадано в жанре: песни дня вовремя (stats), прошлые дни из архива и «Без лимита» */
export function genreWins(d) {
  if (!d) return 0;
  const archive = Object.values(d.days || {}).filter(s => s.done && s.won && !s.live).length;
  return (d.stats?.won || 0) + (d.free?.won || 0) + archive;
}

/* Песня дня или архива угадана с первой попытки (0,1 с) */
export function firstNoteWins(all) {
  let n = 0;
  for (const d of genres(all)) {
    n += d.stats?.dist?.[0] || 0;
    n += Object.values(d.days || {}).filter(s => s.done && s.won && !s.live && s.guesses?.length === 1).length;
  }
  return n;
}

/* Лучший день: сколько жанров угадано вовремя в один и тот же день */
export function bestGenreDay(all) {
  const perDay = new Map();
  for (const d of genres(all)) for (const s of allStates(d)) {
    const live = s === d.today || s.live;
    if (s.done && s.won && live) perDay.set(s.day, (perDay.get(s.day) || 0) + 1);
  }
  return Math.max(0, ...perDay.values());
}

/* Сколько прошлых дней сыграно в архиве (во всех жанрах) */
export const archiveDays = all =>
  genres(all).reduce((n, d) => n + Object.values(d.days || {}).filter(s => s.done && !s.live).length, 0);

/* Лучшая серия угаданных подряд в «Без лимита» (жанры и смеси) */
export const bestFreeStreak = all => Math.max(0, ...Object.values(all).map(d => d.free?.maxStreak || 0));

/* Лучший результат «Выживания» в раундах по всем категориям */
export const bestSurvival = records =>
  Math.max(0, ...Object.entries(records || {}).filter(([k]) => k.startsWith("survival:")).map(([, v]) => v || 0));

/* Всего угадано песен во всех режимах */
export const totalGuessed = ctx => guessedTotal(ctx.all || {}) + (ctx.classicCorrect || 0);

/* Список достижений: { id, icon, title, desc, goal, get(ctx) → число } */
export const ACHIEVEMENTS = [
  { id: "first", icon: "disc", title: "Первая пластинка", desc: "Угадать первую песню в любом режиме", goal: 1, get: totalGuessed },
  { id: "first-note", icon: "zap", title: "С первой ноты", desc: "Угадать песню дня с 0,1 секунды", goal: 1, get: c => firstNoteWins(c.all) },
  { id: "meloman", icon: "library", title: "Меломан", desc: "Угадать песни дня всех 8 жанров за один день", goal: GENRE_IDS.length, get: c => bestGenreDay(c.all) },
  { id: "week", icon: "calendar-check", title: "Неделя в эфире", desc: "Играть песни дня 7 дней подряд", goal: 7, get: c => bestDayStreak(c.all) },
  { id: "month", icon: "calendar-range", title: "Месяц в эфире", desc: "Играть песни дня 30 дней подряд", goal: 30, get: c => bestDayStreak(c.all) },
  { id: "archive", icon: "archive", title: "Архивариус", desc: "Сыграть 10 прошлых дней в архиве", goal: 10, get: c => archiveDays(c.all) },
  { id: "marathon", icon: "infinity", title: "Марафон", desc: "Угадать 15 песен подряд в «Без лимита»", goal: 15, get: c => bestFreeStreak(c.all) },
  ...GENRE_FEATS.map(([id, name, icon, title]) => ({
    id: "genre-" + id, icon, title, desc: `Угадать ${GENRE_GOAL} песен в жанре «${name}»`, goal: GENRE_GOAL, get: c => genreWins(c.all[id])
  })),
  { id: "flawless", icon: "target", title: "Без права на ошибку", desc: `Классика ${ROUNDS} из ${ROUNDS} на уровне «Сложный»`, goal: ROUNDS, get: c => c.classicBest?.hard || 0 },
  { id: "survivor", icon: "heart", title: "Выживший", desc: "Продержаться 20 раундов в «Выживании»", goal: 20, get: c => bestSurvival(c.records) },
  { id: "expert", icon: "graduation-cap", title: "Эксперт", desc: `Классика ${ROUNDS} из ${ROUNDS} на уровне «Эксперт»`, goal: ROUNDS, get: c => c.classicBest?.expert || 0 }
];

/* Разделы экрана «Достижения» */
export const GROUPS = [["daily", "Песни дня"], ["genre", "Жанры"], ["classic", "Классика"]];
const CLASSIC_IDS = ["flawless", "survivor", "expert"];
export const groupOf = id => id.startsWith("genre-") ? "genre" : CLASSIC_IDS.includes(id) ? "classic" : "daily";

/* Достижения с прогрессом: value не больше goal, done — открыто */
export function evaluate(ctx) {
  const c = { all: {}, records: {}, classicBest: {}, classicCorrect: 0, ...ctx };
  return ACHIEVEMENTS.map(({ get, ...a }) => {
    const value = Math.min(a.goal, Math.max(0, Math.floor(get(c) || 0)));
    return { ...a, group: groupOf(a.id), value, done: value >= a.goal };
  });
}
export const unlockedIds = list => list.filter(a => a.done).map(a => a.id);

/* Новые открытые достижения: тех, что ещё не показывали (seen — уже показанные id) */
export const newlyUnlocked = (list, seen) => list.filter(a => a.done && !(seen || []).includes(a.id));

/* Лучшее число угаданных в классике по уровням (объект не мутируем).
   Партии по ROUNDS раундов; короткие (игра по артисту с маленьким выбором) не считаем */
export function applyClassicBest(best, game) {
  if (game.mode?.type === "survival" || game.total < ROUNDS) return best || {};
  const level = game.level?.id || "easy";
  const prev = best?.[level] || 0;
  return game.correct > prev ? { ...best, [level]: game.correct } : best || {};
}

/* ---- «Моя статистика» ---- */
export function playerStats(ctx) {
  const all = ctx.all || {};
  const favorite = GENRE_FEATS.map(([id, name]) => ({ id, name, won: genreWins(all[id]) }))
    .reduce((top, g) => g.won > (top?.won || 0) ? g : top, null);
  // Средняя попытка: по всем жанрам вместе, только песни дня вовремя
  let won = 0, sum = 0;
  for (const d of genres(all)) (d.stats?.dist || []).forEach((n, i) => { won += n; sum += n * (i + 1); });
  const records = ctx.records || {};
  return {
    guessed: totalGuessed(ctx),
    bestStreak: bestDayStreak(all),
    favorite,
    avgTry: won ? sum / won : null,
    classic: LEVEL_IDS.map(id => ({ id, name: LEVELS[id].name, score: records["all" + levelSuffix(id)] || 0, best: ctx.classicBest?.[id] || 0 })),
    survival: bestSurvival(records)
  };
}

/* ---- Уведомления об открытых достижениях ----
   seen — о каких уже сказали; null — первый запуск версии с достижениями: заслуженное за прошлые
   игры показываем одной сводкой, а не десятком уведомлений подряд → { seen, toasts: [{ icon, title, text }] } */
/* Склонение после числа: 1 достижение, 2 достижения, 5 достижений */
export const plural = (n, one, few, many) => {
  const m10 = n % 10, m100 = n % 100;
  return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many;
};
export function notices(list, seen) {
  const open = unlockedIds(list);
  if (seen == null) {
    const toasts = open.length
      ? [{ icon: "award", title: "За прошлые игры", text: `Открыто ${open.length} ${plural(open.length, "достижение", "достижения", "достижений")}` }]
      : [];
    return { seen: open, toasts };
  }
  const fresh = newlyUnlocked(list, seen);
  return { seen: [...seen, ...fresh.map(a => a.id)], toasts: fresh.map(a => ({ icon: a.icon, title: "Достижение открыто", text: a.title })) };
}
