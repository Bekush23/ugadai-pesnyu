/* Всё, что хранится в браузере (localStorage). Любой доступ — в try/catch:
   в приватном режиме или при переполнении localStorage может бросить ошибку. */

/* ---- Кэш ответов iTunes: у API лимит ~20 запросов в минуту ---- */
// v2: новый формат категорий (с годом). Старый кэш v1 игнорируется и удаляется
const CACHE_PREFIX = "ugadai-pesnyu-cache-v2:";
try {
  Object.keys(localStorage).filter(k => k.startsWith("ugadai-pesnyu-cache-v1:")).forEach(k => localStorage.removeItem(k));
} catch {}
const CACHE_TTL = 3 * 24 * 3600 * 1000; // 3 дня

export function cacheGet(key) {
  try {
    const v = JSON.parse(localStorage.getItem(CACHE_PREFIX + key));
    if (v && Date.now() - v.t < CACHE_TTL) return v.d;
  } catch {}
  return null;
}

export function cacheSet(key, d) {
  const value = JSON.stringify({ t: Date.now(), d });
  try { localStorage.setItem(CACHE_PREFIX + key, value); }
  catch {
    // Переполнено — чистим старый кэш и пробуем ещё раз
    try {
      Object.keys(localStorage).filter(k => k.startsWith(CACHE_PREFIX)).forEach(k => localStorage.removeItem(k));
      localStorage.setItem(CACHE_PREFIX + key, value);
    } catch {}
  }
}

/* ---- Рекорды: { all: число, <категория>: число, artist: число } ---- */
const REC_KEY = "ugadai-pesnyu-records-v1";

export function loadRecords() {
  try { return JSON.parse(localStorage.getItem(REC_KEY)) || {}; } catch { return {}; }
}
export function saveRecords(r) {
  try { localStorage.setItem(REC_KEY, JSON.stringify(r)); } catch {}
}

/* ---- Прежняя «Песня дня» (до жанров): только читаем, чтобы перенести в «Хиты» ---- */
const DAILY_KEY = "ugadai-pesnyu-daily-v1";

export function loadDaily() {
  try { return JSON.parse(localStorage.getItem(DAILY_KEY)) || {}; } catch { return {}; }
}

/* ---- Настройки: { volume: 0…1, muted, seenHelp } ---- */
const SETTINGS_KEY = "ugadai-pesnyu-settings-v1";

/* Приводим сохранённое к правильному виду: данные могли испортиться */
export function normalizeSettings(raw) {
  const v = raw?.volume;
  return {
    volume: typeof v === "number" && v >= 0 && v <= 1 ? v : 1,
    muted: raw?.muted === true,
    seenHelp: raw?.seenHelp === true
  };
}
export function loadSettings() {
  try { return normalizeSettings(JSON.parse(localStorage.getItem(SETTINGS_KEY))); } catch { return normalizeSettings(null); }
}
export function saveSettings(s) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch {}
}

/* ---- Что выбрано в «Без лимита» на главном экране ---- */
const MIX_KEY = "ugadai-pesnyu-mix-v1";
export function loadMix() { try { return localStorage.getItem(MIX_KEY); } catch { return null; } }
export function saveMix(id) { try { localStorage.setItem(MIX_KEY, id); } catch {} }

/* ---- Угадывание по попыткам: { жанр: { stats, today, days, free } } или null, если ещё не играли ---- */
const GUESS_KEY = "ugadai-pesnyu-guess-v1";

export function loadGuess() {
  try {
    const v = JSON.parse(localStorage.getItem(GUESS_KEY));
    return v && typeof v === "object" && !Array.isArray(v) ? v : null;
  } catch { return null; }
}
export function saveGuess(data) {
  try { localStorage.setItem(GUESS_KEY, JSON.stringify(data)); } catch {}
}

/* ---- Память о сыгранном в классике: { категория: { keys, last, cur } } — см. js/played.js ---- */
const PLAYED_KEY = "ugadai-pesnyu-played-v1";

export function loadPlayed(cat) {
  try { return JSON.parse(localStorage.getItem(PLAYED_KEY))?.[cat] ?? null; } catch { return null; }
}
export function savePlayed(cat, entry) {
  try {
    const all = JSON.parse(localStorage.getItem(PLAYED_KEY)) || {};
    all[cat] = entry;
    localStorage.setItem(PLAYED_KEY, JSON.stringify(all));
  } catch {}
}

/* ---- Классика на главном экране: { mode: "rounds" | "survival", level } — см. js/levels.js ---- */
const CLASSIC_KEY = "ugadai-pesnyu-classic-v1";
export function normalizeClassic(raw, levelIds) {
  return {
    mode: raw?.mode === "survival" ? "survival" : "rounds",
    level: levelIds.includes(raw?.level) ? raw.level : levelIds[0]
  };
}
export function loadClassic(levelIds) {
  try { return normalizeClassic(JSON.parse(localStorage.getItem(CLASSIC_KEY)), levelIds); } catch { return normalizeClassic(null, levelIds); }
}
export function saveClassic(v) {
  try { localStorage.setItem(CLASSIC_KEY, JSON.stringify(v)); } catch {}
}

/* Сколько правильных ответов дано в классике (все режимы и уровни) — для общего счёта на главном экране.
   Считается с версии «Винил»: раньше такого счётчика не было */
const TALLY_KEY = "ugadai-pesnyu-tally-v1";
export function loadClassicCorrect() {
  try { const n = JSON.parse(localStorage.getItem(TALLY_KEY))?.classic; return Number.isInteger(n) && n > 0 ? n : 0; } catch { return 0; }
}
export function addClassicCorrect() {
  try { localStorage.setItem(TALLY_KEY, JSON.stringify({ classic: loadClassicCorrect() + 1 })); } catch {}
}

/* ---- Достижения: { classicBest: { уровень: лучшее число угаданных из 10 }, seen: [id] | null } ----
   seen — о каких открытых достижениях уже сказали; null — ещё ни разу не проверяли
   (первый запуск версии с достижениями: заслуженное за прошлые игры показываем одной сводкой) */
const FEATS_KEY = "ugadai-pesnyu-feats-v1";
export function normalizeFeats(raw) {
  const best = raw?.classicBest && typeof raw.classicBest === "object" ? raw.classicBest : {};
  const classicBest = Object.fromEntries(Object.entries(best).filter(([, v]) => Number.isInteger(v) && v > 0));
  return { classicBest, seen: Array.isArray(raw?.seen) ? raw.seen.filter(x => typeof x === "string") : null };
}
export function loadFeats() {
  try { return normalizeFeats(JSON.parse(localStorage.getItem(FEATS_KEY))); } catch { return normalizeFeats(null); }
}
export function saveFeats(v) {
  try { localStorage.setItem(FEATS_KEY, JSON.stringify(v)); } catch {}
}
