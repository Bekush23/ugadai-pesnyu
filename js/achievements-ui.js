/* Экраны «Достижения» и «Моя статистика», строка о достижениях на главном и уведомления.
   Условия, прогресс и расчёты — в achievements.js */
import { evaluate, GROUPS, notices, playerStats, plural } from "./achievements.js";
import { allGenreData } from "./guess-store.js";
import { loadRecords, loadFeats, saveFeats, loadClassicCorrect } from "./storage.js";
import { icon, withIcon } from "./icons.js";
import { $ } from "./ui.js";

/* Всё сохранённое, из чего считаются достижения и статистика */
export const loadContext = () =>
  ({ all: allGenreData(), records: loadRecords(), classicBest: loadFeats().classicBest, classicCorrect: loadClassicCorrect() });

export const currentAchievements = () => evaluate(loadContext());

const el = (tag, cls, text) => {
  const x = document.createElement(tag);
  if (cls) x.className = cls;
  if (text != null) x.textContent = text;
  return x;
};
const num = n => n.toLocaleString("ru-RU");

/* Строка на главном: «Достижения: 3 / 18» */
export function renderAchievementsLink(list = currentAchievements()) {
  const done = list.filter(a => a.done).length;
  const box = $("ach-link");
  box.replaceChildren(icon("award"), el("span", "grow", "Достижения"), el("b", "", `${done} / ${list.length}`), icon("chevron-right"));
  box.setAttribute("aria-label", `Достижения: открыто ${done} из ${list.length}`);
}

function achRow(a) {
  const row = el("li", "ach" + (a.done ? " done" : ""));
  const ic = el("span", "ach-ic");
  ic.append(icon(a.icon));
  const tx = el("span", "ach-tx");
  tx.append(el("span", "ach-title", a.title), el("span", "ach-desc", a.desc));
  if (a.done) {
    tx.append(withIcon(el("span", "ach-state"), "check", "Открыто"));
  } else if (a.goal > 1) {
    const bar = el("span", "ach-bar"), fill = el("i");
    bar.setAttribute("aria-hidden", "true");
    fill.style.width = (100 * a.value / a.goal).toFixed(1) + "%";
    bar.append(fill);
    const n = el("span", "ach-num", `${num(a.value)} / ${num(a.goal)}`);
    n.setAttribute("aria-label", `Прогресс: ${a.value} из ${a.goal}`);
    const prog = el("span", "ach-prog");
    prog.append(bar, n);
    tx.append(prog);
  } else {
    tx.append(withIcon(el("span", "ach-state"), "lock", "Ещё не открыто"));
  }
  row.append(ic, tx);
  return row;
}

/* Экран «Достижения»: разделы, открытые яркие, закрытые бледные с прогрессом */
export function renderAchievements(list = currentAchievements()) {
  const done = list.filter(a => a.done).length;
  $("ach-sum").textContent = done
    ? `Открыто ${done} из ${list.length}. Прошлые игры уже засчитаны.`
    : `Пока ни одного из ${list.length}. Первое — за первую угаданную песню.`;
  const box = $("ach-groups");
  box.replaceChildren();
  for (const [id, name] of GROUPS) {
    const items = list.filter(a => a.group === id);
    const n = items.filter(a => a.done).length;
    const ul = el("ul", "ach-list");
    ul.append(...items.map(achRow));
    box.append(el("h3", "label", `${name} · ${n} / ${items.length}`), ul);
  }
}

/* ---- Уведомления внизу экрана ----
   popover — чтобы быть поверх окна итогов (<dialog> в верхнем слое). Пока окно открыто, уведомление
   живёт внутри него: остальная страница за модальным окном недоступна и для чтения с экрана */
const TOAST_MS = 3800;
const queue = [];
let busy = false;
// :modal и :popover-open знают не все браузеры — там querySelector/matches бросают ошибку
const modal = () => { try { return document.querySelector("dialog[open]:modal"); } catch { return null; } };
const isOpen = t => { try { return t.matches(":popover-open"); } catch { return false; } };

function place(t) {
  const host = modal() || document.body;
  if (t.parentElement !== host) {
    if (isOpen(t)) t.hidePopover();
    host.append(t);
  }
}
function next() {
  const t = $("toast"), item = queue.shift();
  if (!item) { busy = false; return; }
  busy = true;
  const ic = el("span", "toast-ic");
  ic.append(icon(item.icon));
  const tx = el("span", "toast-tx");
  tx.append(el("span", "toast-title", item.title), el("b", "", item.text));
  t.replaceChildren(ic, tx);
  place(t);
  t.classList.remove("show");
  if (t.showPopover && !isOpen(t)) t.showPopover();
  requestAnimationFrame(() => requestAnimationFrame(() => t.classList.add("show")));
  setTimeout(() => {
    t.classList.remove("show");
    setTimeout(() => { if (isOpen(t)) t.hidePopover(); next(); }, 250);
  }, TOAST_MS);
}

/* Проверить достижения после сохранения игры: новые — в уведомления → текущий список */
export function checkAchievements() {
  const list = currentAchievements(), feats = loadFeats();
  const { seen, toasts } = notices(list, feats.seen);
  if (seen.length !== (feats.seen || []).length || feats.seen == null) saveFeats({ ...feats, seen });
  queue.push(...toasts);
  if (!busy && queue.length) next();
  return list;
}

/* ---- «Моя статистика» ---- */
function tile(value, label, { small = false, hint = "" } = {}) {
  const d = el("div", "ps-tile" + (small ? " text" : ""));
  d.append(el("b", "", value), el("span", "", label));
  if (hint) d.append(el("span", "ps-hint", hint));
  return d;
}
export function renderPlayerStats(list = currentAchievements()) {
  const s = playerStats(loadContext());
  $("st-sub").textContent = s.guessed
    ? "Все режимы вместе: песни дня, архив, «Без лимита» и классика."
    : "Пока пусто. Угадайте первую песню дня — и здесь начнёт собираться ваша музыкальная история.";
  $("st-tiles").replaceChildren(
    tile(num(s.guessed), plural(s.guessed, "песня угадана", "песни угадано", "песен угадано")),
    tile(num(s.bestStreak), "лучшая серия дней", { hint: s.bestStreak ? "" : "Играйте песни дня каждый день" }),
    tile(s.avgTry == null ? "—" : s.avgTry.toFixed(1).replace(".", ","), "средняя попытка в песнях дня",
      { hint: s.avgTry == null ? "Появится после первой угаданной" : "из 5: чем меньше, тем раньше узнали" }),
    s.favorite
      ? tile(s.favorite.name, "любимый жанр", { small: true, hint: `угадано песен: ${num(s.favorite.won)}` })
      : tile("—", "любимый жанр", { hint: "Жанр, где угадано больше всего" })
  );
  const row = (name, main, sub) => {
    const li = el("li", "ps-row");
    const tx = el("span", "ps-name", name);
    if (sub) tx.append(el("span", "ps-sub", sub));
    li.append(tx, el("b", main ? "" : "none", main || "нет рекорда"));
    return li;
  };
  $("st-classic").replaceChildren(
    ...s.classic.map(l => row(l.name, l.score ? `${num(l.score)} ${plural(l.score, "очко", "очка", "очков")}` : "",
      l.best ? `лучшая партия: ${l.best} из 10` : "")),
    row("Выживание", s.survival ? `${num(s.survival)} ${plural(s.survival, "раунд", "раунда", "раундов")}` : "", "")
  );
  const done = list.filter(a => a.done).length;
  $("st-ach").replaceChildren(icon("award"), el("span", "grow", "Достижения"), el("span", "muted", `${done} / ${list.length}`), icon("chevron-right"));
}
