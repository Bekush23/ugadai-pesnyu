/* Точка входа: связывает данные, логику игры, звук и экран */
import { CATS } from "./categories.js";
import { CLIP_SEC, MIN_POOL, MIN_ARTIST_POOL } from "./config.js";
import { buildCategoryPool, buildArtistPool } from "./catalog.js";
import { ItunesError } from "./itunes.js";
import { loadRecords, saveRecords, loadPlayed, savePlayed } from "./storage.js";
import { beginGame, rememberRound } from "./played.js";
import * as audio from "./audio.js";
import * as ui from "./ui.js";
import { loadVisual, startVisual, stopVisual } from "./visualizer.js";
import { initSound, initHelp } from "./sound-ui.js";
import { copyText, siteUrl } from "./share.js";
import { initInstall } from "./install.js";
import { openGuess, openMix, renderGuessCard } from "./guess-ui.js";
import {
  createGame, startRound, submitAnswer, replaceCurrent, nextRound,
  isArtistMode, isLastRound, averageTime, applyRecord, recordKey, shareClassicText
} from "./game.js";

const { $ } = ui;

/* Состояние игры (данные) — в game.
   Состояние «живого» раунда (таймер, звук) — в round. */
let game = null;
const round = {
  token: 0,          // растёт при каждом новом раунде: старые асинхронные операции видят, что устарели
  raf: 0,            // id requestAnimationFrame таймера
  answerable: false, // можно ли сейчас отвечать
  // Часы раунда идут, только пока музыка реально звучит:
  acc: 0,            // сколько секунд уже прозвучало до последней паузы
  since: null        // когда звук последний раз пошёл (performance.now) или null, если стоит
};

/* Сколько секунд отрывка прозвучало */
const elapsed = (now = performance.now()) => round.acc + (round.since == null ? 0 : (now - round.since) / 1000);

/* Звук пошёл или встал (подвисание сети) — запускаем или ставим на паузу часы */
audio.onPlaybackChange(playing => {
  if (!round.answerable) return;
  const now = performance.now();
  if (playing && round.since == null) {
    round.since = now;
    ui.setStageMsg("Что это за песня?");
  } else if (!playing && round.since != null) {
    round.acc += (now - round.since) / 1000;
    round.since = null;
    ui.setStageMsg("Подгружаем звук… таймер на паузе");
  }
});

/* Понятное сообщение игроку вместо поломки */
function itunesMessage(e, forSearch) {
  if (!(e instanceof ItunesError)) return "Что-то пошло не так. Попробуйте ещё раз.";
  const tip = forSearch ? " А пока можно сыграть в любую категорию — они работают без поиска." : "";
  if (e.code === "cooldown") return `iTunes недавно не отвечал. Попробуйте через ${e.retryInSec}\u00a0с.` + tip;
  return (forSearch
    ? "Поиск iTunes не ответил даже с трёх попыток. Обычно это значит, что iTunes временно ограничил запросы — подождите пару минут."
    : "Не получилось загрузить песни из iTunes. Проверьте интернет и попробуйте ещё раз.") + tip;
}
const showRetry = (sec, attempt) => ui.loadingNote(`iTunes не ответил — пробуем ещё раз через ${sec}\u00a0с (попытка ${attempt} из 3)…`);

const modeLabel = () => isArtistMode(game) ? "Артист: " + game.label : game.label;

function goHome() {
  renderGuessCard();
  ui.renderHome(CATS, loadRecords(), id => startGame({ type: "cat", id }));
  ui.show("scr-home");
}

/* ---- Старт игры ---- */
async function startGame(mode) {
  ui.homeError("");
  audio.unlockAudio();
  ui.showLoading();
  let pool, label;
  try {
    if (mode.type === "cat") {
      label = CATS[mode.id].name;
      pool = await buildCategoryPool(mode.id, { onProgress: ui.loadingProgress, onRetry: showRetry });
      if (pool.length < MIN_POOL) throw new Error("few");
    } else {
      const r = await buildArtistPool(mode.query, { onRetry: showRetry });
      pool = r.pool; label = r.name;
      if (pool.length < MIN_ARTIST_POOL) {
        ui.show("scr-home");
        ui.homeError(pool.length
          ? `У «${r.name}» нашлось слишком мало песен (${pool.length}). Попробуйте другого артиста.`
          : `Не нашли артиста «${mode.query}». Проверьте написание или попробуйте другого.`);
        return;
      }
    }
  } catch (e) {
    ui.show("scr-home");
    ui.homeError(e.message === "few"
      ? "Сейчас в этой категории слишком мало доступных песен. Попробуйте другую."
      : itunesMessage(e, mode.type === "artist"));
    return;
  }

  // Память о сыгранном — только для категорий: у артиста песен мало, повторы там неизбежны
  let memory = null;
  if (mode.type === "cat") { memory = beginGame(loadPlayed(mode.id)); savePlayed(mode.id, memory); }
  game = createGame({ mode, label, recKey: recordKey(mode, label), pool, memory });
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

  loadVisual(track.preview); // не ждём: пока спектр не готов, работает CSS-анимация
  audio.preload(game.answers[game.round + 1]?.preview);

  try {
    await audio.play();
    beginClip(token);
  } catch {
    // Браузер заблокировал автозапуск — просим нажать
    if (token !== round.token) return;
    ui.askTapToPlay(async () => {
      try { await audio.play(); beginClip(token); } catch { if (token === round.token) handleBroken(); }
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
  round.acc = 0;
  // Если звук уже идёт — часы стартуют сейчас, иначе их запустит событие "playing"
  round.since = audio.isPlaying() ? performance.now() : null;
  ui.setPlaying(true);
  startVisual([...$("eq").children], audio.position);
  ui.setStageMsg(round.since == null ? "Подгружаем звук…" : "Что это за песня?");
  ui.enableOptions();
  const tick = now => {
    if (token !== round.token || !round.answerable) return;
    const left = CLIP_SEC - elapsed(now);
    ui.setTimer(left);
    if (left <= 0) { answer(-1); return; }
    round.raf = requestAnimationFrame(tick);
  };
  round.raf = requestAnimationFrame(tick);
}

/* choice — номер варианта или -1 (время вышло) */
function answer(choice) {
  if (!game || !round.answerable) return;
  const sec = Math.min(CLIP_SEC, elapsed());
  round.answerable = false;
  cancelAnimationFrame(round.raf);
  audio.fadeOut(); // музыка плавно затихает
  ui.setPlaying(false);
  stopVisual();
  const result = submitAnswer(game, choice, sec);
  // Запоминаем каждый раунд сразу: партию могут бросить на середине
  if (game.mode.type === "cat") savePlayed(game.mode.id, rememberRound(loadPlayed(game.mode.id), result.track));
  if (result.ok) ui.bumpStreak();
  ui.setTimer(CLIP_SEC - sec);
  ui.renderReveal(result, isLastRound(game));
  ui.renderHud(game);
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
  stopVisual();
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
  input.blur();
  startGame({ type: "artist", query: q });
}

$("daily-card").onclick = () => openGuess(goHome);
$("fc-play").onclick = () => openMix(goHome);
$("rv-next").onclick = goNext;
$("quit").onclick = () => { stopRound(); game = null; goHome(); };
$("res-again").onclick = () => { if (game) startGame(game.mode); };
$("res-share").onclick = async () => {
  if (game) $("res-copied").textContent = await copyText(shareClassicText(game, modeLabel(), siteUrl()));
};
$("res-menu").onclick = goHome;
$("artist-go").onclick = goArtist;
$("artist-input").addEventListener("keydown", e => { if (e.key === "Enter") goArtist(); });

document.addEventListener("keydown", e => {
  if (!ui.isGameScreen() || $("help").open || e.target.type === "text") return;
  if (/^[1-4]$/.test(e.key)) answer(+e.key - 1);
  // Если фокус на кнопке или ссылке, Enter и пробел нажимают именно её
  else if ((e.key === "Enter" || e.key === " ") && ui.isRevealShown() && !e.target.closest?.("a, button:enabled")) { e.preventDefault(); goNext(); }
});

ui.buildEqualizer();
initSound();
initHelp();
initInstall();
goHome();
