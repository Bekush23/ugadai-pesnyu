/* Кнопка «Установить на главный экран».
   Chrome и Edge сами сообщают, что игру можно установить, и показывают своё окно.
   На iPhone и iPad такого окна нет — показываем подсказку, где нажать. */
import { $ } from "./ui.js";

const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
// iPadOS притворяется компьютером Mac, но у Mac нет сенсорного экрана
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);

export function initInstall() {
  const btn = $("install-btn"), dlg = $("ios-install");
  if (standalone()) return;
  let prompt = null;
  addEventListener("beforeinstallprompt", e => { e.preventDefault(); prompt = e; btn.hidden = false; });
  addEventListener("appinstalled", () => { btn.hidden = true; });
  if (isIos() && dlg.showModal) btn.hidden = false;
  btn.onclick = async () => {
    if (!prompt) { dlg.showModal(); return; }
    const p = prompt;
    prompt = null;          // одно окно можно показать только один раз
    btn.hidden = true;
    await p.prompt();
  };
  $("ios-install-ok").onclick = () => dlg.close();
  dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close(); });
}
