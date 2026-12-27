/* Экран «Достижения» и строка о них на главном. Условия и прогресс — в achievements.js */
import { evaluate, GROUPS } from "./achievements.js";
import { allGenreData } from "./guess-store.js";
import { loadRecords, loadFeats, loadClassicCorrect } from "./storage.js";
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
