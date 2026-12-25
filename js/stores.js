/* Магазины iTunes. У каждой страны свой каталог: часть песен в других странах недоступна, а имена
   записаны по-разному (в RU — «Кино», в US — Kino). Номер трека в разных странах один и тот же,
   но есть он не везде, поэтому категория хранит и номера, и страну. */
import { norm } from "./tracks.js";
import { hasCyrillic } from "./translit.js";

export const DEFAULT_STORE = "US";
/* Для русских песен. Сравнивали 12 стран: все проверенные хиты нашлись в RU и US,
   но в US имена исполнителей записаны латиницей, а в RU — кириллицей */
export const RUSSIAN_STORE = "RU";

/* Страна категории или жанра: поле country, без него — США */
export const storeOf = cat => cat.country || DEFAULT_STORE;
/* Где искать артиста: имя кириллицей — в русском магазине */
export const storeForQuery = query => hasCyrillic(norm(query)) ? RUSSIAN_STORE : DEFAULT_STORE;
