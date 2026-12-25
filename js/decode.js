/* Загрузка и декодирование превью в звуковые данные. Общее для точных отрывков (clip.js)
   и визуализатора (visualizer.js). Apple разрешает читать превью с других сайтов (CORS). */
const OfflineCtx = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
export const canDecode = !!OfflineCtx;

/* → AudioBuffer. Бросает ошибку, если браузер не умеет, нет сети или файл не прочитался */
export async function decodePreview(url, { signal } = {}) {
  if (!canDecode) throw new Error("no-web-audio");
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error("http-" + res.status);
  const data = await res.arrayBuffer();
  const ctx = new OfflineCtx(1, 1, 44_100);
  // Колбэки, а не Promise: старый Safari понимает только их
  const buffer = await new Promise((ok, bad) => { ctx.decodeAudioData(data, ok, bad)?.catch?.(bad); });
  signal?.throwIfAborted?.();
  return buffer;
}
