/* Поле «Название или исполнитель…» с подсказками: выбрать песню можно только из списка.
   Один компонент на два экрана: «Песни дня» (guess-ui.js) и эксперт в классике (main.js).
   els: { input, list, ac, picked, pickedSong, clear } — элементы разметки (см. index.html);
   songs() — песни для подсказок; onChange(song | null) — выбрали или очистили;
   say(text) — подсказка под полем; prefix — начало id у строк списка (их два на странице). */
import { findSongs, enterChoice } from "./search.js";

function span(cls, text) { const s = document.createElement("span"); s.className = cls; s.textContent = text; return s; }
/* «Название — Исполнитель», исполнитель жирным */
export function songText(song, cls = "") {
  const s = span(cls, song.title + (song.artist ? " — " : ""));
  const b = document.createElement("b");
  b.textContent = song.artist;
  s.appendChild(b);
  return s;
}

export function createSongInput(els, { songs, onChange = () => {}, say = () => {}, prefix = "ac" }) {
  const { input, list } = els;
  let options = [], active = -1, picked = null;

  function renderList(items) {
    options = items;
    active = -1;
    list.replaceChildren(...items.map((song, k) => {
      const li = document.createElement("li");
      li.id = `${prefix}-${k}`;
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", "false");
      li.appendChild(songText(song));
      // mousedown не отдаёт фокус; выбор — по click, чтобы список можно было листать пальцем
      li.addEventListener("mousedown", e => e.preventDefault());
      li.addEventListener("click", () => pick(song));
      return li;
    }));
    list.classList.toggle("show", items.length > 0);
    input.setAttribute("aria-expanded", String(items.length > 0));
    input.removeAttribute("aria-activedescendant");
  }
  const closeList = () => renderList([]);

  /* Показать поле или выбранную песню */
  function render() {
    els.ac.hidden = !!picked;
    els.picked.hidden = !picked;
    if (picked) els.pickedSong.replaceChildren(songText(picked));
  }
  function pick(song) {
    picked = song;
    closeList();
    say("");
    input.value = "";
    render();
    onChange(song);
  }
  function unpick() {
    picked = null;
    render();
    onChange(null);
    input.focus();
  }
  function moveActive(delta) {
    if (!options.length) return;
    active = (active + delta + options.length) % options.length;
    [...list.children].forEach((li, k) => li.setAttribute("aria-selected", String(k === active)));
    const li = list.children[active];
    li.scrollIntoView({ block: "nearest" });
    input.setAttribute("aria-activedescendant", li.id);
  }
  function onType() {
    const q = input.value;
    renderList(findSongs(songs(), q));
    say(q.trim() && !options.length
      ? "Такой песни в списке нет — проверьте написание" + (/[а-яё]/i.test(q) ? ". Зарубежные песни пишите латиницей" : "") : "");
  }

  els.clear.onclick = unpick;
  input.addEventListener("input", onType);
  // Закрываем с задержкой, но не если игрок уже вернулся в поле
  input.addEventListener("blur", () => setTimeout(() => { if (document.activeElement !== input) closeList(); }, 100));
  input.addEventListener("keydown", e => {
    if (e.key === "ArrowDown") { e.preventDefault(); moveActive(1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); moveActive(-1); }
    else if (e.key === "Escape") closeList();
    else if (e.key === "Enter") {
      // Enter в поле только выбирает песню и никогда не тратит попытку
      e.preventDefault();
      const k = enterChoice(options.length, active);
      if (k >= 0) pick(options[k]);
    }
  });

  return {
    get picked() { return picked; },
    hasText: () => !!input.value.trim(),
    /* Сбросить поле и выбор (новая песня или новый раунд) */
    reset() { picked = null; input.value = ""; closeList(); render(); },
    render,
    focus: () => input.focus()
  };
}
