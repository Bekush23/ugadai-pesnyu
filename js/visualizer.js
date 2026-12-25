/* Визуализатор: столбики двигаются по настоящему спектру песни.
   Звук игры идёт через обычный <audio>, Web Audio его не трогает: мы отдельно
   декодируем копию отрывка и рисуем спектр по текущей позиции плеера. Поэтому сбой здесь
   не может заглушить музыку. Не получилось (старый браузер, сеть, CORS) — остаётся
   прежняя CSS-анимация: она работает, пока у body нет класса "viz". */
import { bandLevels } from "./spectrum.js";
import { reducedMotion } from "./motion.js";

const OfflineCtx = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
const RATE = 44_100;
let clip = null;        // { samples, rate } текущего отрывка
let loading = null;     // AbortController текущей загрузки
let raf = 0;

/* Готовим отрывок. Ошибок не бросает */
export async function loadVisual(url) {
  stopVisual();
  loading?.abort();
  clip = null;
  if (!OfflineCtx || reducedMotion() || navigator.connection?.saveData) return;
  const ctl = loading = new AbortController();
  try {
    const res = await fetch(url, { signal: ctl.signal });
    if (!res.ok) return;
    const data = await res.arrayBuffer();
    const ctx = new OfflineCtx(1, 1, RATE);
    // Колбэки, а не Promise: старый Safari понимает только их
    const buf = await new Promise((ok, bad) => { ctx.decodeAudioData(data, ok, bad)?.catch?.(bad); });
    if (ctl.signal.aborted) return;
    clip = { samples: toMono(buf), rate: buf.sampleRate };
  } catch { /* останется CSS-анимация */ }
}

function toMono(buf) {
  const a = buf.getChannelData(0);
  if (buf.numberOfChannels < 2) return a;
  const b = buf.getChannelData(1), out = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) out[i] = (a[i] + b[i]) / 2;
  return out;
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
