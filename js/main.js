/* Точка входа: связывает данные, логику игры, звук и экран */
import { CATS } from "./categories.js";
import { CLIP_SEC, MIN_POOL, MIN_ARTIST_POOL } from "./config.js";
import { buildCategoryPool, buildArtistPool } from "./catalog.js";
import { loadRecords, saveRecords } from "./storage.js";
import * as audio from "./audio.js";
import * as ui from "./ui.js";
import {
  createGame, startRound, submitAnswer, replaceCurrent, nextRound,
  isArtistMode, isLastRound, averageTime, applyRecord
} from "./game.js";

const { $ } = ui;

/* Состояние игры (данные) — в game.
   Состояние «живого» раунда (таймер, звук) — в round. */
let game = null;
const round = {
  token: 0,          // растёт при каждом новом раунде: старые асинхронные операции видят, что устарели
  raf: 0,            // id requestAnimationFrame таймера
  answerable: false, // можно ли сейчас отвечать
  t0: 0              // момент начала отрывка (performance.now)
};

const modeLabel = () => isArtistMode(game) ? "Артист: " + game.label : game.label;

function goHome() {
  ui.renderHome(CATS, loadRecords(), id => startGame({ type: "cat", id }));
  ui.show("scr-home");
}

/* ---- Старт игры ---- */
async function startGame(mode) {
  ui.homeError("");
  audio.unlockAudio();
  ui.showLoading();
  let pool, label, recKey;
  try {
    if (mode.type === "cat") {
      label = CATS[mode.id].name; recKey = mode.id;
      pool = await buildCategoryPool(mode.id, ui.loadingProgress);
      if (pool.length < MIN_POOL) throw new Error("few");
    } else {
      const r = await buildArtistPool(mode.query);
      pool = r.pool; label = r.name; recKey = "artist";
      if (pool.length < MIN_ARTIST_POOL) {
        ui.show("scr-home");
        ui.homeError(pool.length
          ? `У «${r.name}» нашлось слишком мало песен (${pool.length}). Попробуйте другого артиста.`
          : `Не нашли артиста «${mode.query}». Проверьте написание (латиницей) или попробуйте другого.`);
        return;
      }
    }
  } catch (e) {
    ui.show("scr-home");
    ui.homeError(e.message === "few"
      ? "Не удалось набрать достаточно песен. Возможно, iTunes временно ограничил запросы — подождите минуту и попробуйте снова."
      : "Не получилось связаться с iTunes. Проверьте интернет или подождите минуту (у iTunes есть лимит запросов) и попробуйте снова.");
    return;
  }

  game = createGame({ mode, label, recKey, pool });
  ui.setCategoryLabel(modeLabel());
  ui.show("scr-game");
  playRound();
}

/* ---- Раунд ---- */
async function playRound() {
  const token = ++round.token;
  cancelAnimationFrame(round.raf);
  round.answerable = false; // пока не заиграло — ответить нельзя

  const { track, options } = startRound(game);
  ui.renderHud(game);
  ui.renderRound(options, !isArtistMode(game), answer);

  try {
    await audio.loadClip(track.preview);
  } catch {
    if (token === round.token) handleBroken();
    return;
  }
  if (token !== round.token) return;

  audio.preload(game.answers[game.round + 1]?.preview);

  try {
    await audio.play();
    beginClip(token);
  } catch {
    // Браузер заблокировал автозапуск — просим нажать
    ui.askTapToPlay(async () => {
      try { await audio.play(); beginClip(token); } catch { handleBroken(); }
    });
  }
}

/* Превью не загрузилось — тихо подменяем трек */
function handleBroken() {
  const r = replaceCurrent(game);
  if (r === "finished") finish();
  else playRound();
}

function beginClip(token) {
  if (token !== round.token) return;
  round.answerable = true;
  ui.setPlaying(true);
  ui.setStageMsg("Что это за песня?");
  ui.enableOptions();
  round.t0 = performance.now();
  const tick = now => {
    if (token !== round.token || !round.answerable) return;
    const left = CLIP_SEC - (now - round.t0) / 1000;
    ui.setTimer(left);
    if (left <= 0) { answer(-1); return; }
    round.raf = requestAnimationFrame(tick);
  };
  round.raf = requestAnimationFrame(tick);
}

/* choice — номер варианта или -1 (время вышло) */
function answer(choice) {
  if (!game || !round.answerable) return;
  round.answerable = false;
  cancelAnimationFrame(round.raf);
  const elapsed = Math.min(CLIP_SEC, (performance.now() - round.t0) / 1000);
  const result = submitAnswer(game, choice, elapsed);
  if (result.ok) ui.bumpStreak();
  ui.setTimer(CLIP_SEC - elapsed);
  ui.renderReveal(result, isLastRound(game));
  ui.renderHud(game); // музыка продолжает играть, пока открыта карточка
}

function goNext() {
  if (!game) return;
  if (nextRound(game)) playRound();
  else finish();
}

function stopRound() {
  round.token++;
  round.answerable = false;
  cancelAnimationFrame(round.raf);
  audio.stop();
  ui.setPlaying(false);
}

/* ---- Итоги ---- */
function finish() {
  stopRound();
  const { records, isNew, prevBest } = applyRecord(loadRecords(), game.recKey, game.score);
  saveRecords(records);
  ui.renderResult({ game, label: modeLabel(), isNew, prevBest, avg: averageTime(game) });
  if (isNew) ui.confetti();
}

/* ---- События ---- */
function goArtist() {
  const input = $("artist-input");
  const q = input.value.trim();
  if (!q) { ui.homeError("Введите имя артиста."); input.focus(); return; }
  if (/[а-яё]/i.test(q)) { ui.homeError("Введите имя латиницей — в игре только англоязычные артисты (например, Imagine Dragons)."); return; }
  input.blur();
  startGame({ type: "artist", query: q });
}

$("rv-next").onclick = goNext;
$("quit").onclick = () => { stopRound(); game = null; goHome(); };
$("res-again").onclick = () => { if (game) startGame(game.mode); };
$("res-menu").onclick = goHome;
$("artist-go").onclick = goArtist;
$("artist-input").addEventListener("keydown", e => { if (e.key === "Enter") goArtist(); });

document.addEventListener("keydown", e => {
  if (!ui.isGameScreen() || e.target.tagName === "INPUT") return;
  if (/^[1-4]$/.test(e.key)) answer(+e.key - 1);
  else if ((e.key === "Enter" || e.key === " ") && ui.isRevealShown()) { e.preventDefault(); goNext(); }
});

ui.buildEqualizer();
goHome();
