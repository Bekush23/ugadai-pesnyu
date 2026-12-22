/* Запросы к iTunes Search API.
   iTunes не отдаёт CORS-заголовки, поэтому обычный fetch с другого сайта не работает.
   Используем JSONP: подключаем ответ как <script>, а он вызывает нашу функцию с данными. */

let cbId = 0;

function jsonp(url, timeout = 10000) {
  return new Promise((resolve, reject) => {
    const name = "__itunes_cb" + (++cbId) + "_" + Date.now();
    const s = document.createElement("script");
    let done = false;
    const finish = () => { done = true; clearTimeout(timer); window[name] = () => {}; s.remove(); };
    const timer = setTimeout(() => { if (!done) { finish(); reject(new Error("timeout")); } }, timeout);
    window[name] = data => { if (!done) { finish(); resolve(data); } };
    s.onerror = () => { if (!done) { finish(); reject(new Error("network")); } };
    // Скрипт загрузился, но колбэк не вызван — ответ заблокирован (403/429 и т.п.)
    s.onload = () => { if (!done) { finish(); reject(new Error("blocked")); } };
    s.src = url + "&callback=" + name;
    document.head.appendChild(s);
  });
}

/* endpoint: "search" (поиск) или "lookup" (по номерам треков) */
export function itunes(params, endpoint = "search") {
  const extra = endpoint === "search" ? { country: "US", media: "music" } : { country: "US" };
  const url = `https://itunes.apple.com/${endpoint}?` + new URLSearchParams({ ...params, ...extra });
  return jsonp(url);
}
