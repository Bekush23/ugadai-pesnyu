/* Правила кнопки звука и ползунка. Только данные: без DOM и звука.
   adjustable — может ли сайт менять громкость. На iPhone и iPad не может: сохранённую
   громкость там не учитываем, иначе значок показывал бы 🔇 при играющей музыке. */

export const isSilent = (s, adjustable) => s.muted || (adjustable && s.volume === 0);

/* Нажатие на кнопку звука → новые настройки */
export function toggleSound(s, adjustable) {
  if (!isSilent(s, adjustable)) return { ...s, muted: true };
  // Включаем с нуля — ставим половину, иначе «включённый» звук остался бы неслышным
  return { ...s, muted: false, volume: adjustable && s.volume === 0 ? 0.5 : s.volume };
}

/* Сдвинули ползунок → новые настройки */
export const slideVolume = (s, volume) => ({ ...s, volume, muted: false });
