/* Точные короткие отрывки. <audio> не умеет играть ровно 0,1 с: он опаздывает и со стартом,
   и с остановкой. Поэтому играем декодированный звук через Web Audio, где длина задаётся
   с точностью до отсчёта. Не вышло (старый браузер, сеть) — запасной путь через <audio>. */
import * as audio from "./audio.js";
import { decodePreview } from "./decode.js";
import { audibleStart, toMono } from "./spectrum.js";

const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
const EDGE = 0.003;       // плавные края отрывка, сек: без них слышен щелчок
const KEEP = 2;           // декодированное превью занимает ~10 МБ — держим текущее и следующее
let ctx = null, master = null, level = 1;
let current = null;       // { stop } того, что сейчас играет
const cache = new Map();  // url → Promise<sound>

/* Вызывать прямо в обработчике нажатия: иначе iPhone не разрешит звук */
export function unlockClip() {
  audio.unlockAudio();
  try {
    // iPhone в беззвучном режиме глушит Web Audio; тип "playback" просит играть, как плеер
    if (navigator.audioSession) navigator.audioSession.type = "playback";
    if (!ctx && Ctx) {
      ctx = new Ctx();
      master = ctx.createGain();
      master.gain.value = level;
      master.connect(ctx.destination);
    }
    ctx?.resume()?.catch?.(() => {});
  } catch { ctx = null; }
}

/* Громкость 0…1 (0 — звук выключен) */
export function setClipLevel(v) {
  level = v;
  if (master) master.gain.value = v;
}

/* Готовим превью → { url, buffer | null, from }. from — где начинается слышимый звук.
   buffer = null — играть будем через <audio>. Бросает ошибку, если не вышло никак */
export function loadSound(url) {
  if (!cache.has(url)) {
    const p = load(url);
    cache.set(url, p);
    p.catch(() => cache.delete(url));
    while (cache.size > KEEP) cache.delete(cache.keys().next().value);
  }
  return cache.get(url);
}
async function load(url) {
  if (Ctx) {
    try {
      const buffer = await decodePreview(url);
      return { url, buffer, from: audibleStart(toMono(buffer), buffer.sampleRate) };
    } catch { /* пробуем через <audio> */ }
  }
  await audio.loadClip(url, { randomStart: false });
  return { url, buffer: null, from: 0 };
}

/* Ставим кусок звука в расписание → { source, seconds }. Отдельно от playSound, чтобы можно было
   проверить точность на OfflineAudioContext */
export function schedule(context, out, buffer, { at, from, seconds }) {
  const len = Math.min(seconds, buffer.duration - from);
  const source = context.createBufferSource(), edge = context.createGain();
  source.buffer = buffer;
  edge.gain.setValueAtTime(0, at);
  edge.gain.linearRampToValueAtTime(1, at + EDGE);
  edge.gain.setValueAtTime(1, at + len - EDGE);
  edge.gain.linearRampToValueAtTime(0, at + len);
  source.connect(edge).connect(out);
  source.start(at, from, len);
  return { source, seconds: len };
}

/* Контекст готов? Safari после звонка или блокировки экрана может «уснуть» и не ответить */
async function ready() {
  if (!ctx) return false;
  if (ctx.state !== "running") {
    await Promise.race([ctx.resume().catch(() => {}), new Promise(r => setTimeout(r, 800))]);
  }
  return ctx.state === "running";
}

/* Играем seconds секунд с начала (или с секунды start превью — классика на среднем и выше).
   onProgress(sec) — сколько прозвучало. Promise завершается, когда отрывок кончился
   или остановлен stopSound() */
export async function playSound(sound, seconds, onProgress, start = null) {
  stopSound();
  const me = current = { stop() { me.stopped = true; } };
  const web = !!sound.buffer && await ready();
  if (me.stopped) return;
  if (!web) return playFallback(me, sound, seconds, onProgress, start);

  const at = ctx.currentTime + 0.02;
  const from = start == null ? sound.from : Math.min(start, Math.max(0, sound.buffer.duration - seconds));
  const { source, seconds: len } = schedule(ctx, master, sound.buffer, { at, from, seconds });
  await new Promise(resolve => {
    let raf = 0;
    const step = () => {
      onProgress?.(Math.min(len, Math.max(0, ctx.currentTime - at)));
      raf = requestAnimationFrame(step);
    };
    const finish = () => { cancelAnimationFrame(raf); source.onended = null; resolve(); };
    me.stop = () => { me.stopped = true; try { source.stop(); } catch {} finish(); };
    source.onended = () => { onProgress?.(len); finish(); };
    raf = requestAnimationFrame(step);
  });
  if (current === me) current = null;
}

async function playFallback(me, sound, seconds, onProgress, start) {
  if (!audio.isLoaded(sound.url)) await audio.loadClip(sound.url, { randomStart: false });
  if (me.stopped) return;
  me.stop = () => { me.stopped = true; audio.stopSegment(); };
  await audio.playSegment(Math.min(seconds, audio.duration()), onProgress, start || 0);
  if (current === me) current = null;
}

export function stopSound() {
  const c = current;
  current = null;
  c?.stop();
}
export const soundLength = sound => sound.buffer ? sound.buffer.duration - sound.from : audio.duration();
