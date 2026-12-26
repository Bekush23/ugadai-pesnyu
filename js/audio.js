/* Звук: один общий <audio>, «разблокировка» на iPhone, загрузка отрывка */
import { CLIP_SEC } from "./config.js";

const player = document.getElementById("player");
const SILENT = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";
const preloaded = new Map();
let fadeRaf = 0;
let fading = false;
let userVolume = 1; // громкость, выбранная игроком: к ней возвращаемся после затухания

/* ---- Громкость ---- */
export function setVolume(v) {
  userVolume = v;
  if (!fading) player.volume = v;
}
export const setMuted = on => { player.muted = on; };
/* Может ли сайт менять громкость. На iPhone и iPad — нет, но Safari признаётся не сразу:
   сначала показывает новое значение и лишь через мгновение возвращает 1. Поэтому ждём. */
export async function canSetVolume() {
  const probe = new Audio();
  probe.volume = 0.5;
  await new Promise(r => setTimeout(r, 100));
  return probe.volume === 0.5;
}
/* Загружено ли в плеер именно это превью */
export const isLoaded = url => player.src === url && player.readyState >= 1;
export const position = () => player.currentTime;

/* ---- Состояние воспроизведения: реально ли сейчас звучит музыка ----
   "playing" — звук пошёл (в том числе после подвисания),
   "waiting" — звук встал, ждём данные из сети; "pause"/"ended" — остановлен. */
const listeners = new Set();
export function onPlaybackChange(cb) { listeners.add(cb); return () => listeners.delete(cb); }
const emit = playing => listeners.forEach(cb => cb(playing));
player.addEventListener("playing", () => emit(true));
["waiting", "pause", "ended"].forEach(e => player.addEventListener(e, () => emit(false)));

export const isPlaying = () => !player.paused && !player.ended && player.readyState >= 3;

/* Вызывать прямо в обработчике нажатия: так iPhone разрешит звук и дальше */
export function unlockAudio() {
  try { player.src = SILENT; player.play()?.catch(() => {}); } catch {}
}

/* Заранее подгружаем следующее превью (браузер положит его в кэш) */
export function preload(url) {
  if (!url || preloaded.has(url)) return;
  const a = new Audio();
  a.preload = "auto"; a.src = url; a.load();
  preloaded.set(url, a);
}

function waitFor(el, events, ms) {
  return new Promise((resolve, reject) => {
    const ok = () => { cleanup(); resolve(); };
    const bad = () => { cleanup(); reject(new Error("audio")); };
    const t = setTimeout(() => { cleanup(); reject(new Error("timeout")); }, ms);
    function cleanup() {
      clearTimeout(t);
      events.forEach(e => el.removeEventListener(e, ok));
      el.removeEventListener("error", bad);
    }
    events.forEach(e => el.addEventListener(e, ok, { once: true }));
    el.addEventListener("error", bad, { once: true });
  });
}

/* Загружаем превью. randomStart — перемотать на случайное место в первых 15 сек
   (классика); без него — играем с самого начала (ежедневный режим).
   Бросает ошибку, если превью не загрузилось. */
export async function loadClip(url, { randomStart = true } = {}) {
  cancelFade();
  player.pause();
  player.src = url;
  player.load();
  await waitFor(player, ["loadedmetadata"], 9000);
  const dur = isFinite(player.duration) && player.duration > 0 ? player.duration : 30;
  const maxStart = Math.max(0, Math.min(15, dur - CLIP_SEC - 0.5));
  const start = randomStart ? Math.random() * maxStart : 0;
  if (start > 0.3) {
    player.currentTime = start;
    await waitFor(player, ["seeked"], 6000).catch(() => {});
  }
  return player.currentTime;
}

/* Запуск. Может быть отклонён браузером (автозапуск без нажатия) */
export const play = () => player.play();

/* Запасной путь коротких отрывков: играем seconds секунд с секунды start превью (обычно с начала).
   onProgress(sec) — сколько прозвучало (идёт по реальному звуку, поэтому подвисание
   сети не «съедает» фрагмент). Возвращает Promise, который завершится по окончании. */
let segmentRaf = 0;
let segmentDone = null;
export function playSegment(seconds, onProgress, start = 0) {
  stopSegment();
  cancelFade();
  player.currentTime = start;
  return new Promise((resolve, reject) => {
    segmentDone = resolve;
    const step = () => {
      const t = player.currentTime - start;
      onProgress?.(Math.min(t, seconds));
      if (t >= seconds || player.ended) { player.pause(); onProgress?.(seconds); finishSegment(); return; }
      segmentRaf = requestAnimationFrame(step);
    };
    player.play().then(() => { segmentRaf = requestAnimationFrame(step); }, e => { segmentDone = null; reject(e); });
  });
}
function finishSegment() {
  cancelAnimationFrame(segmentRaf);
  const done = segmentDone;
  segmentDone = null;
  done?.();
}

/* Остановить фрагмент досрочно (Promise из playSegment тоже завершится) */
export function stopSegment() {
  try { player.pause(); } catch {}
  finishSegment();
}

export const duration = () => (isFinite(player.duration) && player.duration > 0 ? player.duration : 30);

function cancelFade() {
  cancelAnimationFrame(fadeRaf);
  fading = false;
  player.volume = userVolume;
}

/* Плавно затихаем и останавливаемся. На iPhone громкость менять нельзя
   (Safari игнорирует volume) — там просто остановимся через ms. */
export function fadeOut(ms = 700) {
  cancelAnimationFrame(fadeRaf);
  if (player.paused) return;
  fading = true;
  const v0 = player.volume, t0 = performance.now();
  const step = now => {
    // Время кадра бывает чуть раньше t0: без нижней границы громкость вышла бы за 1 и браузер бросил бы ошибку
    const k = Math.min(1, Math.max(0, (now - t0) / ms));
    player.volume = v0 * (1 - k);
    if (k < 1) fadeRaf = requestAnimationFrame(step);
    else { player.pause(); cancelFade(); }
  };
  fadeRaf = requestAnimationFrame(step);
}

export function stop() {
  cancelFade();
  try { player.pause(); } catch {}
}
