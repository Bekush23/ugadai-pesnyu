/* Экран «Песня дня»: отрисовка и обработка нажатий.
   Правила (попытки, проверка ответа, статистика) — в daily.js, здесь только экран. */
import * as audio from "./audio.js";
import { loadDailyTrack, songSuggestions, findSuggestions } from "./catalog.js";
import {
  STAGES, MAX_TRIES, utcDay, dayDate, dayNumber, rollover, archiveDays, archiveStats, msUntilNextDay, formatCountdown,
  newDailyState, applyGuess, isKnownSong, enterChoice, currentStage, alreadyTried, shareText,
  updateStats, visibleStreak, winRate
} from "./daily.js";
import { loadDaily, saveDaily } from "./storage.js";
import { copyText, siteUrl } from "./share.js";
import { appleMusicUrl } from "./tracks.js";
import { scrollBehavior } from "./motion.js";
import { $, show, showLoading, loadingNote, homeError } from "./ui.js";

const TOTAL = STAGES[STAGES.length - 1]; // 16 с — вся шкала
const ICON = { wrong: "✘", skip: "⏭", correct: "✔" };
const secWord = n => n === 1 ? "секунду" : (n >= 2 && n <= 4 ? "секунды" : "секунд");
const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/* Открытый день: { day, num, track, state, stats, archive }. В архиве stats нет: они считаются из days */
let D = null;
let playing = false;
let countdownTimer = 0;
let onBack = null;

/* ---- Хранение ---- */
const stored = () => rollover(loadDaily(), utcDay());

function persist() {
  if (D.archive) {
    const data = stored();
    data.days[D.day] = { ...D.state, live: false };
    saveDaily(data);
  } else {
    saveDaily({ ...rollover(loadDaily(), D.day), stats: D.stats, today: D.state });
  }
}

/* ---- Карточка на главном экране ---- */
export function renderDailyCard() {
  const s = stored().today;
  $("dc-num").textContent = `Песня дня #${dayNumber()}`;
  $("dc-status").textContent = s.done
    ? (s.won ? `✔ Угадано за ${s.guesses.length}/${MAX_TRIES}` : "✘ Не угадано — завтра новая")
    : (s.guesses.length ? `Попытка ${s.guesses.length + 1}/${MAX_TRIES}` : "Новая песня!");
}

/* ---- Открыть экран ---- */
/* Песня сегодняшнего дня */
export function openDaily(back) {
  const day = utcDay();
  const { stats, today } = stored();
  return openDay({ day, state: today, stats, archive: false }, back);
}

/* Прошедший день из архива: сыграть, доиграть или посмотреть результат */
function openArchiveDay(day, back) {
  return openDay({ day, state: stored().days[day] || newDailyState(day), archive: true }, back);
}

async function openDay(next, back) {
  onBack = back;
  audio.unlockAudio(); // в обработчике нажатия: iPhone разрешит звук и дальше
  homeError("");
  showLoading();
  $("loading-text").textContent = next.archive ? "Загружаем песню…" : "Загружаем песню дня…";
  let track;
  try {
    track = await loadDailyTrack(dayDate(next.day), {
      onRetry: (sec, n) => loadingNote(`iTunes не ответил — пробуем ещё раз через ${sec}\u00a0с (попытка ${n} из 3)…`)
    });
    await audio.loadClip(track.preview, { randomStart: false });
  } catch {
    show("scr-home");
    homeError("Не получилось загрузить песню дня. Проверьте интернет и попробуйте ещё раз через минуту.");
    return;
  }
  D = { ...next, num: dayNumber(dayDate(next.day)), track };
  $("d-msg").textContent = "";
  $("d-input").value = "";
  buildBar();
  render();
  show("scr-daily");
  if (!D.archive) startCountdown();
}

/* ---- Список архива ---- */
export function openArchive(back) {
  const today = utcDay();
  const { days } = stored();
  const s = archiveStats(days);
  $("arch-sum").textContent = `Угадано: ${s.won} из ${s.played}`;
  $("arch-back").onclick = back;
  const list = $("arch-list");
  list.innerHTML = "";
  const thisYear = new Date().getUTCFullYear();
  for (const { day, num, state } of archiveDays(days, today)) {
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.className = "arch-day" + (state?.done ? (state.won ? " won" : " lost") : "");
    b.innerHTML = '<span class="no"></span><span class="dt"></span><span class="st"></span>';
    const date = dayDate(day);
    b.children[0].textContent = "#" + num;
    b.children[1].textContent = date.toLocaleDateString("ru-RU", {
      day: "numeric", month: "long", timeZone: "UTC", ...(date.getUTCFullYear() === thisYear ? {} : { year: "numeric" })
    });
    b.children[2].textContent = !state ? "Играть"
      : !state.done ? `Продолжить: ${state.guesses.length + 1}/${MAX_TRIES}`
      : state.won ? `✔ ${state.guesses.length}/${MAX_TRIES}` : "✘ Не угадано";
    b.onclick = () => openArchiveDay(day, () => openArchive(back));
    li.appendChild(b);
    list.appendChild(li);
  }
  if (!list.children.length) {
    const li = document.createElement("li");
    li.className = "arch-empty";
    li.textContent = "Пока пусто: сегодня первый день игры.";
    list.appendChild(li);
  }
  show("scr-archive");
}

function leave() {
  stopPlaying();
  clearInterval(countdownTimer);
  closeList();
  D = null;
  onBack?.();
}

/* ---- Отрисовка ---- */
function buildBar() {
  const bar = $("d-bar");
  bar.querySelectorAll(".tick").forEach(t => t.remove());
  STAGES.slice(0, -1).forEach(s => {
    const t = document.createElement("i");
    t.className = "tick";
    t.style.left = (100 * s / TOTAL) + "%";
    bar.appendChild(t);
  });
}

function render() {
  const { state, num } = D;
  const i = state.guesses.length;
  $("d-num").textContent = (D.archive ? "Архив #" : "Песня дня #") + num;
  $("d-back").textContent = D.archive ? "← Архив" : "← Меню";
  $("d-back").setAttribute("aria-label", D.archive ? "Назад в архив" : "В меню");
  $("d-left").textContent = state.done ? (state.won ? "Угадано!" : "Не угадано") : `Попытка ${i + 1}/${MAX_TRIES}`;

  // Попытки
  const list = $("d-tries");
  list.innerHTML = "";
  for (let k = 0; k < (state.done ? i : MAX_TRIES); k++) { // после конца дня пустые строки не нужны
    const li = document.createElement("li");
    const g = state.guesses[k];
    const ic = document.createElement("span"); ic.className = "ic";
    const tx = document.createElement("span"); tx.className = "tx";
    if (g) {
      li.className = g.type;
      ic.textContent = ICON[g.type];
      tx.textContent = g.type === "skip" ? "Пропуск" : g.text;
    } else if (k === i && !state.done) {
      li.className = "now";
      tx.textContent = `${STAGES[k]}\u00a0${secWord(STAGES[k])} — ваш ответ?`;
    } else {
      li.className = "empty";
    }
    li.append(ic, tx);
    list.appendChild(li);
  }

  // Шкала и кнопка
  const open = state.done ? TOTAL : currentStage(state);
  $("d-open").style.width = (100 * open / TOTAL) + "%";
  setPos(0);
  $("d-hint").textContent = state.done ? "Слушать песню целиком" : `Слушать ${open}\u00a0${secWord(open)}`;
  $("d-play").textContent = playing ? "■" : "▶";

  // Ввод
  $("d-form").hidden = state.done;
  if (!state.done) {
    const add = i < MAX_TRIES - 1 ? STAGES[i + 1] - STAGES[i] : 0;
    $("d-skip").textContent = add ? `Пропустить (+${add}\u00a0с)` : "Сдаться";
  }

  // Конец дня
  $("d-end").classList.toggle("show", state.done);
  if (state.done) renderEnd();
}

function renderEnd() {
  const { state, track, day, archive } = D;
  const stats = archive ? archiveStats(stored().days) : D.stats;
  $("d-next").hidden = archive;
  $("d-archive").textContent = archive ? "Назад в архив" : "Прошлые песни дня";
  $("d-stats-title").textContent = archive ? "Статистика архива" : "Статистика";
  $("d-img").src = track.art;
  $("d-img").alt = "Обложка: " + track.title;
  const v = $("d-verdict");
  v.textContent = state.won ? `Угадано с ${state.guesses.length}-й попытки!` : "В этот раз не вышло";
  v.className = "verdict " + (state.won ? "good" : "bad");
  $("d-song").textContent = track.title;
  $("d-art").textContent = track.artist;
  $("d-link").href = appleMusicUrl(track);
  $("d-copied").textContent = "";

  const box = $("d-stats");
  box.innerHTML = "";
  const tiles = [[stats.played, "сыграно"], [winRate(stats) + "%", "побед"]];
  if (!archive) tiles.push([visibleStreak(stats, day), "серия"], [stats.maxStreak, "лучшая"]);
  tiles.forEach(([n, label]) => {
      const d = document.createElement("div");
      d.className = "stat";
      d.innerHTML = "<b></b><span></span>";
      d.querySelector("b").textContent = n;
      d.querySelector("span").textContent = label;
      box.appendChild(d);
    });

  const dist = $("d-dist");
  dist.innerHTML = "";
  const max = Math.max(1, ...stats.dist);
  stats.dist.forEach((n, k) => {
    const r = document.createElement("div");
    r.className = "r";
    r.innerHTML = '<span></span><span class="b"></span>';
    r.firstChild.textContent = k + 1;
    const b = r.lastChild;
    b.textContent = n;
    b.style.width = Math.max(8, 100 * n / max) + "%";
    if (state.won && state.guesses.length === k + 1) b.classList.add("today");
    dist.appendChild(r);
  });
}

function setPos(sec) {
  $("d-pos").style.width = (100 * Math.min(sec, TOTAL) / TOTAL) + "%";
  $("d-time").textContent = mmss(sec);
}

/* ---- Звук ---- */
async function togglePlay() {
  if (playing) { stopPlaying(); return; }
  const seconds = D.state.done ? audio.duration() : currentStage(D.state);
  playing = true;
  $("d-play").textContent = "■";
  $("d-msg").textContent = "";
  try {
    await audio.playSegment(seconds, setPos);
  } catch {
    $("d-msg").textContent = "Браузер не дал включить звук — нажмите ▶ ещё раз";
  }
  playing = false;
  $("d-play").textContent = "▶";
}

function stopPlaying() {
  if (playing) audio.stopSegment();
  playing = false;
  $("d-play").textContent = "▶";
}

/* ---- Ответ ---- */
function guess(text) {
  if (!D || D.state.done) return;
  if (text != null) {
    text = text.trim();
    if (!text) { $("d-msg").textContent = "Введите ответ или выберите песню из подсказок"; return; }
    if (alreadyTried(D.state, text)) { $("d-msg").textContent = "Этот ответ уже был — попробуйте другой"; return; }
    if (!isKnownSong(text, songSuggestions().items, D.track)) { $("d-msg").textContent = "Выберите песню из списка подсказок"; return; }
  }
  stopPlaying();
  D.state = applyGuess(D.state, text, D.track, songSuggestions().known);
  const last = D.state.guesses[D.state.guesses.length - 1];
  if (D.state.done) {
    if (!D.archive) D.stats = updateStats(D.stats, D.state);
    $("d-msg").textContent = D.state.won ? "Верно! 🎉" : "Попытки закончились";
  } else {
    const n = currentStage(D.state);
    $("d-msg").textContent = (last.type === "skip" ? "Пропуск. " : "Мимо! ") + `Теперь открыто ${n}\u00a0${secWord(n)}`;
  }
  persist();
  $("d-input").value = "";
  closeList();
  render();
  if (D.state.done) $("d-end").scrollIntoView({ behavior: scrollBehavior(), block: "start" });
}

/* ---- Поделиться ---- */
async function share() {
  $("d-copied").textContent = await copyText(shareText(D.state, D.num, siteUrl(), D.archive));
}

/* ---- Таймер до следующей песни ---- */
function startCountdown() {
  clearInterval(countdownTimer);
  const tick = () => {
    const ms = msUntilNextDay();
    $("d-countdown").textContent = formatCountdown(ms);
    if (D && utcDay() !== D.day) { clearInterval(countdownTimer); stopPlaying(); openDaily(onBack); } // наступил новый день
  };
  tick();
  countdownTimer = setInterval(tick, 1000);
}

/* ---- Автодополнение ---- */
let active = -1;
function renderList(items) {
  const ul = $("d-list");
  ul.innerHTML = "";
  active = -1;
  items.forEach((label, k) => {
    const li = document.createElement("li");
    li.id = "ac-" + k;
    li.setAttribute("role", "option");
    li.setAttribute("aria-selected", "false");
    li.textContent = label;
    // pointerdown + preventDefault: поле не теряет фокус, выбор срабатывает раньше blur
    li.addEventListener("pointerdown", e => { e.preventDefault(); pick(label); });
    ul.appendChild(li);
  });
  ul.classList.toggle("show", items.length > 0);
  $("d-input").setAttribute("aria-expanded", String(items.length > 0));
}
function closeList() { renderList([]); $("d-input").removeAttribute("aria-activedescendant"); }
function pick(label) { $("d-msg").textContent = ""; $("d-input").value = label; closeList(); $("d-input").focus(); }
function moveActive(delta) {
  const items = [...$("d-list").children];
  if (!items.length) return;
  active = (active + delta + items.length) % items.length;
  items.forEach((li, k) => li.setAttribute("aria-selected", String(k === active)));
  items[active].scrollIntoView({ block: "nearest" });
  $("d-input").setAttribute("aria-activedescendant", items[active].id);
}

/* ---- События (один раз при загрузке модуля) ---- */
$("d-back").onclick = leave;
$("d-archive").onclick = () => {
  // Из архива — назад в архив, с сегодняшней песни — в архив, а оттуда в меню
  const home = onBack;
  if (D.archive) { leave(); return; }
  leave();
  openArchive(home);
};
$("d-play").onclick = togglePlay;
$("d-skip").onclick = () => guess(null);
$("d-share").onclick = share;
$("d-form").addEventListener("submit", e => { e.preventDefault(); guess($("d-input").value); });
$("d-input").addEventListener("input", e => renderList(findSuggestions(e.target.value)));
// Закрываем с задержкой, но не если игрок уже вернулся в поле
$("d-input").addEventListener("blur", () => setTimeout(() => { if (document.activeElement !== $("d-input")) closeList(); }, 100));
$("d-input").addEventListener("keydown", e => {
  const open = $("d-list").classList.contains("show");
  if (e.key === "ArrowDown") { e.preventDefault(); moveActive(1); }
  else if (e.key === "ArrowUp") { e.preventDefault(); moveActive(-1); }
  else if (e.key === "Escape") closeList();
  else if (e.key === "Enter" && open) {
    // Enter при открытом списке только выбирает песню, отправляет ответ следующий Enter
    const items = $("d-list").children, k = enterChoice(items.length, active);
    if (k >= 0) { e.preventDefault(); pick(items[k].textContent); }
  }
});
