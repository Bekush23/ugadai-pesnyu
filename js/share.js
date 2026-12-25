/* Копирование текста для «Поделиться». Возвращает сообщение для игрока */
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return "Скопировано! Вставьте в чат 🙂";
  } catch {
    // Запасной способ для старых браузеров и страниц без https
    const ta = document.createElement("textarea");
    ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
    // Пока открыто окно, всё вне его недоступно, даже для копирования
    (document.querySelector("dialog[open]") || document.body).appendChild(ta); ta.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch {}
    ta.remove();
    return ok ? "Скопировано! Вставьте в чат 🙂" : "Не удалось скопировать. Текст: " + text;
  }
}

export const siteUrl = () => location.origin + location.pathname;
