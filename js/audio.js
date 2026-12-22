/* Звук: один общий <audio>, «разблокировка» на iPhone, загрузка отрывка */
import { CLIP_SEC } from "./config.js";

const player = document.getElementById("player");
const SILENT = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";
const preloaded = new Map();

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

/* Загружаем превью и перематываем на случайное место в первых 15 сек.
   Бросает ошибку, если превью не загрузилось. */
export async function loadClip(url) {
  player.pause();
  player.src = url;
  player.load();
  await waitFor(player, ["loadedmetadata"], 9000);
  const dur = isFinite(player.duration) && player.duration > 0 ? player.duration : 30;
  const maxStart = Math.max(0, Math.min(15, dur - CLIP_SEC - 0.5));
  const start = Math.random() * maxStart;
  if (start > 0.3) {
    player.currentTime = start;
    await waitFor(player, ["seeked"], 6000).catch(() => {});
  }
  return player.currentTime;
}

/* Запуск. Может быть отклонён браузером (автозапуск без нажатия) */
export const play = () => player.play();

export function stop() {
  try { player.pause(); } catch {}
}
