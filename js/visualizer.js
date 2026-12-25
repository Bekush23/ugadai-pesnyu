/* Визуализатор: столбики двигаются по настоящему спектру песни.
   Звук игры идёт через обычный <audio>, Web Audio его не трогает: мы отдельно
   декодируем копию отрывка и рисуем спектр по текущей позиции плеера. Поэтому сбой здесь
   не может заглушить музыку. Не получилось (старый браузер, сеть, CORS) — остаётся
   прежняя CSS-анимация: она работает, пока у body нет класса "viz". */
import { decodePreview, canDecode } from "./decode.js";
import { bandLevels, toMono } from "./spectrum.js";
import { reducedMotion } from "./motion.js";

let clip = null;        // { samples, rate } текущего отрывка
let loading = null;     // AbortController текущей загрузки
let raf = 0;

/* Готовим отрывок. Ошибок не бросает */
export async function loadVisual(url) {
  stopVisual();
  loading?.abort();
  clip = null;
  if (!canDecode || reducedMotion() || navigator.connection?.saveData) return;
  const ctl = loading = new AbortController();
  try {
    const buf = await decodePreview(url, { signal: ctl.signal });
    if (!ctl.signal.aborted) clip = { samples: toMono(buf), rate: buf.sampleRate };
  } catch { /* останется CSS-анимация */ }
}

/* Рисуем, пока не вызван stopVisual. getTime() — позиция плеера в секундах.
   Если отрывок ещё не декодирован, подхватим его, как только он будет готов. */
export function startVisual(bars, getTime) {
  stopVisual();
  if (reducedMotion()) return;
  const shown = new Array(bars.length).fill(0);
  const draw = () => {
    raf = requestAnimationFrame(draw);
    if (!clip) return;
    document.body.classList.add("viz");
    bandLevels(clip.samples, clip.rate, getTime(), bars.length).forEach((v, i) => {
      shown[i] = Math.max(v, shown[i] * 0.88); // вверх сразу, вниз плавно
      bars[i].style.height = (8 + 92 * shown[i]).toFixed(1) + "%";
    });
  };
  raf = requestAnimationFrame(draw);
}

export function stopVisual() {
  cancelAnimationFrame(raf);
  document.body.classList.remove("viz");
  document.querySelectorAll("#eq span").forEach(s => { s.style.height = ""; });
}
