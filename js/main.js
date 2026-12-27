/* Точка входа: связывает данные, логику игры, звук и экран */
import { CATS } from "./categories.js";
import { CLIP_SEC, MIN_POOL, MIN_ARTIST_POOL } from "./config.js";
import { buildCategoryPool, buildArtistPool } from "./catalog.js";
import { ItunesError } from "./itunes.js";
import { loadRecords, saveRecords, loadPlayed, savePlayed, loadClassic, saveClassic, addClassicCorrect, loadFeats, saveFeats } from "./storage.js";
import { applyClassicBest } from "./achievements.js";
import { renderAchievements, renderAchievementsLink, checkAchievements, renderPlayerStats } from "./achievements-ui.js";
import { beginGame, rememberRound } from "./played.js";
import { LEVEL_IDS, clipStart } from "./levels.js";
import { createSurvival, isSurvival, survivalClip, loseLifeIf, nextSurvivalRound, survivedRounds, applySurvivalRecord, shareSurvivalText } from "./survival.js";
import { unlockClip, loadSound, playSound, stopSound } from "./clip.js";
import { createSongInput } from "./song-input.js";
import { songIndex } from "./search.js";
import { sharesArtist } from "./tracks.js";
import * as audio from "./audio.js";
import * as ui from "./ui.js";
import { loadVisual, startVisual, stopVisual } from "./visualizer.js";
import { initSound, initHelp } from "./sound-ui.js";
import { hydrateIcons } from "./icons.js";
import { copyText, siteUrl } from "./share.js";
import { initInstall } from "./install.js";
import { openGuess, showFree, freeSummary, renderGuessCard } from "./guess-ui.js";
import { withIcon } from "./icons.js";
import {
  createGame, startRound, submitAnswer, replaceCurrent, nextRound,
  isArtistMode, isLastRound, averageTime, applyRecord, recordKey, shareClassicText, levelSuffix
} from "./game.js";

const { $ } = ui;

/* Состояние игры (данные) — в game.
   Состояние «живого» раунда (таймер, звук) — в round. */
let game = null;
const round = {
  token: 0,          // растёт при каждом новом раунде: старые асинхронные операции видят, что устарели
  raf: 0,            // id requestAnimationFrame таймера
  answerable: false, // можно ли сейчас отвечать
  web: false,        // отрывок играет Web Audio (средний уровень и выше, «Выживание»)
  window: CLIP_SEC,  // сколько секунд даётся на ответ
  // Лёгкий уровень (<audio>): часы раунда идут, только пока музыка реально звучит:
  acc: 0,            // сколько секунд уже прозвучало до последней паузы
  since: null,       // когда звук последний раз пошёл (performance.now) или null, если стоит
  // Web Audio: отрывок длится clip секунд с секунды start превью, а часы идут с его начала
  sound: null, start: 0, clip: 0, t0: 0, playing: false
};
let classic = loadClassic(LEVEL_IDS); // что выбрано на главном экране: режим и уровень

/* Сколько секунд прошло с начала раунда */
const elapsed = (now = performance.now()) => round.web
  ? (round.t0 ? (now - round.t0) / 1000 : 0)
  : round.acc + (round.since == null ? 0 : (now - round.since) / 1000);

/* Звук пошёл или встал (подвисание сети) — запускаем или ставим на паузу часы */
audio.onPlaybackChange(playing => {
  if (!round.answerable || round.web) return;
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

/* Подпись партии: «Рок», «Рок · Средний», «Артист: Queen», «Выживание · Рок» */
const modeLabel = () => {
  if (isSurvival(game)) return "Выживание · " + game.label;
  const base = isArtistMode(game) ? "Артист: " + game.label : game.label;
  return game.level.id === "easy" ? base : `${base} · ${game.level.name}`;
};

/* ---- Экраны меню: главный, «Классика», игра по артисту ---- */
function setClassic(next) { classic = next; saveClassic(classic); }
function renderClassic() {
  ui.renderClassic(CATS, loadRecords(), id => startGame(classic.mode === "survival" ? { type: "survival", id } : { type: "cat", id }),
    classic, next => { setClassic(next); renderClassic(); });
}
function goHome() {
  renderGuessCard(goHome);
  withIcon($("free-go"), "chevron-right", freeSummary(), { after: true });
  withIcon($("classic-go"), "chevron-right", ui.classicLabel(classic), { after: true });
  renderAchievementsLink(checkAchievements());
  ui.homeError("");
  ui.show("scr-home");
}
function goClassic() {
  renderClassic();
  ui.homeError("");
  ui.show("scr-classic");
}
function goArtistScreen() {
  const draw = () => ui.renderArtistLevel(classic.level, level => { setClassic({ ...classic, level }); draw(); });
  draw();
  ui.homeError("");
  ui.show("scr-artist");
}
/* Откуда начата партия — туда и возвращаемся при ошибке и по «Другая категория» */
const menuOf = mode => mode.type === "artist" ? "scr-artist" : "scr-classic";
const goMenuOf = mode => mode?.type === "artist" ? goArtistScreen() : goClassic();

/* ---- Старт игры ---- */
async function startGame(mode) {
  ui.homeError("");
  audio.unlockAudio();
  unlockClip(); // в обработчике нажатия: иначе iPhone не разрешит звук Web Audio
  ui.showLoading();
  let pool, label;
  try {
    if (mode.type === "cat" || mode.type === "survival") {
      label = CATS[mode.id].name;
      pool = await buildCategoryPool(mode.id, { onProgress: ui.loadingProgress, onRetry: showRetry });
      if (pool.length < MIN_POOL) throw new Error("few");
    } else {
      const r = await buildArtistPool(mode.query, { onRetry: showRetry });
      pool = r.pool; label = r.name;
      if (pool.length < MIN_ARTIST_POOL) {
        ui.show("scr-artist");
        ui.homeError(pool.length
          ? `У «${r.name}» нашлось слишком мало песен (${pool.length}). Попробуйте другого артиста.`
          : `Не нашли артиста «${mode.query}». Проверьте написание или попробуйте другого.`);
        return;
      }
    }
  } catch (e) {
    ui.show(menuOf(mode));
    ui.homeError(e.message === "few"
      ? "Сейчас в этой категории слишком мало доступных песен. Попробуйте другую."
      : itunesMessage(e, mode.type === "artist"));
    return;
  }

  // Память о сыгранном — только для категорий: у артиста песен мало, повторы там неизбежны
  let memory = null;
  if (mode.type !== "artist") { memory = beginGame(loadPlayed(mode.id)); savePlayed(mode.id, memory); }
  const level = mode.level || classic.level;
  game = mode.type === "survival"
    ? createSurvival({ catId: mode.id, label, pool, memory })
    : createGame({ mode: { ...mode, level }, label, recKey: recordKey(mode, label, level), pool, memory, level });
  answerIndex = null;
  ui.setCategoryLabel(modeLabel());
  ui.show("scr-game");
  playRound();
}

/* ---- Раунд ---- */
async function playRound() {
  const token = ++round.token;
  cancelAnimationFrame(round.raf);
  round.answerable = false; // пока не заиграло — ответить нельзя
  stopSound();

  const { track, options } = startRound(game);
  field.reset();
  round.window = game.level.answer;
  round.web = isSurvival(game) || game.level.id !== "easy";
  round.clip = isSurvival(game) ? survivalClip(game.round) : game.level.clip;
  ui.renderHud(game, round.clip);
  // На кнопках только названия: в игре по артисту и когда все варианты — песни одного исполнителя
  const oneArtist = options.length > 0 && options.every(o => sharesArtist(o, track));
  ui.renderRound(options, !isArtistMode(game) && !oneArtist, answer, round.window);
  if (round.web) return playWebRound(token, track);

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

/* Средний уровень и выше: точный отрывок через Web Audio со случайного места превью */
async function playWebRound(token, track) {
  let sound;
  try { sound = await loadSound(track.preview); }
  catch { if (token === round.token) handleBroken(); return; }
  if (token !== round.token) return;
  const length = sound.buffer ? sound.buffer.duration : 30;
  Object.assign(round, { sound, start: clipStart(length, round.clip, true), t0: 0 });
  loadVisual(track.preview);
  const next = game.answers[game.round + 1];
  if (next) loadSound(next.preview).catch(() => {}); // заранее, чтобы следующий раунд начался сразу
  round.answerable = true;
  ui.enableOptions();
  if (!game.current.options.length) field.focus();
  playWebClip(token);
  const tick = now => {
    if (token !== round.token || !round.answerable) return;
    if (round.t0) {
      const left = round.window - elapsed(now);
      ui.setTimer(left);
      if (left <= 0) { answer(game.current.options.length ? -1 : null); return; }
    }
    round.raf = requestAnimationFrame(tick);
  };
  round.raf = requestAnimationFrame(tick);
}

/* Играем отрывок раунда (и повторяем по кнопке «Ещё раз»). Часы стартуют с первым звуком
   и дальше идут сами, повтор их не сбрасывает */
async function playWebClip(token) {
  if (token !== round.token || !round.answerable || round.playing) return;
  round.playing = true;
  ui.setReplay(true, true);
  ui.setPlaying(true);
  ui.setStageMsg("Что это за песня?");
  startVisual([...$("eq").children], () => round.start + Math.max(0, elapsed() - (round.replayAt || 0)));
  round.replayAt = round.t0 ? elapsed() : 0;
  try {
    await playSound(round.sound, round.clip, () => { if (!round.t0) round.t0 = performance.now(); }, round.start);
  } catch {
    if (token === round.token) ui.setStageMsg("Браузер не дал включить звук — нажмите «Ещё раз»");
  }
  if (!round.t0) round.t0 = performance.now(); // звук не пошёл, но время на ответ всё равно идёт
  round.playing = false;
  if (token !== round.token || !round.answerable) return;
  ui.setPlaying(false);
  stopVisual();
  ui.setReplay(true, false);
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
    const left = round.window - elapsed(now);
    ui.setTimer(left);
    if (left <= 0) { answer(-1); return; }
    round.raf = requestAnimationFrame(tick);
  };
  round.raf = requestAnimationFrame(tick);
}

/* choice — номер варианта или -1 (время вышло); на эксперте — песня из подсказок или null */
let over = false; // «Выживание»: третья ошибка, раундов больше не будет
function answer(choice) {
  if (!game || !round.answerable) return;
  const sec = Math.min(round.window, elapsed());
  round.answerable = false;
  cancelAnimationFrame(round.raf);
  if (round.web) stopSound();
  else audio.fadeOut(); // музыка плавно затихает
  round.playing = false;
  ui.setPlaying(false);
  stopVisual();
  const result = submitAnswer(game, choice, sec);
  // Запоминаем каждый раунд сразу: партию могут бросить на середине
  if (game.mode.type !== "artist") savePlayed(game.mode.id, rememberRound(loadPlayed(game.mode.id), result.track));
  over = isSurvival(game) ? loseLifeIf(game, result) : isLastRound(game);
  if (result.ok) addClassicCorrect(); // для общего счёта «Угадано песен»
  if (result.ok && !isSurvival(game)) ui.bumpStreak();
  ui.setTimer(round.window - sec);
  ui.renderReveal(result, over);
  ui.renderHud(game, round.clip);
}

function goNext() {
  if (!game) return;
  if (isSurvival(game) ? nextSurvivalRound(game) : nextRound(game)) playRound();
  else finish();
}

function stopRound() {
  round.token++;
  round.answerable = false;
  round.playing = false;
  cancelAnimationFrame(round.raf);
  stopSound();
  audio.stop();
  ui.setPlaying(false);
  stopVisual();
}

/* ---- Итоги ---- */
function finish() {
  stopRound();
  const { records, isNew, prevBest } = isSurvival(game)
    ? applySurvivalRecord(loadRecords(), game.mode.id, survivedRounds(game))
    : applyRecord(loadRecords(), game.recKey, game.score, "all" + levelSuffix(game.level.id));
  saveRecords(records);
  const feats = loadFeats();
  saveFeats({ ...feats, classicBest: applyClassicBest(feats.classicBest, game) });
  ui.renderResult({ game, label: modeLabel(), isNew, prevBest, avg: averageTime(game) });
  if (isNew) ui.confetti();
  checkAchievements();
}

/* ---- События ---- */
function goArtist() {
  const input = $("artist-input");
  const q = input.value.trim();
  if (!q) { ui.homeError("Введите имя артиста."); input.focus(); return; }
  input.blur();
  startGame({ type: "artist", query: q });
}

$("free-card").onclick = () => showFree(goHome);
$("classic-card").onclick = goClassic;
$("artist-row").onclick = goArtistScreen;
const goAchievements = () => { renderAchievements(); ui.show("scr-ach"); };
$("ach-link").onclick = goAchievements;
$("st-ach").onclick = goAchievements;
$("home-tally").onclick = () => { renderPlayerStats(); ui.show("scr-stats"); };
for (const id of ["free-back", "cl-back", "ar-back", "ach-back", "st-back"]) $(id).onclick = goHome;
$("rv-next").onclick = goNext;
$("quit").onclick = () => { stopRound(); game = null; goHome(); };
$("res-again").onclick = () => { if (game) startGame(game.mode); };
$("res-share").onclick = async () => {
  if (!game) return;
  const text = isSurvival(game) ? shareSurvivalText(game, game.label, siteUrl()) : shareClassicText(game, modeLabel(), siteUrl());
  $("res-copied").textContent = await copyText(text);
};
$("res-menu").onclick = () => goMenuOf(game?.mode);
$("artist-go").onclick = goArtist;
$("artist-input").addEventListener("keydown", e => { if (e.key === "Enter") goArtist(); });

/* Эксперт: ответ текстом. Подсказки — песни категории или артиста этой партии */
let answerIndex = null;
const field = createSongInput(
  { input: $("x-input"), list: $("x-list"), ac: $("x-ac"), picked: $("x-picked"), pickedSong: $("x-picked-song"), clear: $("x-clear") },
  {
    songs: () => answerIndex ??= songIndex(game?.pool || []),
    say: text => { $("x-msg").textContent = text; },
    prefix: "xac",
    onChange(song) { if (song) $("x-action").focus(); }
  }
);
$("x-form").addEventListener("submit", e => {
  e.preventDefault();
  if (!round.answerable) return;
  if (!field.picked) {
    $("x-msg").textContent = field.hasText() ? "Выберите песню из списка подсказок" : "Начните вводить название или исполнителя";
    field.focus();
    return;
  }
  answer(field.picked);
});
$("replay").onclick = () => { unlockClip(); playWebClip(round.token); };

document.addEventListener("keydown", e => {
  if (!ui.isGameScreen() || $("help").open || e.target.type === "text") return;
  if (/^[1-4]$/.test(e.key) && game?.current?.options.length) answer(+e.key - 1);
  // Если фокус на кнопке или ссылке, Enter и пробел нажимают именно её
  else if ((e.key === "Enter" || e.key === " ") && ui.isRevealShown() && !e.target.closest?.("a, button:enabled")) { e.preventDefault(); goNext(); }
});

ui.buildEqualizer();
hydrateIcons(); // значки из разметки (data-icon) — до первой отрисовки
initSound();
initHelp();
initInstall();
goHome();
