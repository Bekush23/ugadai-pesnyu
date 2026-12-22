/* Мини-фреймворк для тестов без установки пакетов.
   test("название", () => { ... }) — тест; assert / assertEqual — проверки. */
const tests = [];

export function test(name, fn) { tests.push({ name, fn }); }

export function assert(cond, msg = "условие не выполнено") {
  if (!cond) throw new Error(msg);
}

export function assertEqual(actual, expected, msg = "") {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${msg ? msg + ": " : ""}ожидали ${e}, получили ${a}`);
}

/* Запуск всех тестов → [{ name, ok, error }] */
export async function run() {
  const results = [];
  for (const t of tests) {
    try { await t.fn(); results.push({ name: t.name, ok: true }); }
    catch (e) { results.push({ name: t.name, ok: false, error: e.message }); }
  }
  return results;
}
