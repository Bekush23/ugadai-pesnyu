/* Достраивает списки песен дня по жанрам: node tools/make-schedules.mjs [дней]
   Уже записанные дни НЕ меняет, только дописывает новые в конец js/schedules/index.js.
   Без числа берёт длину списка «Хитов»: у всех списков она должна совпадать, тогда по кругу
   они идут вместе и песни разных вкладок не совпадают в один день.
   Правила: 1) в один день песни вкладок разные; 2) песня возвращается, только когда прошло
   60% списка жанра; 3) исполнитель не повторяется 3 дня подряд. */
import { writeFileSync } from "node:fs";
import { CATS } from "../js/categories.js";
import { DAILY_SONGS } from "../js/daily-songs.js";
import { normalizeTitle } from "../js/daily.js";
import { parseArtists } from "../js/tracks.js";

const file = new URL("../js/schedules/index.js", import.meta.url);
const old = await import(file).then(m => m.SCHEDULES, () => ({}));
const ids = Object.keys(CATS);
const days = Number(process.argv[2]) || DAILY_SONGS.length;

// Генератор случайных чисел с постоянным зерном: один и тот же запуск даёт один и тот же список
let seed = 20261221 + Math.max(0, ...Object.values(old).map(l => l.length));
const random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };

const song = ([id, artist, title]) => ({ id, key: normalizeTitle(title), artists: parseArtists(artist) });
const clash = (a, b) => a.key === b.key || a.id === b.id;
const pools = Object.fromEntries(ids.map(g => [g, CATS[g].tracks.map(song)]));
const plan = Object.fromEntries(ids.map(g => [g, (old[g] || []).map(id => pools[g].find(s => s.id === id))]));
const hits = DAILY_SONGS.map(song);
// Сначала самые короткие списки: у них меньше выбора
const order = [...ids].sort((a, b) => pools[a].length - pools[b].length);

for (let d = 0; d < days; d++) {
  const today = [hits[d % hits.length], ...ids.map(g => plan[g][d]).filter(Boolean)];
  for (const g of order) {
    if (plan[g][d]) continue;
    const recent = plan[g].slice(-Math.floor(pools[g].length * 0.6));
    const lastArtists = plan[g].slice(-3).flatMap(s => s.artists);
    const used = s => plan[g].filter(x => x.id === s.id).length;
    const free = pools[g].filter(s => !today.some(t => clash(t, s)) && !recent.includes(s) && !s.artists.some(a => lastArtists.includes(a)));
    if (!free.length) throw new Error(`${g}: на день ${d + 1} нет подходящей песни`);
    const least = Math.min(...free.map(used));
    const best = free.filter(s => used(s) === least);
    const pick = best[Math.floor(random() * best.length)];
    plan[g].push(pick); today.push(pick);
  }
}

const row = list => { const out = []; for (let i = 0; i < list.length; i += 10) out.push("    " + list.slice(i, i + 10).map(s => s.id).join(", ")); return out.join(",\n"); };
writeFileSync(file, `/* Песни дня по жанрам: номера треков из js/categories.js. Первый номер — день №1 (21.12.2026 по UTC).
   Файл пишет tools/make-schedules.mjs. ВАЖНО: порядок не менять и номера не удалять, иначе
   у прошедших дней сменятся песни. Новые дни — только в КОНЕЦ (это и делает скрипт). */
export const SCHEDULES = {
${ids.map(g => `  ${g}: [\n${row(plan[g])}\n  ]`).join(",\n")}
};
`);
console.log(ids.map(g => `${g}: ${plan[g].length} дней`).join(", "));
