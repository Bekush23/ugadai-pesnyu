/* Работа с названиями и треками. Только чистые функции: без DOM и сети — их легко тестировать. */
import { hasCyrillic, toLatin, sameText, repeatChecker } from "./translit.js";

export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.random() * (i + 1) | 0;
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* Приводим строку к простому виду: маленькие латинские и русские буквы, цифры и пробелы.
   ё = е, украинские и белорусские буквы — как ближайшие русские */
export function norm(s) {
  return String(s || "").toLowerCase()
    .normalize("NFD").replace(/и\u0306/g, "й").replace(/[\u0300-\u036f]/g, "")
    .replace(/[ії]/g, "и").replace(/є/g, "е").replace(/ґ/g, "г")
    .replace(/([а-я])!+/g, "$1 ")            // «Руки Вверх!» — просто знак, а в P!nk это буква
    .replace(/&/g, " and ").replace(/\$/g, "s").replace(/!/g, "i").replace(/[^a-z0-9а-я ]+/g, " ")
    .replace(/\s+/g, " ").trim();
}
/* ---- Исполнители ---- */

/* Имя исполнителя в простом виде: регистр, диакритика, «The» в начале, лишние пробелы.
   "The Weeknd" → "weeknd", "Beyoncé" → "beyonce", "P!nk" → "pink", "JAY-Z" → "jay z" */
export function normalizeArtist(name) {
  return norm(name).replace(/^the /, "").trim();
}

/* Строку исполнителя разбираем на список имён: совместный трек — песня каждого участника.
   "Eminem feat. Rihanna", "X & Y", "X, Y", "X x Y", "X with Y", "X vs. Y" → [x, y].
   "x" считается разделителем только между пробелами, поэтому "Lil Nas X" остаётся целым.
   Компромисс: "Tyler, The Creator" и "Earth, Wind & Fire" тоже разделятся — это лишь
   делает правило «без повторов» чуть строже, ошибок в игре не вызывает. */
export function parseArtists(str) {
  const parts = String(str || "")
    .replace(/[()\[\]]/g, " ")
    .split(/\s+(?:feat\.?|ft\.?|featuring|with|x|х|vs\.?|при участии)\s+|\s*[&,]\s*/i);
  const out = [];
  for (const p of parts) {
    const n = normalizeArtist(p);
    if (n && !out.includes(n)) out.push(n);
  }
  return out;
}

/* Исполнители трека как ключи: русские имена — латиницей, чтобы «Кино» и «Kino» были одним
   ключом. С запоминанием, чтобы не разбирать строку каждый раз */
const artistMemo = new WeakMap();
export function artistsOf(track) {
  let a = artistMemo.get(track);
  if (!a) { a = parseArtists(track.artist).map(n => hasCyrillic(n) ? toLatin(n) : n); artistMemo.set(track, a); }
  return a;
}

/* Есть ли у двух треков общий исполнитель (любое пересечение списков) */
export function sharesArtist(a, b) {
  const keys = artistsOf(b);
  if (artistsOf(a).some(x => keys.includes(x))) return true;
  const A = spelling(a), B = spelling(b);
  if (A.cyrillic === B.cyrillic) return false;
  return A.names.some(x => B.names.some(y => sameText(x, y))); // «Цой» и Tsoi: пишут по-разному, сверяем по звучанию
}
/* Как записан исполнитель. Запоминаем: сравнений бывают сотни тысяч */
const spellingMemo = new WeakMap();
function spelling(track) {
  let s = spellingMemo.get(track);
  if (!s) spellingMemo.set(track, s = { cyrillic: hasCyrillic(norm(track.artist)), names: parseArtists(track.artist) });
  return s;
}

export function hasWords(hay, needle) { return (" " + norm(hay) + " ").includes(" " + norm(needle) + " "); }
export function startsWithArtist(hay, needle) { return (norm(hay) + " ").startsWith(norm(needle) + " "); }

/* Красивое название трека для показа: без «(Remastered)», «(feat. …)», «- Single Version» и т.п. */
export function cleanTitle(t) {
  return String(t || "")
    .replace(/\s*[\(\[][^\)\]]*\b(remaster(ed)?|feat\.?|ft\.?|with|version|from|mono|stereo|single|soundtrack|original|motion picture|bonus|anniversary|edition|deluxe)\b[^\)\]]*[\)\]]/gi, "")
    .replace(/\s*[\(\[][^\)\]]*(ремастер|версия|саундтрек|при участии|из (кино)?фильма|из к\/ф|из сериала)[^\)\]]*[\)\]]/gi, "")
    .replace(/\s+-\s+.*\b(remaster(ed)?|version|mono|stereo|single|from|soundtrack|original|motion picture)\b.*$/i, "")
    .replace(/\s{2,}/g, " ").trim();
}
/* Название для сравнения песен: без регистра, «The», скобок вроде (Remastered) и хвоста « - Single Version» */
export function normalizeTitle(t) {
  return norm(cleanTitle(t)
    .replace(/[\(\[][^\)\]]*[\)\]]/g, " ")
    .replace(/\s+-\s+.*$/, ""))
    .replace(/^the /, "").trim();
}

/* Одинаковые названия, в том числе в разных написаниях: «Группа крови» и Gruppa krovi */
export const sameTitle = (a, b) => sameText(normalizeTitle(a), normalizeTitle(b));

/* Ключ названия: по нему ищем дубли и проверяем ответ */
export function titleKey(t) {
  return norm(cleanTitle(t).replace(/[\(\[][^\)\]]*[\)\]]/g, "").replace(/\s+-\s+.*$/, ""));
}

/* Фильтр мусорных версий: karaoke, live, remix и т.п. */
const BAD_EXTRA = /remix|\bmix\b|\blive\b|acoustic|instrumental|karaoke|demo|\bcover\b|sped|slowed|\b8d\b|reprise|commentary|cappella|unplugged|session|rehearsal|stripped|orchestral|extended|\bclub\b|\bdub\b|\bedit\b|piano|lullaby|chopped|screwed|clean|rework|re-?recorded|ремикс|микс|концерт|жив(ая|ой|ое|ьем|ьём)|акустич|караоке|минус|инструментал|кавер|демо/i;
const BAD_TITLE = /karaoke|tribute|in the style of|originally performed|made famous|^(intro|outro|interlude|skit)\b|\b(skit|interlude)\b|караоке|минусовка/i;
const BAD_COLL = /karaoke|tribute|originally performed|made famous|in the style of|\blive (at|from|in|on)\b|\(live\)|\[live\]|- live\b|\blive$|unplugged|lullab|workout|8-bit|piano|kidz bop|cover|караоке|концерт|трибьют|кавер|в стиле/i;

/* r — «сырой» результат iTunes API */
export function isGood(r) {
  if (!r || r.wrapperType !== "track" || r.kind !== "song" || !r.previewUrl) return false;
  const t = r.trackName || "";
  if (BAD_TITLE.test(t)) return false;
  const extras = (t.match(/[\(\[][^\)\]]*[\)\]]/g) || []).join(" ") + " " + t.split(/\s+-\s+/).slice(1).join(" ");
  if (BAD_EXTRA.test(extras)) return false;
  if (BAD_COLL.test(r.collectionName || "")) return false;
  return true;
}
export const yearOf = r => parseInt(String(r.releaseDate || "").slice(0, 4), 10);

/* Из ответа iTunes делаем компактный трек игры */
export function toTrack(r, cat) {
  return {
    id: r.trackId,
    title: cleanTitle(r.trackName) || r.trackName,
    key: titleKey(r.trackName),
    artist: r.artistName,
    artistKey: norm(r.artistName),
    preview: r.previewUrl,
    art: (r.artworkUrl100 || "").replace(/\/\d+x\d+(bb)?\./, "/600x600bb."),
    url: r.trackViewUrl || r.collectionViewUrl || "https://music.apple.com/",
    cat
  };
}

/* Адрес песни на music.apple.com. Старые ссылки itunes.apple.com переводим туда же,
   а если ссылки нет — собираем по номеру трека */
export function appleMusicUrl(track) {
  const m = /^https:\/\/(?:geo\.)?(?:music|itunes)\.apple\.com(\/.+)$/.exec(track.url || "");
  return "https://music.apple.com" + (m ? m[1] : "/us/song/" + track.id);
}

/* Убираем дубли, сохраняя порядок (iTunes отдаёт популярное раньше) */
export function dedupe(tracks) {
  const repeated = repeatChecker();
  return tracks.filter(t => t.key && !repeated(t.key));
}

/* Не больше n треков одного артиста, чтобы он не занял всю игру */
export function capPerArtist(tracks, n) {
  const cnt = new Map();
  return tracks.filter(t => {
    const k = artistsOf(t)[0] || t.artistKey; // основной исполнитель
    const c = cnt.get(k) || 0;
    cnt.set(k, c + 1);
    return c < n;
  });
}
