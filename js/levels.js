/* Уровни сложности классики. Только данные: без DOM и звука.
   clip    — сколько секунд звучит отрывок;
   answer  — сколько секунд даётся на ответ (часы идут с начала отрывка);
   mult    — множитель очков;
   options — как подбираются варианты:
     "artists"    — 4 разных исполнителя, на кнопках исполнитель и название;
     "similar"    — тоже разные исполнители, но неверные варианты близки по году (±5 лет);
     "sameArtist" — все 4 песни одного исполнителя, на кнопках только названия;
     "none"       — вариантов нет, ответ вводится текстом;
   randomStart — отрывок с любого места превью, а не из первых секунд. */
export const LEVELS = {
  easy:   { id: "easy",   name: "Лёгкий",  clip: 10, answer: 10, mult: 1,   options: "artists",    randomStart: false },
  medium: { id: "medium", name: "Средний", clip: 5,  answer: 10, mult: 1.5, options: "similar",    randomStart: true },
  hard:   { id: "hard",   name: "Сложный", clip: 2,  answer: 10, mult: 2,   options: "sameArtist", randomStart: true },
  expert: { id: "expert", name: "Эксперт", clip: 2,  answer: 20, mult: 3,   options: "none",       randomStart: true }
};
export const LEVEL_IDS = Object.keys(LEVELS);
export const DEFAULT_LEVEL = "easy";

/* Уровень по id; неизвестный (испорченные настройки) — лёгкий */
export const levelOf = id => LEVELS[id] || LEVELS[DEFAULT_LEVEL];

/* Одна строка об уровне для главного экрана */
export function describeLevel(level) {
  const what = {
    artists: "4 варианта с исполнителем",
    similar: "со случайного места, похожие варианты",
    sameArtist: "4 песни одного исполнителя",
    none: "без вариантов, ответ вводится"
  }[level.options];
  const mult = level.mult === 1 ? "" : ` · очки ×${String(level.mult).replace(".", ",")}`;
  return `${level.clip}\u00a0с, ${what}${mult}`;
}

/* С какой секунды превью играть отрывок длиной clip.
   randomStart — с любого места, где отрывок целиком помещается до конца превью;
   иначе — как раньше, в первых 15 секундах. Небольшой запас в конце: превью
   бывает короче, чем обещает iTunes */
export function clipStart(duration, clip, randomStart, random = Math.random) {
  const dur = isFinite(duration) && duration > 0 ? duration : 30;
  const room = Math.max(0, dur - clip - 0.5);
  return random() * (randomStart ? room : Math.min(15, room));
}
