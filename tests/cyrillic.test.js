/* Тесты кириллицы: нормализация, транслит, подсказки */
import { test, assert, assertEqual } from "./harness.js";
import { norm, normalizeArtist, normalizeTitle, titleKey, parseArtists, sharesArtist, cleanTitle, dedupe, isGood } from "../js/tracks.js";
import { sameText, soundOf } from "../js/translit.js";
import { sameSong, judge } from "../js/guess.js";
import { songIndex, findSongs } from "../js/search.js";
import { recordKey } from "../js/game.js";
import { CATS } from "../js/categories.js";
import { GENRES } from "../js/genres.js";
import { storeOf, storeForQuery, DEFAULT_STORE } from "../js/stores.js";

test("Кириллица сохраняется: регистр, ё = е, й не теряется", () => {
  assertEqual(norm("  ВСЁ идёт по Плану "), "все идет по плану");
  assertEqual(norm("Йод"), "йод");
  assertEqual(norm("Йод".normalize("NFD")), "йод", "й из двух символов — та же буква");
  assertEqual(normalizeTitle("Группа крови (Remastered)"), "группа крови");
  assertEqual(titleKey("Группа крови - Single Version"), "группа крови");
  assertEqual(normalizeArtist("Руки Вверх!"), "руки вверх");
  assertEqual(cleanTitle("Последний герой (Ремастеринг 2019)"), "Последний герой");
});

test("Латиница нормализуется как раньше", () => {
  assertEqual([norm("P!nk"), norm("Beyoncé & JAY-Z"), norm("Ke$ha")], ["pink", "beyonce and jay z", "kesha"]);
});

test("parseArtists: русские совместные треки", () => {
  assertEqual(parseArtists("MiyaGi & Andy Panda"), ["miyagi", "andy panda"]);
  assertEqual(parseArtists("Баста feat. Полина Гагарина"), ["баста", "полина гагарина"]);
  assertEqual(parseArtists("Звери х Баста"), ["звери", "баста"], "русская «х» между именами");
  assertEqual(parseArtists("Король и Шут"), ["король и шут"], "«и» — часть имени");
});

test("Транслит: разные написания одного названия", () => {
  for (const [ru, ...ways] of [
    ["группа крови", "gruppa krovi", "grupa krovi"], ["белые розы", "belye rozy", "belyie rozi"],
    ["хочу перемен", "khochu peremen", "hochu peremen"], ["все идет по плану", "vsyo idyot po planu", "vse idet po planu"],
    ["любовь", "lyubov", "lubov", "ljubov"], ["районы кварталы", "rayony kvartaly", "raiony kvartaly"],
    ["мумий тролль", "mumiy troll", "mumii troll"], ["макс корж", "maks korzh", "max korzh"],
    ["би 2", "bi 2", "bi2"], ["желтые цветы", "zheltye tsvety"], ["цой", "tsoy", "tsoi"], ["я сошла с ума", "ya soshla s uma"]
  ]) for (const w of ways) assert(sameText(ru, w) && sameText(w, ru), `${ru} / ${w}: ${soundOf(ru)} и ${soundOf(w)}`);
});

test("Транслит не склеивает разные слова и не ослабляет сравнение внутри одного алфавита", () => {
  assert(!sameText("кино", "kiss") && !sameText("звери", "zemfira") && !sameText("", "кино"));
  assert(!sameText("group", "grup") && !sameText("sun", "sunn"), "латиница с латиницей — строго");
  assert(!sameText("группа", "група"), "кириллица с кириллицей — строго");
});

const KINO = { artist: "Кино", title: "Группа крови" };
const LAT = { artist: "kino", title: "gruppa krovi" };

test("Ответ транслитом засчитывается, и наоборот", () => {
  assert(sameSong(LAT, KINO) && sameSong(KINO, LAT));
  assertEqual(judge({ artist: "Kino", title: "Pachka Sigaret" }, KINO), "artist");
  assertEqual(judge({ artist: "Splin", title: "Gruppa krovi" }, KINO), "wrong");
  assert(sharesArtist({ artist: "Viktor Tsoi" }, { artist: "Виктор Цой" }) && !sharesArtist({ artist: "Би-2" }, { artist: "Сплин" }));
  assertEqual(dedupe([KINO, LAT, KINO].map(s => ({ ...s, key: titleKey(s.title) }))).length, 1);
});

const INDEX = songIndex([
  KINO, LAT, { artist: "Кино", title: "Звезда по имени Солнце" }, { artist: "Би-2", title: "Мой рок-н-ролл" },
  { artist: "Звери", title: "Районы-кварталы" }, { artist: "MiyaGi & Andy Panda", title: "Там ревели горы" },
  { artist: "Руки Вверх!", title: "Крошка моя" }, { artist: "ABBA", title: "Dancing Queen" }, { artist: "Queen", title: "Bohemian Rhapsody" }
]);
const first = q => { const r = findSongs(INDEX, q)[0]; return r ? `${r.artist} — ${r.title}` : null; };

test("Подсказки ищут в обоих написаниях", () => {
  assertEqual(INDEX.length, 8, "одна песня в двух написаниях — одна подсказка");
  for (const q of ["группа крови", "ГРУППА", "gruppa krovi", "kino gruppa", "кино крови", "Kino — gr"]) assertEqual(first(q), "Кино — Группа крови", q);
  for (const [q, want] of [["bi2", "Би-2 — Мой рок-н-ролл"], ["би2 рок", "Би-2 — Мой рок-н-ролл"], ["raiony", "Звери — Районы-кварталы"],
    ["miyagi tam reveli", "MiyaGi & Andy Panda — Там ревели горы"], ["мияги", "MiyaGi & Andy Panda — Там ревели горы"],
    ["ruki vverh", "Руки Вверх! — Крошка моя"], ["абба", "ABBA — Dancing Queen"]]) assertEqual(first(q), want, q);
});

test("Подсказки: опечатки в кириллице и в транслите", () => {
  for (const [q, want] of [["звезда по имени сонце", "Кино — Звезда по имени Солнце"], ["звзеда", "Кино — Звезда по имени Солнце"],
    ["кварталлы", "Звери — Районы-кварталы"], ["zvesda po imeni", "Кино — Звезда по имени Солнце"], ["крошко моя", "Руки Вверх! — Крошка моя"]]) {
    assertEqual(first(q), want, q);
  }
  assertEqual([first("привет"), first("ъъъ"), first("щщщ")], [null, null, null]);
});

test("Рекорд артиста: регистр и ё не создают второй", () => {
  const key = n => recordKey({ type: "artist", query: n }, n);
  assertEqual(key("ЁЛКА"), key("Елка"));
  assert(key("Кино") !== key("Звери"));
});

test("Мусорные версии отсеиваются и по-русски", () => {
  const r = (trackName, collectionName = "Альбом") => isGood({ wrapperType: "track", kind: "song", previewUrl: "x", trackName, collectionName });
  assert(r("Группа крови") && r("Живой") && r("Концерт окончен"), "обычные названия остаются");
  for (const t of ["Группа крови (Концертная версия)", "Прогулка (Live)", "Районы (Ремикс)", "Кукушка (Караоке)"]) assert(!r(t), t);
  assert(!r("Кукушка", "Лучшие песни в стиле караоке"));
});

test("Правило для названий на разных алфавитах не склеило ни одной пары зарубежных песен", () => {
  const all = Object.values(CATS).flatMap(c => c.tracks.map(([, artist, title]) => ({ artist, title })));
  const strict = new Set(all.map(s => normalizeTitle(s.title) + "|" + normalizeArtist(s.artist)));
  assertEqual(songIndex(all).length, strict.size);
});

test("Магазин: страна берётся из категории, артиста кириллицей ищем в русском", () => {
  assertEqual([storeOf({ country: "RU" }), storeOf({})], ["RU", DEFAULT_STORE]);
  assertEqual(["Кино", "ЁЛКА", "MiyaGi & Энди Панда"].map(storeForQuery), ["RU", "RU", "RU"]);
  assertEqual(["Queen", "Beyoncé", "", "a-ha"].map(storeForQuery), ["US", "US", "US", "US"]);
  for (const [id, c] of Object.entries(CATS)) assert(/^[A-Z]{2}$/.test(storeOf(c)), id + ": страна — две заглавные буквы");
  for (const g of GENRES.slice(1)) assertEqual(storeOf(g), storeOf(CATS[g.id]), g.name + ": у вкладки та же страна, что у категории");
});
