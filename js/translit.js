/* Кириллица и латиница: одно и то же слово в двух написаниях. Только функции над строками.
   Латиницу с латиницей здесь никогда не сравниваем: для английских названий правило
   прежнее, строгое. Звучание сверяем, только когда алфавиты разные. */

export const hasCyrillic = s => /[а-я]/.test(s);

const LETTERS = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m",
  н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "kh", ц: "ts", ч: "ch", ш: "sh", щ: "shch",
  ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya"
};
/* "группа крови" → "gruppa krovi". Принимает строку после norm() */
export const toLatin = s => s.replace(/[а-я]/g, c => LETTERS[c]);

/* Звучание слова: люди пишут транслитом по-разному, поэтому варианты сводим к одному.
   tsoy = tsoi = цой; khochu = hochu = хочу; belye = belyie = белые.
   ^ помечает шипящие: по недописанному "z" всё равно находится "жуки" */
export function soundOf(word) {
  return toLatin(word)
    .replace(/s(?:h?c)?h/g, "s^")            // sh, sch, shch: ш и щ
    .replace(/zh/g, "z^").replace(/t?ch/g, "c^").replace(/t[sz]/g, "t^")
    .replace(/kh/g, "h").replace(/ph/g, "f").replace(/x/g, "ks").replace(/w/g, "v").replace(/ck|c(?!\^)|q/g, "k")
    .replace(/[yj]o/g, "e")                  // ё пишут и yo, и e
    .replace(/([aeou])io/g, "$1e")           // rayony = raiony = районы
    .replace(/[yj]/g, "i").replace(/i+e/g, "e").replace(/i+u/g, "u") // lyubov = lubov
    .replace(/(.)\1+/g, "$1");               // gruppa = grupa
}

/* Строки после norm(). Пробелы не важны: "bi2" = "би 2" */
const solidMemo = new Map(); // имена и названия повторяются — второй раз не считаем
const solid = s => {
  let r = solidMemo.get(s);
  if (r == null) solidMemo.set(s, r = soundOf(s.replace(/ /g, "")));
  return r;
};
export const sameText = (a, b) =>
  a === b || (hasCyrillic(a) !== hasCyrillic(b) && a !== "" && b !== "" && solid(a) === solid(b));

/* Проверка на повторы с учётом двух написаний: функция отвечает true, если такая строка уже была */
export function repeatChecker() {
  const exact = new Set(), sounds = [new Set(), new Set()];
  return s => {
    const own = hasCyrillic(s) ? 1 : 0, sound = solid(s);
    if (exact.has(s) || sounds[1 - own].has(sound)) return true;
    exact.add(s);
    sounds[own].add(sound);
    return false;
  };
}
