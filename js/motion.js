/* Просит ли игрок в настройках системы поменьше движения. Проверяем каждый раз: настройку могут сменить */
const query = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
export const reducedMotion = () => !!query?.matches;
export const scrollBehavior = () => reducedMotion() ? "auto" : "smooth";
