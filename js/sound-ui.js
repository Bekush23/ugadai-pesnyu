/* Кнопка звука, ползунок громкости и окно «Как играть» */
import * as audio from "./audio.js";
import { loadSettings, saveSettings, loadRecords, loadDaily } from "./storage.js";
import { $ } from "./ui.js";

const settings = loadSettings();

function apply() {
  audio.setVolume(settings.volume);
  audio.setMuted(settings.muted);
  const silent = settings.muted || settings.volume === 0;
  $("snd-btn").textContent = silent ? "🔇" : "🔊";
  $("snd-btn").setAttribute("aria-label", silent ? "Включить звук" : "Выключить звук");
  $("snd-vol").value = settings.muted ? 0 : Math.round(settings.volume * 100);
}

export function initSound() {
  // На iPhone и iPad громкость меняется только кнопками устройства — ползунок там не нужен
  $("snd-vol").hidden = !audio.canSetVolume();
  apply();
  $("snd-btn").onclick = () => {
    const silent = settings.muted || settings.volume === 0;
    settings.muted = !silent;
    if (silent && settings.volume === 0) settings.volume = 0.5; // иначе «включённый» звук остался бы нулевым
    apply();
    saveSettings(settings);
  };
  $("snd-vol").addEventListener("input", e => {
    settings.volume = e.target.value / 100;
    settings.muted = false;
    apply();
    saveSettings(settings);
  });
}

export function initHelp() {
  const dlg = $("help");
  if (!dlg.showModal) { $("help-btn").hidden = true; return; } // очень старый браузер
  $("help-btn").onclick = () => dlg.showModal();
  $("help-ok").onclick = () => dlg.close();
  dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close(); }); // нажатие мимо окна
  dlg.addEventListener("close", () => { settings.seenHelp = true; saveSettings(settings); });
  // Тем, кто уже играл до появления этого окна, сам не показываем
  const played = Object.keys(loadRecords()).length > 0 || !!loadDaily().today;
  if (!settings.seenHelp && !played) dlg.showModal();
}
