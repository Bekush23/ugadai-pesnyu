/* Поиск песни в списке подсказок. Только данные.
   Свободный текст не отправляется, поэтому опечатки прощаем здесь: по «bohemain» находим
   Bohemian Rhapsody. Песня находится в обоих написаниях: и по «gruppa krovi», и по «группа крови». */
import { norm, normalizeArtist, normalizeTitle } from "./tracks.js";
import { hasCyrillic, soundOf, repeatChecker } from "./translit.js";

/* Слова с дефисом и точками ещё и слитно: a-ha находится по «aha», T.V. — по «tv» */
const joined = text => text.split(/\s+/).filter(w => /[\p{L}\d][-.][\p{L}\d]/u.test(w)).map(w => " " + norm(w.replace(/[-.]/g, ""))).join("");

/* Список песен без повторов → [{ artist, title, hay, cyr, lat }] по алфавиту.
   hay — слова как есть, cyr и lat — звучание русских и латинских слов: с ним сравниваем слово
   запроса из другого алфавита */
export function songIndex(songs) {
  const repeated = repeatChecker(), items = [];
  for (const { artist, title } of songs) {
    if (repeated(normalizeTitle(title) + "|" + normalizeArtist(artist))) continue;
    const hay = norm(title + " " + artist) + joined(title + " " + artist), words = hay.split(" ").filter(Boolean);
    const sounds = own => words.filter(w => hasCyrillic(w) === own).map(soundOf).filter(Boolean);
    items.push({ artist, title, hay, cyr: sounds(true), lat: sounds(false) });
  }
  return items.sort((a, b) => a.title.localeCompare(b.title));
}

/* Расстояние Дамерау–Левенштейна: сколько букв нужно заменить, вставить, удалить
   или переставить местами соседние («Bohemain» → «Bohemian» — одна ошибка, а не две) */
export function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/* Сколько опечаток прощаем в слове: короткие — строго */
const allowedTypos = len => len <= 3 ? 0 : len <= 6 ? 1 : 2;
/* Слово запроса похоже на начало слова песни («rapso» → rhapsody) */
const fuzzyStart = (q, word) => {
  const typos = allowedTypos(q.length);
  for (let len = q.length - 1; len <= q.length + 1; len++) {
    if (len > 0 && len <= word.length + 1 && levenshtein(q, word.slice(0, len)) <= typos) return true;
  }
  return false;
};

/* Подсказки: все слова запроса есть в «название исполнитель». Сначала то, что начинается
   с запроса, потом совпадения с начала слова, потом остальные. Точных нет — ищем с опечатками */
export function findSongs(index, query, limit = 8) {
  // Слово с дефисом сначала ищем слитно: «a-ha» как «a» и «ha» нашлось бы в половине песен
  const solid = query.replace(/([\p{L}\d])[-.](?=[\p{L}\d])/gu, "$1");
  if (solid !== query) {
    const found = find(index, solid, limit);
    if (found.length) return found;
  }
  return find(index, query, limit);
}
function find(index, query, limit) {
  const words = norm(query).split(" ").filter(Boolean);
  if (!words.length) return [];
  const q = words.join(" ");
  const asked = words.map(w => ({ w, sound: soundOf(w), other: hasCyrillic(w) ? "lat" : "cyr" }));
  // Слово есть как написано или его звучание совпадает с началом слова из другого алфавита
  const heard = (it, a) => !!a.sound && it[a.other].some(s => s.startsWith(a.sound));
  const rank = it => it.hay.startsWith(q) ? 0 : (" " + it.hay).includes(" " + q) ? 1
    : (" " + it.hay).includes(" " + words[0]) || heard(it, asked[0]) ? 2 : 3;
  // Короткое слово — только с начала слова: «aha» не должно находить «Graham»
  const has = (it, w) => w.length <= 3 ? (" " + it.hay).includes(" " + w) : it.hay.includes(w);
  let found = index.filter(it => asked.every(a => has(it, a.w) || heard(it, a)));
  if (!found.length) {
    found = index.filter(it => {
      const hw = it.hay.split(" ");
      return asked.every(a => hw.some(h => h.startsWith(a.w) || fuzzyStart(a.w, h))
        || it[a.other].some(s => fuzzyStart(a.sound, s)));
    });
  }
  return found.map(it => ({ it, r: rank(it) })).sort((a, b) => a.r - b.r).slice(0, limit).map(x => x.it);
}

/* Какую подсказку берёт Enter: выбранную стрелками, а если не выбрана — первую. Нет подсказок — -1 */
export const enterChoice = (count, active) => count ? Math.max(0, active) : -1;
