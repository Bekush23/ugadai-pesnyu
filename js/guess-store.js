/* Хранение угадывания по попыткам: у каждого жанра своё состояние и статистика.
   Каждый раз читаем свежие данные, чтобы две открытые вкладки не затирали друг друга. */
import { loadDaily, loadGuess, saveGuess } from "./storage.js";
import { utcDay } from "./days.js";
import { genreById, songOfDay } from "./genres.js";
import { remember } from "./unlimited.js";
import { rollGenre, migrateDaily, countDay, countFree } from "./stats.js";

/* { жанр: данные }. Первый запуск новой версии — переносим прежнюю «Песню дня» в «Хиты».
   Старую запись не удаляем и не меняем: это резервная копия. */
function loadAll() {
  const saved = loadGuess();
  if (saved) return saved;
  const old = loadDaily();
  return old.stats || old.today || old.days
    ? { hits: migrateDaily(old, day => songOfDay(genreById("hits"), day)) } : {};
}
const write = (id, data) => saveGuess({ ...loadAll(), [id]: data });

/* Данные всех жанров и смесей на сегодня: { жанр: данные } — для общего счёта */
export function allGenreData(day = utcDay()) {
  const raw = loadAll();
  return Object.fromEntries(Object.keys(raw).map(id => [id, rollGenre(raw[id], day)]));
}

/* Данные жанра на сегодня: { stats, today, days, free, freeNow, recent } */
export const genreData = (id, day = utcDay()) => rollGenre(loadAll()[id], day);

/* Сохранить песню дня; закончена — один раз попадёт в статистику */
export function saveToday(id, state) {
  // В другой вкладке браузера уже наступил новый день — этот стал прошедшим
  if ((loadAll()[id]?.today?.day ?? -1) > state.day) return saveArchive(id, state);
  const data = genreData(id, state.day);
  const next = { ...data, today: state, stats: countDay(data.stats, state) };
  write(id, next);
  return next;
}

/* Сохранить день из архива: в общую статистику не идёт. Сыгранный вовремя не перезаписываем */
export function saveArchive(id, state) {
  const data = genreData(id);
  if (data.days[state.day]?.live) return data;
  const next = { ...data, days: { ...data.days, [state.day]: { ...state, live: false } } };
  write(id, next);
  return next;
}

/* «Без лимита»: новая песня началась */
export function startFree(id, song, state) {
  const data = genreData(id);
  write(id, { ...data, freeNow: { song, state }, recent: remember(genreById(id).songs, data.recent, song.id) });
}
/* Попытка в «Без лимита». Законченная песня попадает в свою статистику, начатую можно продолжить */
export function saveFree(id, song, state) {
  const data = genreData(id);
  const next = { ...data, free: countFree(data.free, state), freeNow: state.done ? null : { song, state } };
  write(id, next);
  return next;
}
