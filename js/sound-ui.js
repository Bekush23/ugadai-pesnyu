/* Кнопка звука, ползунок громкости и окно «Как играть» */
import * as audio from "./audio.js";
import { setClipLevel } from "./clip.js";
import { loadSettings, saveSettings, loadRecords, loadDaily, loadGuess } from "./storage.js";
import { isSilent, toggleSound, slideVolume } from "./sound-state.js";
import { $ } from "./ui.js";
import { withIcon } from "./icons.js";

let settings = loadSettings();
let adjustable = true; // уточняется в initSound

function apply() {
  audio.setVolume(settings.volume);
  audio.setMuted(settings.muted);
  const silent = isSilent(settings, adjustable);
  setClipLevel(silent ? 0 : adjustable ? settings.volume : 1);
  withIcon($("snd-btn"), silent ? "volume-x" : "volume-2");
  $("snd-btn").setAttribute("aria-label", silent ? "Включить звук" : "Выключить звук");
  $("snd-vol").value = settings.muted ? 0 : Math.round(settings.volume * 100);
}

function change(next) {
  settings = next;
  apply();
  saveSettings(settings);
}

export async function initSound() {
  apply();
  $("snd-btn").onclick = () => change(toggleSound(settings, adjustable));
  $("snd-vol").addEventListener("input", e => change(slideVolume(settings, e.target.value / 100)));
  // Ползунок скрыт, пока не убедимся, что он будет работать (на iPhone и iPad — не будет)
  adjustable = await audio.canSetVolume();
  $("snd-vol").hidden = !adjustable;
  apply();
}

export function initHelp() {
  const dlg = $("help");
  if (!dlg.showModal) { $("help-btn").hidden = true; return; } // очень старый браузер
  $("help-btn").onclick = () => dlg.showModal();
  $("help-ok").onclick = () => dlg.close();
  dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close(); }); // нажатие мимо окна
  dlg.addEventListener("close", () => { settings.seenHelp = true; saveSettings(settings); });
  // Тем, кто уже играл до появления этого окна, сам не показываем
  const played = Object.keys(loadRecords()).length > 0 || !!loadDaily().today || !!loadGuess();
  if (!settings.seenHelp && !played) dlg.showModal();
}
