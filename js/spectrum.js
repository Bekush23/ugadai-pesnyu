/* Расчёты по звуку: спектр для визуализатора, начало слышимой части. Только математика: без DOM и Web Audio. */

export const FFT_SIZE = 2048; // ~46 мс звука при 44,1 кГц

/* Быстрое преобразование Фурье на месте. Длина массивов — степень двойки */
export function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1, step = -2 * Math.PI / len;
    for (let k = 0; k < half; k++) {
      const c = Math.cos(step * k), s = Math.sin(step * k);
      for (let a = k; a < n; a += len) {
        const b = a + half;
        const x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c;
        re[b] = re[a] - x; im[b] = im[a] - y;
        re[a] += x; im[a] += y;
      }
    }
  }
}

const MIN_HZ = 60, MAX_HZ = 12_000;
/* Частота нижней границы столбика i: шаг в равное число раз, как слышит ухо */
export const bandHz = (i, bars) => MIN_HZ * (MAX_HZ / MIN_HZ) ** (i / bars);

/* Высота столбиков (0…1) для момента sec. samples — звук в моно (Float32Array) */
export function bandLevels(samples, rate, sec, bars) {
  const re = new Float32Array(FFT_SIZE), im = new Float32Array(FFT_SIZE);
  const from = Math.round(sec * rate) - FFT_SIZE / 2;
  for (let i = 0; i < FFT_SIZE; i++) {
    const win = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (FFT_SIZE - 1)); // окно Ханна
    re[i] = (samples[from + i] || 0) * win;
  }
  fft(re, im);
  const hzPerBin = rate / FFT_SIZE, out = [];
  for (let b = 0; b < bars; b++) {
    const lo = Math.max(1, Math.round(bandHz(b, bars) / hzPerBin));
    const hi = Math.min(FFT_SIZE / 2, Math.max(lo + 1, Math.round(bandHz(b + 1, bars) / hzPerBin)));
    let peak = 0;
    for (let k = lo; k < hi; k++) peak = Math.max(peak, Math.hypot(re[k], im[k]));
    const db = 20 * Math.log10(peak * 4 / FFT_SIZE + 1e-9);
    // Высокие частоты в музыке тише: приподнимаем их на 3 дБ за октаву, чтобы правый край не «спал»
    const tilt = 3 * Math.log2(bandHz(b, bars) / 1000);
    out.push(Math.min(1, Math.max(0, (db + tilt + 60) / 50)));
  }
  return out;
}

/* Два канала → один */
export function toMono(buf) {
  const a = buf.getChannelData(0);
  if (buf.numberOfChannels < 2) return a;
  const b = buf.getChannelData(1), out = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) out[i] = (a[i] + b[i]) / 2;
  return out;
}

/* С какой секунды запись слышно. Почти все превью начинаются сразу, но у некоторых в начале
   тишина, и отрывок в 0,1 с был бы пустым. Дальше maxSec не ищем: тихое вступление — часть песни */
export function audibleStart(samples, rate, maxSec = 1) {
  const win = Math.round(rate / 100), limit = 0.01; // окно 10 мс, порог −40 дБ
  for (let from = 0; from + win <= Math.min(samples.length, maxSec * rate); from += win) {
    let sum = 0;
    for (let i = from; i < from + win; i++) sum += samples[i] * samples[i];
    if (Math.sqrt(sum / win) >= limit) return from / rate;
  }
  return 0;
}
