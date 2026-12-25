/* Дни «Песен дня»: номер дня, отсчёт до следующего, список прошедших. Только расчёты.
   День считается по UTC: у всех игроков в мире он один и тот же. */
const DAY_MS = 86_400_000;
/* День №1 — 21 декабря 2026 (UTC) */
export const DAY_ZERO = Date.UTC(2026, 11, 21) / DAY_MS;

export const utcDay = (date = new Date()) => Math.floor(date.getTime() / DAY_MS);
export const dayDate = day => new Date(day * DAY_MS);
/* Номер для показа: #1, #2, … */
export const dayNumber = (day = utcDay()) => day - DAY_ZERO + 1;

/* Сколько миллисекунд до новых песен (полночь UTC) */
export const msUntilNextDay = (date = new Date()) => (utcDay(date) + 1) * DAY_MS - date.getTime();

/* "05:07:09" */
export function formatCountdown(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const p = n => String(n).padStart(2, "0");
  return `${p(Math.floor(s / 3600))}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`;
}

/* Прошедшие дни от нового к старому: [{ day, num, state | null }] */
export function archiveDays(days, today) {
  const out = [];
  for (let day = today - 1; day >= DAY_ZERO; day--) out.push({ day, num: dayNumber(day), state: days[day] || null });
  return out;
}
