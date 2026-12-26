/* Запуск тестов из терминала. Работает в двух движках:
   npm test         — Node.js (на любом компьютере и в GitHub Actions)
   ./tests/run.sh   — JavaScriptCore, встроен в macOS, Node.js не нужен */
import { run } from "./harness.js";
import "./game.test.js";
import "./data.test.js";
import "./days.test.js";
import "./polish.test.js";
import "./records.test.js";
import "./guess.test.js";
import "./stats.test.js";
import "./unlimited.test.js";
import "./cyrillic.test.js";
import "./played.test.js";
import "./levels.test.js";
import "./survival.test.js";

const out = globalThis.print || globalThis.console.log;
const results = await run();
for (const r of results) out((r.ok ? "  ✔ " : "  ✘ ") + r.name + (r.ok ? "" : "\n      " + r.error));
const failed = results.filter(r => !r.ok).length;
out(failed ? `\nУПАЛО: ${failed} из ${results.length}` : `\nВсе ${results.length} тестов прошли`);
// Код выхода 1, если что-то упало: по нему GitHub Actions понимает, что тесты не прошли
if (failed) {
  if (globalThis.process) globalThis.process.exitCode = 1;
  else globalThis.quit?.(1);
}
