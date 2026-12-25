/* Тесты визуализатора, настроек и ссылок на Apple Music */
import { test, assert, assertEqual } from "./harness.js";
import { bandLevels, bandHz, audibleStart, toMono } from "../js/spectrum.js";
import { normalizeSettings } from "../js/storage.js";
import { isSilent, toggleSound, slideVolume } from "../js/sound-state.js";
import { appleMusicUrl } from "../js/tracks.js";

const RATE = 44_100, BARS = 22;
const tone = (hz, amp = 0.5) => Float32Array.from({ length: RATE }, (_, i) => amp * Math.sin(2 * Math.PI * hz * i / RATE));

test("Спектр: чистый тон поднимает столбик своей частоты", () => {
  for (const hz of [300, 1000, 5000]) {
    const levels = bandLevels(tone(hz), RATE, 0.5, BARS);
    const top = levels.indexOf(Math.max(...levels));
    assert(hz >= bandHz(top, BARS) * 0.95 && hz <= bandHz(top + 1, BARS) * 1.05, `${hz} Гц попал в столбик ${top}`);
  }
});

test("Спектр: тишина — ноль, громче — выше, значения от 0 до 1", () => {
  assertEqual(bandLevels(new Float32Array(RATE), RATE, 0.5, BARS), new Array(BARS).fill(0));
  const quiet = Math.max(...bandLevels(tone(1000, 0.01), RATE, 0.5, BARS));
  const loud = Math.max(...bandLevels(tone(1000, 0.1), RATE, 0.5, BARS));
  assert(quiet > 0 && quiet < loud && loud <= 1, `${quiet} < ${loud}`);
});

test("Спектр: начало и конец записи не ломают расчёт", () => {
  for (const sec of [0, 1, 5]) {
    const l = bandLevels(tone(1000), RATE, sec, BARS);
    assert(l.length === BARS && l.every(v => v >= 0 && v <= 1), "секунда " + sec);
  }
});

test("Настройки: испорченные значения заменяются на обычные", () => {
  const def = { volume: 1, muted: false, seenHelp: false };
  assertEqual(normalizeSettings(null), def);
  assertEqual(normalizeSettings({ volume: 7, muted: "да" }), def);
  assertEqual(normalizeSettings({ volume: "0.5" }), def);
  assertEqual(normalizeSettings({ volume: 0, muted: true, seenHelp: true }), { volume: 0, muted: true, seenHelp: true });
});

test("Ссылка «Listen on Apple Music» всегда ведёт на music.apple.com", () => {
  const ok = "https://music.apple.com/us/album/hello/1544494115?i=1544494392&uo=4";
  assertEqual(appleMusicUrl({ id: 1, url: ok }), ok);
  assertEqual(appleMusicUrl({ id: 1, url: "https://itunes.apple.com/us/album/hello/15?i=16" }), "https://music.apple.com/us/album/hello/15?i=16");
  assertEqual(appleMusicUrl({ id: 42, url: "" }), "https://music.apple.com/us/song/42");
  assertEqual(appleMusicUrl({ id: 42, url: "https://music.apple.com.evil.test/x" }), "https://music.apple.com/us/song/42");
});

test("Звук: кнопка выключает и включает, громкость сохраняется", () => {
  const s = normalizeSettings({ volume: 0.4 });
  const off = toggleSound(s, true);
  assert(off.muted && isSilent(off, true));
  assertEqual(toggleSound(off, true), s);
});

test("Звук: ползунок в нуле — тишина, кнопка возвращает слышимый звук", () => {
  const zero = slideVolume(normalizeSettings({ muted: true }), 0);
  assert(isSilent(zero, true));
  const on = toggleSound(zero, true);
  assert(!isSilent(on, true) && on.volume > 0);
});

test("Звук на iPhone: сохранённая громкость 0 не путает кнопку", () => {
  const s = normalizeSettings({ volume: 0 }); // осталось от нерабочего ползунка
  assert(!isSilent(s, false), "музыка играет — значок не перечёркнут");
  assert(toggleSound(s, false).muted, "первое же нажатие выключает звук");
});

test("Начало звука: тишина пропускается, громкое начало — нет", () => {
  assertEqual(audibleStart(tone(440), RATE), 0);
  const late = new Float32Array(RATE); late.set(tone(440).subarray(0, RATE / 2), RATE / 4);
  const at = audibleStart(late, RATE);
  assert(at > 0.23 && at <= 0.25, "нашли " + at);
  assertEqual(audibleStart(new Float32Array(RATE * 2), RATE), 0, "сплошная тишина — играем с начала");
  const far = new Float32Array(RATE * 3); far.set(tone(440), RATE * 2);
  assertEqual(audibleStart(far, RATE), 0, "дальше секунды не ищем");
});

test("toMono: среднее двух каналов", () => {
  const ch = [Float32Array.of(1, 0), Float32Array.of(0, 0.5)];
  assertEqual([...toMono({ numberOfChannels: 2, getChannelData: i => ch[i] })], [0.5, 0.25]);
  assertEqual([...toMono({ numberOfChannels: 1, getChannelData: i => ch[i] })], [1, 0]);
});
