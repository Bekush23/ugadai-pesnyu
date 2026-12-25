/* Хранение угадывания по попыткам: у каждого жанра своё состояние и статистика.
   Каждый раз читаем свежие данные, чтобы две открытые вкладки не затирали друг друга. */
import { loadDaily, loadGuess, saveGuess } from "./storage.js";
import { utcDay } from "./daily.js";
import { genreById, songOfDay } from "./genres.js";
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

/* Данные жанра на сегодня: { stats, today, days, free } */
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

/* Учесть законченную песню «Без лимита» */
export function saveFree(id, state) {
  const data = genreData(id);
  const next = { ...data, free: countFree(data.free, state) };
  write(id, next);
  return next;
}
