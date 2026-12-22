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

/* ---- Ежедневный режим: { stats, today } ----
   stats — общая статистика, today — состояние текущего дня (чтобы продолжить после перезагрузки) */
const DAILY_KEY = "ugadai-pesnyu-daily-v1";

export function loadDaily() {
  try { return JSON.parse(localStorage.getItem(DAILY_KEY)) || {}; } catch { return {}; }
}
export function saveDaily(data) {
  try { localStorage.setItem(DAILY_KEY, JSON.stringify(data)); } catch {}
}
