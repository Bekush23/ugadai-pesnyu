/* Запуск тестов из терминала без Node.js — встроенным в macOS движком JavaScriptCore:
   ./tests/run.sh   (или вручную: jsc -m tests/run-cli.mjs из папки проекта) */
import { run } from "./harness.js";
import "./game.test.js";
import "./data.test.js";
import "./daily.test.js";

const out = globalThis.print || globalThis.console.log;
const results = await run();
for (const r of results) out((r.ok ? "  ✔ " : "  ✘ ") + r.name + (r.ok ? "" : "\n      " + r.error));
const failed = results.filter(r => !r.ok).length;
out(failed ? `\nУПАЛО: ${failed} из ${results.length}` : `\nВсе ${results.length} тестов прошли`);
if (failed && globalThis.quit) globalThis.quit(1);
