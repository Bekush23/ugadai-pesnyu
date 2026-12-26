/* Логика классической игры: состояние, варианты ответа, очки, рекорды.
   Здесь нет DOM, звука и таймеров — только данные. Поэтому это легко тестировать. */
import { ROUNDS, CLIP_SEC } from "./config.js";
import { shuffle, artistsOf, sharesArtist, normalizeArtist } from "./tracks.js";
import { freshPool, songId } from "./played.js";
import { levelOf } from "./levels.js";
import { judge } from "./guess.js";

const defaultWarn = msg => globalThis.console?.warn?.(msg);

/* Убираем повторы одной и той же песни (по ключу названия) */
function uniqueSongs(tracks) {
  const seen = new Set();
  return tracks.filter(t => !seen.has(t.key) && seen.add(t.key));
}

/* ПРАВИЛО: в одной игре исполнитель правильного ответа не повторяется.
   Сначала перемешиваем исполнителей, потом берём по одному треку от каждого.
   Если разных исполнителей меньше, чем раундов, повторяем «уровнями»:
   уровень 1 — каждый исполнитель максимум 1 раз, уровень 2 — максимум 2 раза и т.д.
   Так повторы случаются только когда вариантов нет, и как можно реже.
   uniqueArtists: false — режим «по артисту»: там просто n разных песен.
   avoid — исполнители прошлой партии: их группы идут в конце очереди,
   то есть звучат, только если других исполнителей не хватает.
   minSongs — сложный уровень: сначала исполнители, у которых в пуле столько песен
   (иначе не набрать 4 варианта одного исполнителя). Важнее всё же не повторять прошлую партию.
   Возвращает { answers, spare } — spare это запас для замены битых превью. */
export function pickAnswers(pool, n, { uniqueArtists = true, avoid = [], minSongs = 0, whole = pool, warn = defaultWarn } = {}) {
  const songs = uniqueSongs(shuffle(pool));
  if (!uniqueArtists) return { answers: songs.slice(0, n), spare: songs.slice(n) };

  // Группы по основному (первому) исполнителю; порядок групп случайный
  const groups = new Map();
  for (const t of songs) {
    const k = artistsOf(t)[0] || t.key;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(t);
  }
  const recent = new Set(avoid);
  const isRecent = g => groups.get(g).some(t => artistsOf(t).some(a => recent.has(a)));
  const shuffled = shuffle([...groups.keys()]);
  // Сколько песен у исполнителя во всём пуле категории (whole), а не только среди свежих:
  // варианты ответа берутся из всего пула
  const songsOf = g => whole.filter(t => artistsOf(t).includes(g)).length;
  const rank = g => (isRecent(g) ? 2 : 0) + (minSongs && songsOf(g) < minSongs ? 1 : 0);
  const order = [0, 1, 2, 3].flatMap(r => shuffled.filter(g => rank(g) === r));

  const used = new Map();   // исполнитель → сколько раз уже был правильным ответом
  const taken = new Set();
  const answers = [];
  let level = 1;
  while (answers.length < n && taken.size < songs.length) {
    let added = false;
    for (const g of order) {
      if (answers.length >= n) break;
      const t = groups.get(g).find(t => !taken.has(t) && artistsOf(t).every(a => (used.get(a) || 0) < level));
      if (!t) continue;
      answers.push(t); taken.add(t); added = true;
      artistsOf(t).forEach(a => used.set(a, (used.get(a) || 0) + 1));
    }
    if (!added) level++;
  }
  if (level > 1) {
    warn(`[Угадай песню] В пуле только ${groups.size} разных исполнителей на ${n} раундов — ` +
         `исполнители будут повторяться. Категорию стоит пополнить.`);
  }
  return { answers, spare: songs.filter(t => !taken.has(t)) };
}

/* Новое состояние игры.
   mode: { type: "cat", id } или { type: "artist", query }
   memory — запись памяти о сыгранном (js/played.js): недавние правильные ответы
   в эту партию не попадают, пока в пуле есть другие; исполнители прошлой партии — в последнюю очередь.
   Варианты ответа по-прежнему берутся из всего пула. */
export function createGame({ mode, label, recKey, pool, rounds = ROUNDS, memory = null, level = "easy", warn }) {
  const fresh = memory ? freshPool(pool, memory, rounds).pool : pool;
  const minSongs = levelOf(level).options === "sameArtist" ? 4 : 0;
  const picked = pickAnswers(fresh, rounds, { uniqueArtists: mode.type !== "artist", avoid: memory?.last || [], minSongs, whole: pool, warn });
  const { answers } = picked;
  // Запас: сначала свежие песни, потом уже сыгранные — лишь бы раунд не пропал
  const inFresh = new Set(fresh.map(songId));
  const spare = [...picked.spare, ...shuffle(pool.filter(t => !inFresh.has(songId(t))))];
  const total = answers.length;
  return {
    mode, label, recKey, pool,
    level: levelOf(level),           // уровень сложности: js/levels.js
    answers,                         // правильные ответы по раундам
    spare,                           // запас на случай битого превью
    total,
    round: 0,                        // номер текущего раунда, с нуля
    score: 0, streak: 0, bestStreak: 0, correct: 0,
    times: [],                       // время правильных ответов, сек
    history: [],                     // { track, ok, pts } по раундам
    current: null                    // { track, options } текущего раунда
  };
}

export const isArtistMode = game => game.mode.type === "artist";

/* Варианты ответа по уровню (kind — options уровня из js/levels.js):
   "artists" — как всегда; "similar" — неверные близки по году; "sameArtist" — все песни
   исполнителя правильного ответа, а если их меньше 4 — как "similar"; "none" — вариантов нет.
   В игре по артисту все песни и так одного исполнителя. */
export function optionsFor(pool, correct, kind = "artists", { artistMode = false, warn = defaultWarn } = {}) {
  if (kind === "none") return [];
  if (artistMode || kind === "artists") return pickOptions(pool, correct, { artistMode, warn });
  if (kind === "sameArtist") {
    const own = uniqueSongs(shuffle(pool)).filter(t => t.key !== correct.key && sharesArtist(t, correct));
    if (own.length >= 3) return shuffle([correct, ...own.slice(0, 3)]);
  }
  return similarOptions(pool, correct, { warn });
}

/* Неверные варианты — разные исполнители, как на лёгком, но сначала песни с годом
   не дальше SIMILAR_YEARS от правильной (в случайном порядке), потом — самые близкие по году.
   Если у песни нет года, подбор как на лёгком. */
export const SIMILAR_YEARS = 5;
export function similarOptions(pool, correct, { warn = defaultWarn } = {}) {
  if (!correct.year) return pickOptions(pool, correct, { warn });
  const gap = t => t.year ? Math.abs(t.year - correct.year) : Infinity;
  const others = uniqueSongs(shuffle(pool)).filter(t => t.key !== correct.key && !sharesArtist(t, correct));
  const near = others.filter(t => gap(t) <= SIMILAR_YEARS);
  const far = others.filter(t => gap(t) > SIMILAR_YEARS).sort((a, b) => gap(a) - gap(b));
  const wrong = [], used = new Set(artistsOf(correct));
  for (const t of [...near, ...far]) {
    if (wrong.length >= 3) break;
    if (artistsOf(t).some(a => used.has(a))) continue;
    wrong.push(t); artistsOf(t).forEach(a => used.add(a));
  }
  // Разных исполнителей не хватило — правила лёгкого уровня умеют ослаблять ограничения
  return wrong.length < 3 ? pickOptions(pool, correct, { warn }) : shuffle([correct, ...wrong]);
}

/* 4 кнопки: правильный ответ + 3 неверных.
   ПРАВИЛО: у неверных нет общего исполнителя с правильным, и среди 4 кнопок исполнители
   не повторяются. Если вариантов не хватает (маленькая категория), ослабляем по шагам:
   1) строго; 2) неверные могут пересекаться между собой (берём самые «непохожие»),
   но не с правильным; 3) любые другие песни — с предупреждением в консоль.
   artistMode: true — режим «по артисту», там все песни одного исполнителя. */
export function pickOptions(pool, correct, { artistMode = false, warn = defaultWarn } = {}) {
  const others = uniqueSongs(shuffle(pool)).filter(t => t.key !== correct.key);
  if (artistMode) return shuffle([correct, ...others.slice(0, 3)]);

  const wrong = [];
  const usedArtists = new Set(artistsOf(correct));
  const overlap = t => artistsOf(t).filter(a => usedArtists.has(a)).length;
  const take = t => { wrong.push(t); artistsOf(t).forEach(a => usedArtists.add(a)); };

  // Шаг 1: ни с правильным, ни между собой
  for (const t of others) {
    if (wrong.length >= 3) break;
    if (overlap(t) === 0) take(t);
  }
  // Шаг 2: не с правильным; среди остальных — с наименьшим числом повторов
  while (wrong.length < 3) {
    const cand = others.filter(t => !wrong.includes(t) && !sharesArtist(t, correct));
    if (!cand.length) break;
    take(cand.reduce((best, t) => overlap(t) < overlap(best) ? t : best));
  }
  // Шаг 3: вариантов совсем нет — берём любые другие песни
  if (wrong.length < 3) {
    warn(`[Угадай песню] Не хватает песен других исполнителей для вариантов к «${correct.title}». Категорию стоит пополнить.`);
    for (const t of others) { if (wrong.length >= 3) break; if (!wrong.includes(t)) wrong.push(t); }
  }
  return shuffle([correct, ...wrong]);
}

/* Готовим текущий раунд: правильный трек и 4 варианта */
export function startRound(game) {
  const track = game.answers[game.round];
  game.current = { track, options: optionsFor(game.pool, track, game.level.options, { artistMode: isArtistMode(game) }) };
  return game.current;
}

/* Очки за правильный ответ: 100–1000 за скорость (window — сколько секунд даётся на ответ),
   +10% за каждый ответ серии (макс. +50%), всё это × множитель уровня */
export function scoreFor(elapsedSec, streak, { window = CLIP_SEC, mult = 1 } = {}) {
  const left = Math.max(0, window - elapsedSec);
  const base = Math.max(100, Math.round(1000 * left / window));
  const bonus = Math.min(0.5, 0.1 * (streak - 1));
  return { pts: Math.round(base * (1 + bonus) * mult), bonus };
}

/* Правильный ли вариант */
export const isCorrect = (option, track) => !!option && option.key === track.key;

/* Ответ игрока. choice — индекс варианта или -1, если время вышло.
   На эксперте вариантов нет: choice — песня из подсказок { artist, title } или null.
   Верный исполнитель при чужой песне — ошибка, но в результате partial: true (жёлтая подсветка) */
export function submitAnswer(game, choice, elapsedSec) {
  const { track, options } = game.current;
  const typed = typeof choice === "object";
  const verdict = typed ? (choice ? judge(track, choice) : "wrong") : null;
  const ok = typed ? verdict === "correct" : choice >= 0 && isCorrect(options[choice], track);
  let pts = 0, bonus = 0;
  if (ok) {
    game.streak++; game.correct++;
    game.bestStreak = Math.max(game.bestStreak, game.streak);
    game.times.push(elapsedSec);
    ({ pts, bonus } = scoreFor(elapsedSec, game.streak, { window: game.level.answer, mult: game.level.mult }));
    game.score += pts;
  } else {
    game.streak = 0;
  }
  game.history.push({ track, ok, pts });
  const timeout = typed ? !choice : choice < 0;
  return { ok, pts, bonus, choice, timeout, partial: verdict === "artist", track, options };
}

/* Превью не загрузилось: подменяем трек запасным или выкидываем раунд.
   Возвращает "replaced", "skipped" или "finished" */
export function replaceCurrent(game) {
  if (game.spare.length) {
    // Запасной трек тоже не должен повторять исполнителей других раундов
    const others = game.answers.filter((_, i) => i !== game.round);
    const clash = t => others.filter(o => sharesArtist(t, o)).length;
    const i = isArtistMode(game) ? 0
      : game.spare.reduce((best, t, j) => clash(t) < clash(game.spare[best]) ? j : best, 0);
    game.answers[game.round] = game.spare.splice(i, 1)[0];
    return "replaced";
  }
  game.answers.splice(game.round, 1);
  game.total = game.answers.length;
  return game.round >= game.total ? "finished" : "skipped";
}

/* Переход к следующему раунду. false — игра окончена */
export function nextRound(game) {
  game.round++;
  return game.round < game.total;
}

export const isLastRound = game => game.round + 1 >= game.total;

export function averageTime(game) {
  return game.times.length ? game.times.reduce((a, b) => a + b, 0) / game.times.length : null;
}

/* Ключ рекорда: у каждой категории и у каждого артиста свой, и на каждом уровне свой.
   Лёгкий уровень — прежние ключи без приписки: старые рекорды остаются на нём */
export const levelSuffix = level => !level || level === "easy" ? "" : "@" + level;
export function recordKey(mode, artistName = "", level = "easy") {
  const base = mode.type === "cat" ? mode.id : "artist:" + (normalizeArtist(artistName) || artistName.trim().toLowerCase());
  return base + levelSuffix(level);
}

/* Текст для «Поделиться» после классики */
export function shareClassicText(game, label, url = "") {
  return [
    `🎵 Угадай песню — ${label}`,
    `✅ Угадано: ${game.correct}/${game.total}`,
    `🏆 Очки: ${game.score}`,
    `🔥 Лучшая серия: ${game.bestStreak}`,
    url
  ].filter(Boolean).join("\n");
}

/* Обновляем рекорды (объект не мутируем) → { records, isNew, prevBest } */
export function applyRecord(records, recKey, score, allKey = "all") {
  const prevBest = records[recKey] || 0;
  const isNew = score > prevBest && score > 0;
  const next = { ...records };
  if (isNew) next[recKey] = score;
  if (score > (next[allKey] || 0)) next[allKey] = score;
  return { records: next, isNew, prevBest };
}
