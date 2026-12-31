// ============================================================================
// ČASOLOV — SKUPNO JEDRO IGRE (brskalnik + strežnik)
// Izbor dnevnih dogodkov in točkovanje. Brskalnik ga naloži kot navaden
// <script>, Cloudflare Worker ga uvozi; oba zato računata popolnoma enako.
// ============================================================================

// Prvi dnevni izziv (#1). Vsak naslednji dan ob polnoči po lokalnem času se
// začne nov izziv z naslednjo številko, prejšnji pa ostane v koledarju.
const EPOCH_START = new Date(2026, 10, 18);

// Cilj poleta je leto izziva: izzivi iz leta 2026 letijo do 2026, od 1. 1. 2027
// do 2027 in tako naprej. Shranjeni rezultati starih izzivov ostanejo enaki.
// Pristanek v cilju je zato vsako doseženo leto >= FIRST_GOAL_YEAR: brez petih
// točnih letnic je največ 4950 točk, kar je še desetletja premalo za 2026.
const FIRST_GOAL_YEAR = 2026;

function goalYearFor(dateKey) {
  return Math.max(FIRST_GOAL_YEAR, Number(String(dateKey).slice(0, 4)) || 0);
}

function isLanding(reachedYear) {
  return reachedYear >= FIRST_GOAL_YEAR;
}

// ============================================================================
// POMOŽNE FUNKCIJE ZA DATUME IN DETERMINISTIČNO SEME (SEED)
// ============================================================================
function formatDateKey(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatSlovenianDate(dateKey) {
  const [y, m, d] = dateKey.split("-").map(Number);
  return `${d}. ${m}. ${y}`;
}

// Številka izziva po koledarskih dneh (neodvisno od premika ure poleti/pozimi)
function getDayNumberFromDateKey(dateKey) {
  return Math.max(1, getDayIndexFromDateKey(dateKey) + 1);
}

function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededRandom(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Deterministično premešan vrstni red dogodkov enega sklopa za en »cikel«.
// Vsak cikel traja toliko dni, kolikor ima sklop dogodkov.
function shuffledEraOrder(eraId, poolSize, cycle, seedTag = "") {
  const rng = seededRandom(hashString(`LETNICA_SI_ERA_${eraId}_CYCLE_${cycle}${seedTag}`));
  const order = Array.from({ length: poolSize }, (_, i) => i);
  for (let i = poolSize - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

const eraCycleCache = new Map();

// Vsak nov cikel nastane iz prejšnjega: dogodki iz prve polovice prejšnjega
// cikla se premešajo samo med seboj, prav tako tisti iz druge polovice.
// Tako je med dvema pojavitvama istega dogodka vedno vsaj pol cikla (≥ 51 dni).
function getEraCycleOrder(eraId, poolSize, cycle, seedTag = "") {
  const key = `${eraId}:${poolSize}:${cycle}:${seedTag}`;
  if (eraCycleCache.has(key)) return eraCycleCache.get(key);

  let order;
  if (cycle <= 0) {
    order = shuffledEraOrder(eraId, poolSize, cycle, seedTag);
  } else {
    const prev = getEraCycleOrder(eraId, poolSize, cycle - 1, seedTag);
    const half = Math.floor(poolSize / 2);
    const rng = seededRandom(hashString(`LETNICA_SI_ERA_${eraId}_MIX_${cycle}${seedTag}`));
    const shuffle = (arr) => {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      return arr;
    };
    order = shuffle(prev.slice(0, half)).concat(shuffle(prev.slice(half)));
  }

  eraCycleCache.set(key, order);
  return order;
}

function getDayIndexFromDateKey(dateKey) {
  const [y, m, d] = dateKey.split("-").map(Number);
  const epochUtc = Date.UTC(EPOCH_START.getFullYear(), EPOCH_START.getMonth(), EPOCH_START.getDate());
  return Math.round((Date.UTC(y, m - 1, d) - epochUtc) / 86400000);
}

// ============================================================================
// NABORI DOGODKOV ZA DNEVNI IZZIV
// Vsak nabor velja od svojega datuma naprej in vsebuje dogodke z ID do maxId.
// Ko v events.js dodaš nove dogodke (novi ID-ji: sl_589, sl_590 …), NE spreminjaj
// obstoječih vrstic: dodaj novo vrstico z datumom v prihodnosti, npr.
//   { from: "2027-03-01", maxId: 650 }
// Tako pretekli dnevi (zgodovina igralcev, sobe, arhiv) ostanejo nespremenjeni.
// ============================================================================
const DAILY_POOLS = [{ from: "2026-11-18", maxId: 588 }];

function eventIdNumber(ev) {
  return Number(String(ev.id).replace(/\D/g, "")) || 0;
}

function poolVersionForDate(dateKey) {
  let idx = 0;
  for (let i = 0; i < DAILY_POOLS.length; i++) if (dateKey >= DAILY_POOLS[i].from) idx = i;
  return idx;
}

// Dnevni izziv: iz vsakega sklopa en dogodek; znotraj sklopa se noben dogodek
// ne ponovi, dokler niso na vrsti vsi (pri 100 dogodkih = 100 dni).
function getDailyEventsForDateKey(dateKey) {
  const v = poolVersionForDate(dateKey);
  const pool = DAILY_POOLS[v];
  const seedTag = v === 0 ? "" : `_V${v}`;
  // Dnevi se štejejo od začetka nabora (pri prvem naboru = od prvega izziva)
  const dayIndex = getDayIndexFromDateKey(dateKey) - (v === 0 ? 0 : getDayIndexFromDateKey(pool.from));
  const chosen = [];

  for (let eraId = 1; eraId <= 5; eraId++) {
    const eraPool = SLOVENIAN_EVENTS.filter((e) => e.era === eraId && eventIdNumber(e) <= pool.maxId).sort((a, b) =>
      a.id.localeCompare(b.id)
    );
    const n = eraPool.length;
    const cycle = Math.floor(dayIndex / n);
    const pos = ((dayIndex % n) + n) % n;
    const order = getEraCycleOrder(eraId, n, cycle, seedTag);
    chosen.push(eraPool[order[pos]]);
  }

  return orderDailyEvents(dateKey, chosen);
}

// Od tega dne naprej so obdobja v dnevnem izzivu premešana (prej kronološko).
// Starejši dnevi ostanejo nespremenjeni, da shranjeni rezultati veljajo naprej.
const MIXED_ORDER_FROM = "2026-11-20";

function orderDailyEvents(dateKey, events) {
  const sorted = events.slice().sort((a, b) => a.year - b.year);
  if (dateKey < MIXED_ORDER_FROM) return sorted;
  const rng = seededRandom(hashString(`CASOLOV_ORDER_${dateKey}`));
  const mixed = sorted.slice();
  for (let i = mixed.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [mixed[i], mixed[j]] = [mixed[j], mixed[i]];
  }
  // Nikoli povsem kronološko: v tem primeru zamaknemo vrstni red
  if (mixed.every((e, i) => e === sorted[i])) mixed.push(mixed.shift());
  return mixed;
}

// ============================================================================
// TOČKOVANJE IN IZRAČUN POLETA OD LETA 0 DO CILJA (goalYearFor)
// (Do cilja priletiš ZGOLJ, če zadeneš vseh 5 letnic točno v nulo!)
// ============================================================================
// ============================================================================
// TOČKOVANJE — od UNIFIED_SCORING_FROM enotno za vsa obdobja:
//   🎯 0 let      = 1000 točk
//   🔥 1–5 let    = 950 → 800
//   🌤️ 6–25 let   = 750 → 500
//   🌥️ 26–100 let = 450 → 150
//   ❄️ nad 100    = 149 → 1 (200 let ≈ 100, 300 let ≈ 67, 500 let ≈ 30; vedno vsaj 1)
// Pretekli dnevni izzivi se točkujejo po starem pravilu, da rezultati v sobah
// in zgodovini ostanejo primerljivi.
// ============================================================================
const UNIFIED_SCORING_FROM = "2026-12-04";

function tierForPoints(points, diff) {
  if (diff === 0) return { tier: "tier-perfect", emoji: "🎯" };
  if (points >= 800) return { tier: "tier-great", emoji: "🟢" };
  if (points >= 500) return { tier: "tier-good", emoji: "🟡" };
  if (points >= 150) return { tier: "tier-ok", emoji: "🟠" };
  return { tier: "tier-miss", emoji: "🔴" };
}

function unifiedPoints(diff) {
  const lin = (d, d0, d1, p0, p1) => p0 + ((d - d0) / (d1 - d0)) * (p1 - p0);
  if (diff === 0) return 1000;
  if (diff <= 5) return Math.round(lin(diff, 1, 5, 950, 800));
  if (diff <= 25) return Math.round(lin(diff, 6, 25, 750, 500));
  if (diff <= 100) return Math.round(lin(diff, 26, 100, 450, 150));
  // Nad 100 let točke počasi padajo, a vsak odgovor prinese vsaj 1 točko
  return Math.max(1, Math.round(150 * Math.exp(-(diff - 100) / 250)));
}

// Staro točkovanje (do UNIFIED_SCORING_FROM): odvisno od obdobja
function legacyPoints(diff, eraId) {
  if (diff === 0) return 1000;
  const scaleByEra = { 1: 95, 2: 45, 3: 24, 4: 15, 5: 9 };
  const halfLife = scaleByEra[eraId] || 25;
  return Math.max(0, Math.min(985, Math.round(1000 * Math.exp(-diff / halfLife))));
}

// dateKey: datum dnevnega izziva (za stare dneve staro pravilo); brez datuma = novo
function calculateScore(guessYear, actualYear, eraId, dateKey = null) {
  const diff = Math.abs(guessYear - actualYear);
  const legacy = dateKey && dateKey < UNIFIED_SCORING_FROM;
  const points = legacy ? legacyPoints(diff, eraId) : unifiedPoints(diff);
  if (legacy) {
    // stare meje stopenj (800 / 500 / 200)
    if (diff === 0) return { points, tier: "tier-perfect", emoji: "🎯" };
    if (points >= 800) return { points, tier: "tier-great", emoji: "🟢" };
    if (points >= 500) return { points, tier: "tier-good", emoji: "🟡" };
    if (points >= 200) return { points, tier: "tier-ok", emoji: "🟠" };
    return { points, tier: "tier-miss", emoji: "🔴" };
  }
  return { points, ...tierForPoints(points, diff) };
}

function computeJourneyYearFromGuesses(guesses, goal) {
  if (!guesses || guesses.length === 0) return 0;
  const totalPoints = guesses.reduce((sum, g) => sum + g.points, 0);
  const allFivePerfect =
    guesses.length === 5 && guesses.every((g) => !g.timedOut && g.diff === 0);

  if (allFivePerfect) {
    return goal;
  }

  const calculated = Math.floor((totalPoints / 5000) * goal);
  return Math.min(FIRST_GOAL_YEAR - 1, calculated);
}

// ============================================================================
// PREVERJANJE ODDANEGA DNEVNEGA REZULTATA (uporablja strežnik)
// Odgovori so letnice ali null (potekel čas); točke izračunamo sami.
// ============================================================================
function scoreDailyAnswers(dateKey, answers) {
  const events = getDailyEventsForDateKey(dateKey);
  if (!Array.isArray(answers) || answers.length !== events.length) {
    throw new Error("Pričakovanih je natanko 5 odgovorov.");
  }
  const goal = goalYearFor(dateKey);
  const guesses = events.map((ev, i) => {
    const raw = answers[i];
    if (raw === null || raw === undefined) {
      return { eventId: ev.id, guessYear: null, actualYear: ev.year, diff: null, points: 0, tier: "tier-miss", emoji: "⏰", timedOut: true };
    }
    const guessYear = Number(raw);
    if (!Number.isInteger(guessYear) || guessYear < 1 || guessYear > goal) {
      throw new Error(`Letnica mora biti celo število med 1 in ${goal}.`);
    }
    const { points, tier, emoji } = calculateScore(guessYear, ev.year, ev.era, dateKey);
    return { eventId: ev.id, guessYear, actualYear: ev.year, diff: Math.abs(guessYear - ev.year), points, tier, emoji, timedOut: false };
  });
  const points = guesses.reduce((sum, g) => sum + g.points, 0);
  return {
    guesses,
    points,
    reachedYear: computeJourneyYearFromGuesses(guesses, goal),
    exactCount: guesses.filter((g) => !g.timedOut && g.diff === 0).length,
    emojis: guesses.map((g) => g.emoji).join("")
  };
}

// ZAHTEVNOST: vsak dogodek ima oceno 1–5 (difficulty v events.js);
// stopnja izziva je izračunana iz povprečja petih dogodkov.
const DIFFICULTY_LABELS = ["", "lahek", "zmeren", "srednje zahteven", "zahteven", "zelo zahteven"];
// Pričakovane točke na vprašanje glede na oceno dogodka (enotno točkovanje);
// umerjeno na ~725 dejanskih odgovorov igralcev (december 2026)
const EXPECTED_POINTS = [0, 460, 420, 310, 190, 115];

function challengeDifficulty(events) {
  const ds = events.map((e) => (e && e.difficulty >= 1 && e.difficulty <= 5 ? e.difficulty : 3));
  const avg = ds.reduce((a, b) => a + b, 0) / Math.max(1, ds.length);
  const level = avg <= 2.81 ? 1 : avg <= 3.01 ? 2 : avg <= 3.41 ? 3 : avg <= 3.61 ? 4 : 5;
  const expected = Math.round(ds.reduce((a, d) => a + EXPECTED_POINTS[d], 0) / 50) * 50;
  return { level, label: DIFFICULTY_LABELS[level], expected };
}

function difficultyStars(level) {
  return "★".repeat(level) + "☆".repeat(5 - level);
}

// Ocena 1–10 glede na pričakovani rezultat za ta vprašanja (pričakovano = 6,0)
function performanceRating(points, expected, max = 5000) {
  const r = points >= expected ? 6 + (4 * (points - expected)) / Math.max(1, max - expected) : 1 + (5 * points) / Math.max(1, expected);
  return Math.round(Math.max(1, Math.min(10, r)) * 10) / 10;
}

// Pretekle dnevne izzive je mogoče igrati le še nekaj dni (danes + zadnji 3 dnevi)
const PLAYABLE_PAST_DAYS = 1;

function shiftDateKeyBy(key, days) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function isDailyPlayable(dateKey, todayKey) {
  if (dateKey > todayKey || dateKey < formatDateKey(EPOCH_START)) return false;
  return dateKey >= shiftDateKeyBy(todayKey, -PLAYABLE_PAST_DAYS);
}

// Za strežnik (ES modul) tudi kot lastnost globalnega objekta
globalThis.CasolovCore = {
  PLAYABLE_PAST_DAYS,
  isDailyPlayable,
  shiftDateKeyBy,
  challengeDifficulty,
  difficultyStars,
  performanceRating,
  EPOCH_START,
  goalYearFor,
  formatDateKey,
  getDayNumberFromDateKey,
  getDayIndexFromDateKey,
  getDailyEventsForDateKey,
  calculateScore,
  computeJourneyYearFromGuesses,
  scoreDailyAnswers
};
