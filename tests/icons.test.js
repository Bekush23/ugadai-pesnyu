/* Тесты иконок: у каждой категории есть значок, разметка SVG правильная */
import { test, assert, assertEqual } from "./harness.js";
import { ICONS, CAT_ICONS, iconMarkup } from "../js/icons.js";
import { CATS } from "../js/categories.js";

test("иконки: у каждой категории классики есть значок из набора", () => {
  for (const id of Object.keys(CATS)) assert(ICONS[CAT_ICONS[id]], "нет значка у " + id);
});

test("иконки: разметка — svg 24×24, скрыт от чтения с экрана, ▶ залит", () => {
  const m = iconMarkup("play", "big");
  assert(m.startsWith('<svg class="i i-play fill big" viewBox="0 0 24 24" aria-hidden="true"'), m);
  assert(m.endsWith("</svg>"));
  assertEqual(iconMarkup("x").includes(" fill"), false);
});

test("иконки: неизвестное имя — ошибка, а не пустое место", () => {
  let err = null;
  try { iconMarkup("nope"); } catch (e) { err = e; }
  assert(err && /nope/.test(err.message));
});
