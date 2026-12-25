/* Запросы к iTunes Search API.
   iTunes не отдаёт CORS-заголовки, поэтому обычный fetch с другого сайта не работает.
   Используем JSONP: подключаем ответ как <script>, а он вызывает нашу функцию с данными.

   У iTunes лимит ~20 запросов в минуту с одного адреса. Превысишь — он на время
   отвечает 403. Поэтому все запросы идут через очередь (не больше MAX_PER_MINUTE
   за минуту), при ошибке повторяются с паузой, а после неудачи всех попыток
   поиск «остывает» и сразу отвечает ошибкой, чтобы не продлевать блокировку. */

import { DEFAULT_STORE } from "./stores.js";

export const MAX_PER_MINUTE = 15;           // с запасом от лимита ~20
const WINDOW_MS = 60_000;
const RETRY_DELAYS_MS = [3_000, 8_000];     // паузы перед 2-й и 3-й попыткой
const COOLDOWN_MS = 60_000;                 // «остывание» после неудачи всех попыток

/* Ошибка iTunes с понятным кодом:
   "unavailable" — нет ответа или iTunes нас ограничил (через JSONP их не различить),
   "timeout" — слишком долго, "cooldown" — недавно были ошибки, ждём. */
export class ItunesError extends Error {
  constructor(code, retryInSec = 0) {
    super(code);
    this.code = code;
    this.retryInSec = retryInSec;
  }
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---- JSONP ---- */
let cbId = 0;
function jsonp(url, timeout = 10_000) {
  return new Promise((resolve, reject) => {
    const name = "__itunes_cb" + (++cbId) + "_" + Date.now();
    const s = document.createElement("script");
    let done = false;
    const finish = () => { done = true; clearTimeout(timer); window[name] = () => {}; s.remove(); };
    const fail = code => { if (!done) { finish(); reject(new ItunesError(code)); } };
    const timer = setTimeout(() => fail("timeout"), timeout);
    window[name] = data => { if (!done) { finish(); resolve(data); } };
    s.onerror = () => fail("unavailable");
    // Скрипт загрузился, но колбэк не вызван — ответ заблокирован (403/429 и т.п.)
    s.onload = () => fail("unavailable");
    s.src = url + "&callback=" + name;
    document.head.appendChild(s);
  });
}

/* ---- Очередь: не больше MAX_PER_MINUTE запросов за скользящую минуту ---- */
const sent = [];                 // время отправки последних запросов
let queue = Promise.resolve();

function waitForSlot() {
  const slot = queue.then(async () => {
    for (;;) {
      const now = Date.now();
      while (sent.length && now - sent[0] >= WINDOW_MS) sent.shift();
      if (sent.length < MAX_PER_MINUTE) { sent.push(now); return; }
      await sleep(WINDOW_MS - (now - sent[0]) + 50);
    }
  });
  queue = slot.catch(() => {});
  return slot;
}

// «Остывание» отдельно для поиска и lookup: iTunes ограничивает их независимо
const cooldownUntil = { search: 0, lookup: 0 };

/* endpoint: "search" (поиск) или "lookup" (по номерам треков). country — магазин, см. stores.js.
   onRetry(seconds, attempt) — сообщаем интерфейсу, что ждём перед повтором. */
export async function itunes(params, endpoint = "search", { onRetry, country = DEFAULT_STORE } = {}) {
  const left = (cooldownUntil[endpoint] || 0) - Date.now();
  if (left > 0) throw new ItunesError("cooldown", Math.ceil(left / 1000));

  const extra = endpoint === "search" ? { country, media: "music" } : { country };
  const url = `https://itunes.apple.com/${endpoint}?` + new URLSearchParams({ ...params, ...extra });

  for (let attempt = 0; ; attempt++) {
    await waitForSlot();
    try {
      return await jsonp(url);
    } catch (e) {
      if (attempt >= RETRY_DELAYS_MS.length) {
        cooldownUntil[endpoint] = Date.now() + COOLDOWN_MS;
        throw e;
      }
      const wait = RETRY_DELAYS_MS[attempt];
      onRetry?.(Math.ceil(wait / 1000), attempt + 2);
      await sleep(wait);
    }
  }
}
