// ============================================================================
// ČASOLOV — IGRALNI POGON + ERALY.IO 60FPS ANIMIRANI ČASOPLOV (0 ➔ SEDANJOST)
// ============================================================================

const STORAGE_KEY = "letnica_si_state_v2";
const ROUND_TIME_LIMIT_MS = 25000; // 25 sekund na vprašanje

const state = {
  theme: "dark",
  view: "menu", // "menu" | "game" | "archive"
  mode: "daily", // "daily" | "freeplay"
  activeDateKey: null,
  activeDayNumber: 1,
  events: [],
  currentRound: 0, // 0..4
  guesses: [],
  roundSubmitted: false,
  freeplay: null, // { date, count } — odigrane proste igre na današnji dan
  practiceEra: null, // šolski način: vaja samo iz tega obdobja
  journeyYear: 0,

  // 25-sekundni odštevalnik
  timerInterval: null,
  roundDeadline: 0,

  // Trajni podatki v localStorage
  dailyHistory: {},
  streak: 0,
  lastCompletedDate: null,
  unlocked: [], // tipi odklenjenih mejnikov (zbirka)
  achievements: {}, // id dosežka -> čas odklepa
  freeplayTotal: 0, // vse odigrane proste igre
  seen: {} // id dogodka -> { d: najboljša razlika v letih (null = potekel čas), at: čas }
};

let gameScene = null;
let menuScene = null;

const audio = window.LetnicaAudio || null;
const canvasVisible = { menu: true, game: true };

function observeCanvasVisibility() {
  if (!("IntersectionObserver" in window)) return;
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      const key = en.target.id === "menu-preview-canvas" ? "menu" : "game";
      canvasVisible[key] = en.isIntersecting;
    });
  });
  ["menu-preview-canvas", "eraly-game-canvas"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) io.observe(el);
  });
}

// Platno riše le, ko je vidno (varčevanje z baterijo); med poletom vedno,
// sicer se pristanek in razkritje rezultata ne bi sprožila.
function startAnimationLoop() {
  function loop(now) {
    if (!document.hidden) {
      if (state.view === "menu" && menuScene && canvasVisible.menu) {
        menuScene.step(now);
      } else if (state.view === "game" && gameScene && (canvasVisible.game || gameScene.isFlying)) {
        gameScene.step(now);
      }
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}

// ============================================================================
// PROSTA IGRA: 1 igra na dan, brez dogodkov današnjega in naslednjih 30
// dnevnih izzivov (da prosta igra ne razkrije prihodnjih vprašanj)
// ============================================================================
const FREEPLAY_PER_DAY = 1;
const FREEPLAY_SPOILER_DAYS = 30;

function getFreeplayEvents() {
  const today = new Date();
  const reserved = new Set();
  for (let k = 0; k <= FREEPLAY_SPOILER_DAYS; k++) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + k);
    getDailyEventsForDateKey(formatDateKey(d)).forEach((e) => reserved.add(e.id));
  }
  const chosen = [];
  for (let eraId = 1; eraId <= 5; eraId++) {
    const pool = SLOVENIAN_EVENTS.filter((e) => e.era === eraId && !reserved.has(e.id));
    chosen.push(pool[Math.floor(Math.random() * pool.length)]);
  }
  // Obdobja v naključnem vrstnem redu
  for (let i = chosen.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [chosen[i], chosen[j]] = [chosen[j], chosen[i]];
  }
  return chosen;
}

function freeplayPlayedToday() {
  const todayKey = formatDateKey(new Date());
  return state.freeplay && state.freeplay.date === todayKey ? state.freeplay.count : 0;
}

function freeplayLeftToday() {
  if (isSupporterLocal()) return Infinity;
  return Math.max(0, FREEPLAY_PER_DAY - freeplayPlayedToday());
}

function renderFreeplayLimit() {
  const left = freeplayLeftToday();
  const pips = document.querySelectorAll("#freeplay-left .fp-pip");
  pips.forEach((pip, i) => pip.classList.toggle("used", i >= left));
  const text = document.getElementById("freeplay-left-text");
  const label = document.getElementById("freeplay-btn-label");
  const btn = document.getElementById("btn-menu-start-freeplay");
  const sumBtn = document.getElementById("btn-summary-play-more");
  const sumLabel = document.getElementById("summary-play-more-label");
  const cd = typeof formatCountdown === "function" ? formatCountdown() : "";
  const unlimited = left === Infinity;
  pips.forEach((pip) => (pip.hidden = unlimited));
  if (text) text.textContent = unlimited ? "⭐ neomejeno" : `${left} / ${FREEPLAY_PER_DAY} danes`;
  const fpSupport = document.getElementById("freeplay-support");
  if (fpSupport) fpSupport.hidden = !(left === 0 && supportAvailable());
  if (btn) {
    btn.disabled = left === 0;
    label.textContent = left === 0 ? `Nova igra čez ${cd}` : "Začni prosto igro";
  }
  if (sumBtn) {
    sumBtn.disabled = left === 0;
    sumLabel.textContent = left === 0 ? `Prosta igra odigrana · nova čez ${cd}` : unlimited ? "Nova prosta igra" : `Nova prosta igra (še ${left})`;
  }
}

function getRankTitleByYear(reachedYear) {
  if (isLanding(reachedYear)) return `👑 Časovni mojster (Timekeeper) — Priletel si v leto ${reachedYear}!`;
  if (reachedYear >= 1991) return "🇸🇮 Kapitan sodobne Slovenije";
  if (reachedYear >= 1848) return "🏛️ Navigator Pomladi narodov in moderne dobe";
  if (reachedYear >= 1550) return "📜 Kronist Trubarjeve in Valvasorjeve dobe";
  if (reachedYear >= 623) return "⚔️ Raziskovalec Karantanije in srednjega veka";
  return "🏺 Popotnik starega veka in Emone";
}

function slDays(n) {
  const m = Math.abs(n) % 100;
  if (m === 1) return "dan";
  if (m === 2) return "dneva";
  if (m === 3 || m === 4) return "dnevi";
  return "dni";
}

function formatYearsWord(n) {
  const absN = Math.abs(n);
  const mod100 = absN % 100;
  if (mod100 === 1) return "leto";
  if (mod100 === 2) return "leti";
  if (mod100 === 3 || mod100 === 4) return "leta";
  return "let";
}

// ============================================================================
// SHRANJEVANJE IN TEMA
// ============================================================================
function loadPersistedState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed.theme) state.theme = parsed.theme;
    if (parsed.dailyHistory) state.dailyHistory = parsed.dailyHistory;
    if (typeof parsed.streak === "number") state.streak = parsed.streak;
    if (parsed.lastCompletedDate) state.lastCompletedDate = parsed.lastCompletedDate;
    if (Array.isArray(parsed.unlocked)) state.unlocked = parsed.unlocked;
    if (parsed.freeplay && typeof parsed.freeplay.count === "number") state.freeplay = parsed.freeplay;
    if (parsed.achievements && typeof parsed.achievements === "object") state.achievements = parsed.achievements;
    if (typeof parsed.freeplayTotal === "number") state.freeplayTotal = parsed.freeplayTotal;
    if (parsed.seen && typeof parsed.seen === "object") state.seen = parsed.seen;
    pruneDailyHistory();
    backfillSeen();
  } catch (err) {
    console.warn("Napaka pri branju shranjenega stanja:", err);
  }
}

// Odstrani dneve pred prvim izzivom in rezultate, ki ne ustrezajo več dogodkom
// svojega dne (npr. po spremembi baze ali začetnega datuma).
function pruneDailyHistory() {
  const epochKey = formatDateKey(EPOCH_START);
  let changed = false;
  Object.keys(state.dailyHistory).forEach((key) => {
    const entry = state.dailyHistory[key];
    let valid = key >= epochKey && entry && Array.isArray(entry.guesses) && entry.guesses.length === 5;
    if (valid) {
      const ids = getDailyEventsForDateKey(key).map((e) => e.id);
      valid = entry.guesses.every((g) => ids.includes(g.eventId));
    }
    if (!valid) {
      delete state.dailyHistory[key];
      changed = true;
    } else if (key >= UNIFIED_SCORING_FROM) {
      const guesses = rescoreGuesses(key, entry.guesses);
      const score = guesses.reduce((sum, g) => sum + (g.points || 0), 0);
      if (score !== entry.score) {
        state.dailyHistory[key] = { ...entry, guesses, score, reachedYear: computeJourneyYearFromGuesses(guesses, goalYearFor(key)) };
        changed = true;
      }
    }
  });
  // Niz ohranja tudi odigrana naslovnica dneva (/naslovnice)
  if (state.lastCompletedDate && !state.dailyHistory[state.lastCompletedDate] && !playedNaslovnica(state.lastCompletedDate)) {
    state.lastCompletedDate = null;
    state.streak = 0;
    changed = true;
  }
  if (changed) savePersistedState();
}

function playedNaslovnica(dateKey) {
  const day = window.CasolovNaslovnice.read().days[dateKey];
  return !!day && typeof day.w === "boolean";
}

// Stran /naslovnice piše niz in temo v isto shrambo: ob vrnitvi (gumb Nazaj,
// drug zavihek) ju prevzamemo, da ju ta zavihek ne prepiše s starima.
function syncSharedState() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (!stored) return;
    if ((stored.lastCompletedDate || "") >= (state.lastCompletedDate || "") && typeof stored.streak === "number") {
      state.lastCompletedDate = stored.lastCompletedDate || null;
      state.streak = stored.streak;
    }
    if (stored.theme && stored.theme !== state.theme) {
      state.theme = stored.theme;
      applyTheme();
    }
    updateTopbarStreak();
    if (state.view === "menu") renderMenuDashboard();
  } catch {
    /* brez shrambe ni česa prevzeti */
  }
}

async function renderNaslovniceCollection() {
  const box = document.getElementById("collection-naslovnice");
  try {
    const pages = await (await fetch("/naslovnice/pages.json")).json();
    const { found } = window.CasolovNaslovnice.read();
    document.getElementById("collection-naslovnice-n").textContent = `${pages.filter((p) => found[p.id]).length} od ${pages.length} odkritih`;
    box.innerHTML = window.CasolovNaslovnice.cards(pages, found);
  } catch {
    document.getElementById("collection-naslovnice-n").textContent = "ni bilo mogoče naložiti";
  }
}

function savePersistedState() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        theme: state.theme,
        dailyHistory: state.dailyHistory,
        streak: state.streak,
        lastCompletedDate: state.lastCompletedDate,
        unlocked: state.unlocked,
        freeplay: state.freeplay,
        achievements: state.achievements,
        freeplayTotal: state.freeplayTotal,
        seen: state.seen
      })
    );
  } catch (err) {
    console.warn("Napaka pri shranjevanju stanja:", err);
  }
}

function applyTheme() {
  const icon = document.getElementById("theme-icon");
  if (state.theme === "light") {
    document.documentElement.setAttribute("data-theme", "light");
    icon.setAttribute("href", "#i-moon");
  } else {
    document.documentElement.removeAttribute("data-theme");
    icon.setAttribute("href", "#i-sun");
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", state.theme === "light" ? "#efe7d8" : "#070b16");
}

function updateTopbarStreak() {
  document.getElementById("streak-val").textContent = state.streak;
}

// ============================================================================
// UPRAVLJANJE POGLEDOV (VSTOPNI MENI, IGRA, ARHIV)
// ============================================================================
function cancelFinaleSilently() {
  if (!finale.active) return;
  finale.active = false;
  finale.done = null;
  finale.timers.forEach(clearTimeout);
  finale.timers = [];
  document.getElementById("finale-strip").classList.remove("visible");
}

function showMenuView() {
  stopRoundTimer();
  document.querySelectorAll(".first-intro").forEach((el) => el.remove());
  document.getElementById("active-round-area")?.classList.remove("intro-pending");
  cancelFinaleSilently();
  state.view = "menu";
  document.body.dataset.era = "0";

  document.getElementById("menu-view").classList.add("visible");
  document.getElementById("game-view").classList.remove("visible");
  document.getElementById("archive-view").classList.remove("visible");
  document.getElementById("rooms-view").classList.remove("visible");

  renderMenuDashboard();
}

// Cilj trenutne igre (ali današnjega dne v meniju); prepiše tudi vsa besedila
function setGoalYear(dateKey = formatDateKey(new Date())) {
  goalYear = goalYearFor(dateKey);
  document.querySelectorAll("[data-goal]").forEach((el) => (el.textContent = String(goalYear)));
}

function renderMenuDashboard() {
  setGoalYear();
  const entries = Object.values(state.dailyHistory);
  const played = entries.length;
  const bestYear =
    played > 0 ? Math.max(...entries.map((e) => e.reachedYear || 0)) : 0;

  document.getElementById("menu-best-year").textContent = `Leto ${bestYear}`;
  document.getElementById("menu-streak-val").textContent = `${state.streak} ${slDays(state.streak)}`;
  document.getElementById("menu-played-val").textContent = `${played}`;

  const todayKey = formatDateKey(new Date());
  const todayDayNum = getDayNumberFromDateKey(todayKey);
  const savedToday = state.dailyHistory[todayKey];

  window.CasolovNaslovnice.gameCards(!!savedToday);

  const statusTag = document.getElementById("menu-daily-status-tag");
  const titleEl = document.getElementById("menu-daily-title");
  renderReminderCard();

  if (savedToday) {
    statusTag.textContent = `IZZIV #${todayDayNum} · ODIGRANO · LETO ${savedToday.reachedYear}`;
    titleEl.textContent = "Poglej današnji polet";
  } else {
    const diff = challengeDifficulty(getDailyEventsForDateKey(todayKey));
    statusTag.textContent = `IZZIV #${todayDayNum} · ${formatSlovenianDate(todayKey)} · ZAHTEVNOST ${difficultyStars(diff.level)}`;
    statusTag.title = `Zahtevnost: ${diff.level}/5 (${diff.label})`;
    titleEl.textContent = "Igraj dnevni izziv";
  }
}

function showArchiveView() {
  stopRoundTimer();
  cancelFinaleSilently();
  state.view = "archive";
  document.body.dataset.era = "0";

  document.getElementById("menu-view").classList.remove("visible");
  document.getElementById("game-view").classList.remove("visible");
  document.getElementById("rooms-view").classList.remove("visible");
  document.getElementById("archive-view").classList.add("visible");

  renderArchiveGrid();
}

function showGameView() {
  state.view = "game";
  document.getElementById("menu-view").classList.remove("visible");
  document.getElementById("archive-view").classList.remove("visible");
  document.getElementById("rooms-view").classList.remove("visible");
  document.getElementById("game-view").classList.add("visible");
}

// ============================================================================
// ZAGON DNEVNEGA IZZIVA IN PROSTE IGRE
// ============================================================================
// ============================================================================
// NADALJEVANJE DNEVNEGA IZZIVA: osvežitev strani ne začne izziva znova
// ============================================================================
const DAILY_PROGRESS_KEY = "casolov_daily_progress";

function readDailyProgress() {
  try {
    const p = JSON.parse(localStorage.getItem(DAILY_PROGRESS_KEY) || "null");
    if (p && p.dateKey && Array.isArray(p.guesses)) p.guesses = rescoreGuesses(p.dateKey, p.guesses);
    return p;
  } catch {
    return null;
  }
}

// Ponovno točkuje shranjene odgovore po pravilu, ki velja za ta dan
// (npr. ko se enotno točkovanje začne že na dan, ki je bil delno odigran).
function rescoreGuesses(dateKey, guesses) {
  const events = getDailyEventsForDateKey(dateKey);
  const out = [];
  guesses.forEach((g) => {
    const ev = events.find((e) => e.id === g.eventId);
    let ng = { ...g };
    if (ev && !g.timedOut && Number.isInteger(g.guessYear)) {
      const { points, tier, emoji } = calculateScore(g.guessYear, ev.year, ev.era, dateKey);
      ng = { ...ng, points, tier, emoji };
    }
    const before = computeJourneyYearFromGuesses(out, goalYearFor(dateKey));
    const after = computeJourneyYearFromGuesses([...out, ng], goalYearFor(dateKey));
    ng.targetYearAfter = after;
    ng.yearGain = Math.max(0, after - before);
    out.push(ng);
  });
  return out;
}

function saveDailyProgress(roundStartedAt) {
  try {
    const prev = readDailyProgress();
    const sameRound = prev && prev.dateKey === state.activeDateKey && prev.round === state.currentRound;
    localStorage.setItem(
      DAILY_PROGRESS_KEY,
      JSON.stringify({
        dateKey: state.activeDateKey,
        round: state.currentRound,
        roundStartedAt: roundStartedAt ?? (sameRound ? prev.roundStartedAt : Date.now()),
        guesses: state.guesses
      })
    );
  } catch {
    /* zasebni način: nadaljevanje ni mogoče */
  }
}

function clearDailyProgress() {
  try {
    localStorage.removeItem(DAILY_PROGRESS_KEY);
  } catch {
    /* ni pomembno */
  }
}

function startDailyGame(dateKey = formatDateKey(new Date())) {
  stopRoundTimer();
  cancelFinaleSilently();
  state.mode = "daily";
  state.practiceEra = null;
  state.activeDateKey = dateKey;
  setGoalYear(dateKey);
  state.activeDayNumber = getDayNumberFromDateKey(dateKey);
  state.events = getDailyEventsForDateKey(dateKey);

  const saved = state.dailyHistory[dateKey];
  const progress0 = readDailyProgress();
  const inProgress = !!(progress0 && progress0.dateKey === dateKey);
  if (!saved && !inProgress && !canPlayDay(dateKey, formatDateKey(new Date()))) {
    showToast("Ta izziv je zaklenjen. Zamujen izziv lahko odigraš le še naslednji dan.");
    showArchiveView();
    if (supportAvailable()) openSupportModal();
    return;
  }
  if (saved && Array.isArray(saved.guesses) && saved.guesses.length === 5) {
    state.guesses = saved.guesses;
    state.currentRound = 4;
    state.roundSubmitted = true;
    state.journeyYear = saved.reachedYear ?? computeJourneyYearFromGuesses(saved.guesses, goalYear);

    showGameView();
    if (gameScene) {
      gameScene.setInstantYear(state.journeyYear, isLanding(state.journeyYear));
    }
    updateHud();
    renderSummary();
    if (window.CasolovRooms) window.CasolovRooms.onDailyFinished(dateKey, state.guesses);
    return;
  }

  // Začet, a ne končan izziv tega dne: nadaljuj, kjer je igralec ostal
  const progress = readDailyProgress();
  const ids = state.events.map((e) => e.id);
  if (
    progress &&
    progress.dateKey === dateKey &&
    Array.isArray(progress.guesses) &&
    progress.guesses.length < 5 &&
    progress.guesses.every((g, i) => g && g.eventId === ids[i])
  ) {
    state.guesses = progress.guesses;
    const last = state.guesses[state.guesses.length - 1];
    state.journeyYear = last && typeof last.targetYearAfter === "number" ? last.targetYearAfter : 0;
    state.currentRound = state.guesses.length;
    state.roundSubmitted = false;
    showGameView();
    if (gameScene) gameScene.setInstantYear(state.journeyYear, false);
    updateHud();
    // Isto vprašanje kot pred osvežitvijo: ura teče naprej od takrat
    const sameRound = progress.round === state.currentRound && typeof progress.roundStartedAt === "number";
    renderCurrentRound(sameRound ? progress.roundStartedAt : null);
    if (state.guesses.length > 0 || sameRound) showToast(`<span class="toast-k">Nadaljuješ izziv</span><strong>Vprašanje ${state.currentRound + 1} / 5</strong>`);
    return;
  }

  state.currentRound = 0;
  state.guesses = [];
  state.roundSubmitted = false;
  state.journeyYear = 0;

  showGameView();
  if (gameScene) gameScene.setInstantYear(0, false);
  updateHud();
  renderCurrentRound();
}

// Šolski način: 5 naključnih dogodkov iz enega obdobja (brez prihodnjih dnevnih)
function startPracticeGame(eraId) {
  stopRoundTimer();
  cancelFinaleSilently();
  const today = new Date();
  const reserved = new Set();
  for (let k = 0; k <= FREEPLAY_SPOILER_DAYS; k++) {
    getDailyEventsForDateKey(formatDateKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() + k))).forEach((e) => reserved.add(e.id));
  }
  const pool = SLOVENIAN_EVENTS.filter((e) => e.era === eraId && !reserved.has(e.id));
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  state.mode = "freeplay";
  state.practiceEra = eraId;
  state.activeDateKey = null;
  setGoalYear();
  state.events = pool.slice(0, 5);
  state.currentRound = 0;
  state.guesses = [];
  state.roundSubmitted = false;
  state.journeyYear = 0;
  showGameView();
  if (gameScene) gameScene.setInstantYear(0, false);
  updateHud();
  renderCurrentRound();
}

function enableSchoolMode() {
  window.CASOLOV_OWNER = true;
  const panel = document.getElementById("school-panel");
  if (!panel) return;
  panel.hidden = false;
  document.getElementById("school-eras").innerHTML = SLOVENIAN_ERAS.map(
    (e) => `<button type="button" class="school-era" data-era="${e.id}"><b>${e.code}.</b> ${e.name}<span>${e.rangeText}</span></button>`
  ).join("");
  panel.querySelectorAll(".school-era").forEach((b) => b.addEventListener("click", () => startPracticeGame(Number(b.dataset.era))));
  const noAds = document.getElementById("school-noads");
  let on = false;
  try {
    on = localStorage.getItem("casolov_school_noads") === "1";
  } catch {
    /* */
  }
  noAds.checked = on;
  if (on && window.CasolovAds) window.CasolovAds.suppress(true);
  noAds.addEventListener("change", () => {
    try {
      localStorage.setItem("casolov_school_noads", noAds.checked ? "1" : "0");
    } catch {
      /* */
    }
    if (window.CasolovAds) window.CasolovAds.suppress(noAds.checked);
  });
}

function startFreeplayGame() {
  if (freeplayLeftToday() === 0) {
    renderFreeplayLimit();
    return;
  }
  const todayKey = formatDateKey(new Date());
  state.freeplay = { date: todayKey, count: freeplayPlayedToday() + 1 };
  savePersistedState();
  renderFreeplayLimit();
  stopRoundTimer();
  cancelFinaleSilently();
  state.mode = "freeplay";
  state.practiceEra = null;
  state.activeDateKey = null;
  setGoalYear();
  state.events = getFreeplayEvents();
  state.currentRound = 0;
  state.guesses = [];
  state.roundSubmitted = false;
  state.journeyYear = 0;

  showGameView();
  if (gameScene) gameScene.setInstantYear(0, false);
  updateHud();
  renderCurrentRound();
}

// ============================================================================
// 25-SEKUNDNI ODŠTEVALNIK ZA VSAKO VPRAŠANJE
// ============================================================================
function stopRoundTimer() {
  if (state.timerInterval) {
    clearInterval(state.timerInterval);
    state.timerInterval = null;
  }
  if (gameScene) gameScene.tension = 0;
  const timerCard = document.getElementById("timer-bar-card");
  if (timerCard) timerCard.classList.remove("tense");
}

function startRoundTimer(remainingAtStart = ROUND_TIME_LIMIT_MS) {
  stopRoundTimer();

  const timerCard = document.getElementById("timer-bar-card");
  const displayEl = document.getElementById("timer-display");
  const fillEl = document.getElementById("timer-progress-fill");

  timerCard.style.display = "";
  displayEl.className = "timer-Display";
  fillEl.className = "timer-progress-fill";
  displayEl.textContent = `${(ROUND_TIME_LIMIT_MS / 1000).toFixed(1)} s`;
  fillEl.style.width = "100%";

  state.roundDeadline = performance.now() + remainingAtStart;
  let lastTickSecond = null;

  state.timerInterval = setInterval(() => {
    const remainingMs = Math.max(0, state.roundDeadline - performance.now());
    const remainingSec = (remainingMs / 1000).toFixed(1);
    const pct = (remainingMs / ROUND_TIME_LIMIT_MS) * 100;

    displayEl.textContent = `${remainingSec} s`;
    fillEl.style.width = `${pct}%`;

    // Zadnjih 5 sekund: tiktakanje, zadnje 4 sekunde še rdeč utrip neba
    const wholeSec = Math.ceil(remainingMs / 1000);
    if (wholeSec <= 5 && wholeSec > 0 && wholeSec !== lastTickSecond) {
      lastTickSecond = wholeSec;
      if (audio) audio.tick(wholeSec <= 3);
    }
    if (gameScene) gameScene.tension = remainingMs <= 4000 ? Math.min(1, (4000 - remainingMs) / 4000 + 0.25) : 0;
    timerCard.classList.toggle("tense", remainingMs <= 4000);

    if (remainingMs <= 4000) {
      displayEl.className = "timer-Display danger";
      fillEl.className = "timer-progress-fill danger";
    } else if (remainingMs <= 8000) {
      displayEl.className = "timer-Display warn";
      fillEl.className = "timer-progress-fill warn";
    }

    if (remainingMs <= 0) {
      stopRoundTimer();
      handleRoundTimeout();
    }
  }, 50);
}

// ============================================================================
// IZRIS HUD IN TRENUTNEGA VPRAŠANJA
// ============================================================================
function restartAnimation(el, className) {
  if (!el) return;
  el.classList.remove(className);
  void el.offsetWidth;
  el.classList.add(className);
}

function animateNumber(el, from, to, duration, format) {
  if (!el) return;
  const fmt = format || ((v) => `${v}`);
  if (PREFERS_REDUCED_MOTION || duration <= 0) {
    el.textContent = fmt(to);
    return;
  }
  const token = (el._animToken = (el._animToken || 0) + 1);
  const t0 = performance.now();
  const tick = (now) => {
    if (el._animToken !== token) return;
    const p = Math.min(1, (now - t0) / duration);
    const e = 1 - Math.pow(1 - p, 3);
    el.textContent = fmt(Math.round(from + (to - from) * e));
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function updateHud(popIndex = -1) {
  const modeLabel = document.getElementById("hud-mode-label");
  if (state.mode === "daily") {
    modeLabel.textContent = `Dnevni #${state.activeDayNumber}`;
  } else {
    modeLabel.textContent = "Prosta igra";
  }

  const dotsContainer = document.getElementById("round-dots");
  dotsContainer.innerHTML = "";

  for (let i = 0; i < 5; i++) {
    const dot = document.createElement("div");
    dot.className = "round-dot";
    dot.textContent = i + 1;
    const g = state.guesses[i];
    dot.setAttribute(
      "aria-label",
      g ? `Krog ${i + 1}: ${g.timedOut ? "čas je potekel" : g.diff === 0 ? "zadetek v nulo" : "odstopanje " + g.diff}` : i === state.currentRound ? `Krog ${i + 1}: trenutni` : `Krog ${i + 1}`
    );

    if (state.guesses[i]) {
      dot.classList.add(state.guesses[i].tier);
      if (i === popIndex) dot.classList.add("pop");
    } else if (i === state.currentRound) {
      dot.classList.add("current");
    }
    dotsContainer.appendChild(dot);
  }
}

function renderCurrentRound(resumeStartedAt = null) {
  const ev = state.events[state.currentRound];

  document.getElementById("eraly-stage-card").classList.remove("golden-flight", "stall-flight");
  document.getElementById("active-round-area").style.display = "";
  restartAnimation(document.getElementById("question-event-card"), "card-enter");
  restartAnimation(document.getElementById("guess-panel"), "card-enter");
  document.getElementById("summary-panel").classList.remove("visible");

  // Barva obdobja bi izdala odgovor: med vprašanjem je ozadje nevtralno
  document.body.dataset.era = "0";
  document.getElementById("event-category-badge").textContent = ev.category;
  document.getElementById("event-region-badge").textContent = ev.region;
  document.getElementById("round-counter-badge").textContent = `Vprašanje ${state.currentRound + 1} / 5`;

  document.getElementById("event-title").textContent = ev.title;
  document.getElementById("event-prompt").textContent = ev.prompt;

  const yearInput = document.getElementById("year-input");
  yearInput.value = "";
  yearInput.classList.remove("filled", "outside");
  configureSlider();

  document.getElementById("guess-panel").style.display = "";
  document.getElementById("round-result").classList.remove("visible", "in-flight", "revealed");
  document.getElementById("event-explanation").hidden = true;

  const begin = () => {
    // Dnevni izziv: zapomni si, kdaj se je vprašanje začelo (osvežitev strani ne ponastavi ure)
    const startedAt = resumeStartedAt ?? Date.now();
    if (state.mode === "daily") saveDailyProgress(startedAt);
    const remaining = ROUND_TIME_LIMIT_MS - (Date.now() - startedAt);
    if (remaining <= 0) {
      startRoundTimer(0);
    } else {
      startRoundTimer(remaining);
    }

    // Na telefonih tipkovnice ne odpremo sami — drsnik in gumbi so dovolj
    if (!IS_TOUCH) {
      setTimeout(() => {
        yearInput.focus({ preventScroll: true });
      }, 40);
    }
  };

  if (state.currentRound === 0 && resumeStartedAt == null && needsFirstIntro()) {
    showFirstIntro(begin);
  } else {
    begin();
  }
}

// Prvi obisk: pred prvim vprašanjem kratko navodilo, ura stoji, dokler ne tapneš »Začni«
const INTRO_SEEN_KEY = "casolov_intro_seen";

function needsFirstIntro() {
  try {
    if (localStorage.getItem(INTRO_SEEN_KEY)) return false;
  } catch {
    return false;
  }
  if (Object.keys(state.dailyHistory || {}).length) {
    markIntroSeen();
    return false;
  }
  return true;
}

function markIntroSeen() {
  try {
    localStorage.setItem(INTRO_SEEN_KEY, "1");
  } catch {
    /* ni pomembno */
  }
}

function showFirstIntro(onStart) {
  const stopTimerCard = document.getElementById("timer-bar-card");
  const displayEl = document.getElementById("timer-display");
  const fillEl = document.getElementById("timer-progress-fill");
  stopRoundTimer();
  if (stopTimerCard) stopTimerCard.style.display = "";
  if (displayEl) displayEl.textContent = `${(ROUND_TIME_LIMIT_MS / 1000).toFixed(1)} s`;
  if (fillEl) fillEl.style.width = "100%";

  document.querySelectorAll(".first-intro").forEach((el) => el.remove());
  const area = document.getElementById("active-round-area");
  area.classList.add("intro-pending");
  const box = document.createElement("div");
  box.className = "first-intro";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-labelledby", "first-intro-title");
  box.innerHTML = `
    <div class="first-intro-card">
      <b id="first-intro-title">Kako igraš</b>
      <ol>
        <li><span>1</span><p>Preberi dogodek iz slovenske zgodovine.</p></li>
        <li><span>2</span><p><b>Vpiši letnico</b> ali jo nastavi z <b>drsnikom</b>.</p></li>
        <li><span>3</span><p>Bližje kot si, več točk in dlje poletiš. Za vsako vprašanje imaš ${Math.round(ROUND_TIME_LIMIT_MS / 1000)} sekund.</p></li>
      </ol>
      <button type="button" class="first-intro-go">Začni ▸</button>
    </div>`;
  document.body.appendChild(box);
  const go = box.querySelector(".first-intro-go");
  go.focus({ preventScroll: true });
  go.addEventListener("click", () => {
    markIntroSeen();
    box.remove();
    area.classList.remove("intro-pending");
    onStart();
  });
}

// ============================================================================
// DRSNIK ZA LETNICO: razpon obdobja vprašanja, lebdeča letnica nad ročico
// ============================================================================
const IS_TOUCH = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
if (IS_TOUCH) document.documentElement.classList.add("touch");

// Drsnik pokriva celoten razpon od leta 1 do cilja, a ne enakomerno: novejša leta dobijo
// več prostora, da je drsnik natančen tudi za 20. in 21. stoletje.
// [od leta, do leta, od položaja, do položaja] — položaj 0–1000
const sliderSegments = () => [
  [1, 1500, 0, 300],
  [1500, 1900, 300, 650],
  [1900, goalYear, 650, 1000]
];
const sliderTicks = () => [1, 1000, 1600, 1900, 1950, goalYear];

// Vaja po obdobju (šolski način): drsnik je linearen po razponu obdobja
function practiceRange() {
  if (!state.practiceEra) return null;
  const era = SLOVENIAN_ERAS.find((e) => e.id === state.practiceEra);
  return era ? [era.minYear, era.maxYear] : null;
}

function yearToPos(year) {
  const pr = practiceRange();
  if (pr) return ((Math.max(pr[0], Math.min(pr[1], year)) - pr[0]) / (pr[1] - pr[0])) * 1000;
  const y = Math.max(1, Math.min(goalYear, year));
  for (const [y0, y1, p0, p1] of sliderSegments()) {
    if (y <= y1) return p0 + ((y - y0) / (y1 - y0)) * (p1 - p0);
  }
  return 1000;
}

function posToYear(pos) {
  const p = Math.max(0, Math.min(1000, Number(pos)));
  const pr = practiceRange();
  if (pr) return Math.round(pr[0] + (p / 1000) * (pr[1] - pr[0]));
  for (const [y0, y1, p0, p1] of sliderSegments()) {
    if (p <= p1) return Math.round(y0 + ((p - p0) / (p1 - p0)) * (y1 - y0));
  }
  return goalYear;
}

function configureSlider() {
  const slider = document.getElementById("timeline-slider");
  slider.min = 0;
  slider.max = 1000;
  slider.step = "any";
  slider.value = 500;
  const pr = practiceRange();
  let ticks = sliderTicks();
  if (pr) {
    const span = pr[1] - pr[0];
    const step = [10, 20, 25, 50, 100, 200, 250, 500].find((st) => span / st <= 5) || 500;
    ticks = [pr[0]];
    for (let y = Math.ceil((pr[0] + 1) / step) * step; y < pr[1]; y += step) if (y - ticks[ticks.length - 1] >= step * 0.6 && pr[1] - y >= step * 0.6) ticks.push(y);
    ticks.push(pr[1]);
  }
  document.getElementById("timeline-ticks").innerHTML = ticks.map(
    (y) => `<span data-year="${y}" style="left: ${yearToPos(y) / 10}%">${y}</span>`
  ).join("");
  updateSliderBubble();
}

function updateSliderBubble() {
  const slider = document.getElementById("timeline-slider");
  const input = document.getElementById("year-input");
  if (!slider || !input) return;
  const typed = parseInt(input.value, 10);
  const hasValue = !isNaN(typed);
  const pos = hasValue ? yearToPos(typed) : Number(slider.value);
  slider.style.setProperty("--fill", `${pos / 10}%`);
  slider.classList.toggle("untouched", !hasValue);
  input.classList.toggle("outside", hasValue && (typed < 1 || typed > goalYear));
  input.classList.toggle("filled", hasValue);
  slider.setAttribute("aria-valuetext", `Leto ${hasValue ? typed : posToYear(slider.value)}`);
}

// Natančen drsnik: tap na progo skoči tja, vlečenje pa je relativno in odvisno
// od hitrosti — počasen premik prsta premakne letnico le malo, hiter pa daleč.
const THUMB_HALF = 15;

function setupFineSlider(slider) {
  const hit = document.getElementById("timeline-hit");
  if (!hit) return;
  let drag = null;

  const geom = () => {
    const r = slider.getBoundingClientRect();
    return { left: r.left + THUMB_HALF, width: Math.max(1, r.width - THUMB_HALF * 2) };
  };
  const apply = (pos) => {
    const p = Math.max(0, Math.min(1000, pos));
    slider.value = String(p);
    slider.dispatchEvent(new Event("input", { bubbles: true }));
    return p;
  };

  hit.addEventListener("pointerdown", (e) => {
    if (state.roundSubmitted || (e.pointerType === "mouse" && e.button !== 0)) return;
    const g = geom();
    let pos = Number(slider.value);
    const untouched = slider.classList.contains("untouched");
    const thumbX = g.left + (pos / 1000) * g.width;
    // Tap/klik daleč od ročice: skoči tja (kot običajen drsnik)
    if (untouched || Math.abs(e.clientX - thumbX) > 26) pos = apply(((e.clientX - g.left) / g.width) * 1000);
    else apply(pos);
    drag = { id: e.pointerId, x: e.clientX, t: e.timeStamp, pos };
    try {
      hit.setPointerCapture(e.pointerId);
    } catch {
      /* ni pomembno */
    }
    slider.classList.add("dragging");
  });

  hit.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    const dt = Math.max(1, e.timeStamp - drag.t);
    const v = Math.abs(dx) / dt; // px/ms
    const factor = v <= 0.12 ? 0.18 : v >= 1.1 ? 1 : 0.18 + (0.82 * (v - 0.12)) / 0.98;
    drag.pos = apply(drag.pos + (dx / geom().width) * 1000 * factor);
    drag.x = e.clientX;
    drag.t = e.timeStamp;
  });

  const end = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    slider.classList.remove("dragging");
    slider.dispatchEvent(new Event("change", { bubbles: true }));
  };
  hit.addEventListener("pointerup", end);
  hit.addEventListener("pointercancel", end);
}

// Premik letnice za korak (tipkovnica, kolesce): ostane v razponu od 1 do cilja
function nudgeYear(step) {
  const yearInput = document.getElementById("year-input");
  const slider = document.getElementById("timeline-slider");
  const curr = parseInt(yearInput.value, 10);
  // Prazno polje: najprej pokaži leto, na katerem trenutno stoji drsnik
  const next = isNaN(curr) ? posToYear(slider.value) : Math.max(1, Math.min(goalYear, curr + step));
  yearInput.value = String(next);
  slider.value = yearToPos(next);
  updateSliderBubble();
}

// ============================================================================
// ODDAJA ODGOVORA ALI POTEK 20 SEKUND + POLET ČASOPLOVA
// ============================================================================
function handleRoundTimeout() {
  if (state.roundSubmitted) return;
  state.roundSubmitted = true;

  const ev = state.events[state.currentRound];
  const prevYear = state.journeyYear;
  if (audio) audio.timeout();

  const guessRecord = {
    eventId: ev.id,
    title: ev.title,
    guessYear: null,
    actualYear: ev.year,
    diff: null,
    points: 0,
    yearGain: 0,
    targetYearAfter: prevYear,
    timedOut: true,
    tier: "tier-miss",
    emoji: "⏰"
  };

  state.guesses.push(guessRecord);
  if (state.mode === "daily") saveDailyProgress();
  presentRoundOutcome(guessRecord, ev, prevYear, prevYear);
}

function submitCurrentGuess() {
  if (state.roundSubmitted) return;

  const yearInput = document.getElementById("year-input");
  const rawVal = parseInt(yearInput.value, 10);

  if (isNaN(rawVal) || rawVal < 1 || rawVal > goalYear) {
    yearInput.focus();
    yearInput.style.borderColor = "var(--red)";
    restartAnimation(yearInput, "shake");
    if (audio) audio.error();
    setTimeout(() => {
      yearInput.style.borderColor = "";
    }, 600);
    return;
  }

  stopRoundTimer();
  state.roundSubmitted = true;

  const ev = state.events[state.currentRound];
  const diff = Math.abs(rawVal - ev.year);
  const { points, tier, emoji } = calculateScore(rawVal, ev.year, ev.era, state.mode === "daily" ? state.activeDateKey : null);

  const prevYear = state.journeyYear;
  const tempGuesses = [...state.guesses, { points, diff, timedOut: false }];
  const newJourneyYear = computeJourneyYearFromGuesses(tempGuesses, goalYear);
  const yearGain = Math.max(0, newJourneyYear - prevYear);

  state.journeyYear = newJourneyYear;

  const guessRecord = {
    eventId: ev.id,
    title: ev.title,
    guessYear: rawVal,
    actualYear: ev.year,
    diff,
    points,
    yearGain,
    targetYearAfter: newJourneyYear,
    timedOut: false,
    tier,
    emoji
  };

  state.guesses.push(guessRecord);
  if (state.mode === "daily") saveDailyProgress();
  presentRoundOutcome(guessRecord, ev, prevYear, newJourneyYear);
}

function presentRoundOutcome(guessRecord, ev, prevYear, newJourneyYear) {
  document.getElementById("timer-bar-card").style.display = "none";
  document.getElementById("guess-panel").style.display = "none";

  const roundIdx = state.guesses.length - 1;
  const isExact = !guessRecord.timedOut && guessRecord.diff === 0;

  // 1) Rezultat se pripravi, a ostane skrit, dokler časoplov ne pristane
  const resPanel = document.getElementById("round-result");
  resPanel.classList.remove("revealed");
  resPanel.classList.add("visible", "in-flight");
  resPanel.dataset.tier = guessRecord.timedOut ? "tier-timeout" : guessRecord.tier;

  const jsbIcon = document.getElementById("jsb-icon");
  const jsbTitle = document.getElementById("jsb-title");
  const jsbSub = document.getElementById("jsb-sub");
  jsbIcon.textContent = guessRecord.timedOut ? "⏰" : "🛸";
  jsbTitle.textContent = guessRecord.timedOut ? "Motor časoplova pokašljuje…" : "Časoplov je na poti skozi stoletja…";
  jsbSub.textContent = "Klikni na nebo ali pritisni Enter za preskok animacije";

  // 2) Če je oder izven zaslona (mobilni telefon), ga pripelji v pogled
  const stage = document.getElementById("eraly-stage-card");
  const stageTop = stage.getBoundingClientRect().top;
  if (stageTop < 50 || stageTop > window.innerHeight * 0.5) {
    const topbarH = document.querySelector(".topbar")?.offsetHeight || 0;
    window.scrollTo({
      top: window.scrollY + stageTop - topbarH - 10,
      behavior: PREFERS_REDUCED_MOTION ? "auto" : "smooth"
    });
  }

  // 3) Sproži kinematografski polet; ob pristanku razkrij rezultat
  const reveal = () => revealRoundResult(guessRecord, ev, prevYear, newJourneyYear, roundIdx);
  if (gameScene) {
    gameScene.triggerFlight(
      prevYear,
      newJourneyYear,
      { isExact, isTimeout: guessRecord.timedOut },
      reveal
    );
  } else {
    reveal();
  }
}

// Ocena po pristanku: koliko let si zgrešil, v katero smer in kako blizu je to
// (meje so enake kot pri točkah, zato upoštevajo obdobje)
function verdictFor(g) {
  if (g.timedOut) return { cls: "v-timeout", tag: "⏰ Čas je potekel", bars: 0 };
  if (g.diff === 0) return { cls: "v-gold", tag: "🎯 Zadetek v nulo!", bars: 4 };
  if (g.tier === "tier-great") return { cls: "v-hot", tag: "🔥 Vroče!", bars: 3 };
  if (g.tier === "tier-good") return { cls: "v-warm", tag: "🌤️ Toplo", bars: 2 };
  if (g.tier === "tier-ok") return { cls: "v-far", tag: "🌥️ Daleč", bars: 1 };
  return { cls: "v-cold", tag: "❄️ Zelo daleč", bars: 0 };
}

function showVerdict(g, ev) {
  const box = document.getElementById("verdict");
  if (!box) return;
  const v = verdictFor(g);
  box.className = `verdict ${v.cls}`;
  void box.offsetWidth; // ponovno sproži animacijo
  box.classList.add("show");
  document.getElementById("v-tag").textContent = v.tag;

  const num = document.getElementById("v-num");
  const unit = document.getElementById("v-unit");
  const dir = document.getElementById("v-dir");
  if (g.timedOut) {
    num.textContent = "–";
    unit.textContent = "";
    dir.textContent = "Ni odgovora · 0 točk";
  } else {
    // Število let se na hitro odšteje do končne vrednosti
    const from = Math.min(goalYear - 1, g.diff * 3 + 25);
    animateNumber(num, from, g.diff, 750, (n) => {
      unit.textContent = formatYearsWord(n);
      return String(n);
    });
    dir.textContent = g.diff === 0 ? "Točno na leto" : g.guessYear < ev.year ? "prezgodaj" : "prepozno";
  }

  // Črtice merilnika se prižgejo ena za drugo
  box.querySelectorAll(".v-meter i").forEach((bar, i) => {
    bar.classList.remove("on");
    if (i < v.bars) setTimeout(() => bar.classList.add("on"), 250 + i * 160);
  });

  document.getElementById("v-guess").textContent = g.timedOut ? "—" : g.guessYear;
  document.getElementById("v-actual").textContent = ev.year;
  document.getElementById("v-fly").textContent = `+${g.yearGain} ${formatYearsWord(g.yearGain)}`;
  document.getElementById("v-points").textContent = g.points;
}

function revealRoundResult(guessRecord, ev, prevYear, newJourneyYear, roundIdx) {
  const resPanel = document.getElementById("round-result");
  if (!resPanel.classList.contains("in-flight")) return;

  updateHud(roundIdx);

  const jsbIcon = document.getElementById("jsb-icon");
  const jsbTitle = document.getElementById("jsb-title");
  const jsbSub = document.getElementById("jsb-sub");

  if (guessRecord.timedOut) {
    jsbIcon.textContent = "⏰";
    jsbTitle.textContent = "Čas (25 s) je potekel — motor časoplova je ugasnil!";
    jsbSub.textContent = `Časoplov ostaja v letu ${newJourneyYear} (+0 let premika · 0 točk)`;
  } else if (guessRecord.diff === 0) {
    jsbIcon.textContent = "⚡";
    jsbTitle.textContent = "ZLATI POLET! Zadel si točno letnico brez odstopanja!";
    jsbSub.textContent = `Nebo se je obarvalo zlato: Leto ${prevYear} ➔ Leto ${newJourneyYear} (+${guessRecord.yearGain} ${formatYearsWord(guessRecord.yearGain)})`;
  } else if (guessRecord.yearGain > 0) {
    jsbIcon.textContent = "🛸";
    jsbTitle.textContent = `Časoplov je poletel za +${guessRecord.yearGain} ${formatYearsWord(guessRecord.yearGain)} v prihodnost!`;
    jsbSub.textContent = `Leto ${prevYear} ➔ Leto ${newJourneyYear} (do leta ${goalYear} manjka še ${goalYear - newJourneyYear} let)`;
  } else {
    jsbIcon.textContent = "💨";
    jsbTitle.textContent = "Preveliko odstopanje — časoplov je obmiroval";
    jsbSub.textContent = `Ostajaš v letu ${newJourneyYear} (+0 let premika)`;
  }

  showVerdict(guessRecord, ev);

  const userYearEl = document.getElementById("res-user-year");
  const actualYearEl = document.getElementById("res-actual-year");
  const pointsEl = document.getElementById("res-points");

  if (guessRecord.timedOut) {
    userYearEl.textContent = "Brez odgovora";
  } else {
    animateNumber(userYearEl, Math.max(1, guessRecord.guessYear - 120), guessRecord.guessYear, 650);
  }
  animateNumber(actualYearEl, Math.max(1, ev.year - 120), ev.year, 800);
  pointsEl.textContent = `+0 let (0 tč)`;
  setTimeout(() => {
    animateNumber(pointsEl, 0, guessRecord.yearGain, 900, (v) => {
      const pts = guessRecord.yearGain > 0
        ? Math.round((v / guessRecord.yearGain) * guessRecord.points)
        : guessRecord.points;
      return `+${v} let (${pts} tč)`;
    });
  }, 260);

  const diffBanner = document.getElementById("res-diff-banner");
  const vtCompareBox = document.getElementById("vt-compare-box");
  const vtLegendBox = document.getElementById("vt-legend-box");

  if (guessRecord.timedOut) {
    diffBanner.textContent = "⏰ Poteklo je 25 sekund brez oddanega odgovora (0 točk).";
    diffBanner.style.color = "var(--accent-red)";
    vtCompareBox.style.display = "none";
    vtLegendBox.style.display = "none";
  } else {
    vtCompareBox.style.display = "block";
    vtLegendBox.style.display = "flex";

    if (guessRecord.diff === 0) {
      diffBanner.textContent = "🎯 Točno v nulo! Zlati polet (0 let odstopanja)!";
      diffBanner.style.color = "var(--accent-gold)";
    } else {
      const direction =
        guessRecord.guessYear < ev.year
          ? `dogodek se je zgodil ${guessRecord.diff} ${formatYearsWord(guessRecord.diff)} kasneje`
          : `dogodek se je zgodil ${guessRecord.diff} ${formatYearsWord(guessRecord.diff)} prej`;
      diffBanner.textContent = `${guessRecord.emoji} Odstopanje: ${guessRecord.diff} ${formatYearsWord(guessRecord.diff)} (${direction})`;
      diffBanner.style.color = "var(--text-main)";
    }

    const pctGuess = Math.max(2, Math.min(98, ((guessRecord.guessYear - 1) / (goalYear - 1)) * 100));
    const pctActual = Math.max(2, Math.min(98, ((ev.year - 1) / (goalYear - 1)) * 100));

    const pinGuess = document.getElementById("vt-pin-guess");
    const pinActual = document.getElementById("vt-pin-actual");
    const connector = document.getElementById("vt-connector");

    pinGuess.style.left = `${pctGuess}%`;
    pinActual.style.left = `${pctActual}%`;

    const leftPct = Math.min(pctGuess, pctActual);
    const widthPct = Math.max(0.5, Math.abs(pctGuess - pctActual));
    connector.style.left = `${leftPct}%`;
    connector.style.width = `${widthPct}%`;
    connector.style.transformOrigin = pctGuess <= pctActual ? "left center" : "right center";

    document.getElementById("vt-lbl-guess").textContent = guessRecord.guessYear;
    document.getElementById("vt-lbl-actual").textContent = ev.year;
  }

  document.getElementById("res-explanation").textContent = ev.explanation;
  document.body.dataset.era = String(ev.era); // po odgovoru se obarva v barvo obdobja
  // Na računalniku je razlaga pod vprašanjem (levo), rezultat pa desno
  document.getElementById("event-explanation-text").textContent = ev.explanation;
  document.getElementById("event-explanation").hidden = false;
  // Prijava napake: e-pošta z ID-jem in naslovom dogodka
  const reportHref =
    "mailto:kontakt@casolov.si?subject=" +
    encodeURIComponent(`Napaka v dogodku ${ev.id}: ${ev.title}`) +
    "&body=" +
    encodeURIComponent(`Dogodek: ${ev.title}\nLetnica v igri: ${ev.year}\n\nKaj je narobe (po možnosti z virom):\n`);
  document.getElementById("event-report-link").href = reportHref;
  document.getElementById("res-report-link").href = reportHref;

  const nextBtn = document.getElementById("btn-next-round");
  if (state.currentRound < 4) {
    nextBtn.textContent = `Naslednji polet (${state.currentRound + 2}/5) ➔`;
  } else {
    nextBtn.textContent = "Prikaži končni pristanek časoplova (5/5) ➔";
  }

  resPanel.classList.remove("in-flight");
  void resPanel.offsetWidth;
  resPanel.classList.add("revealed");

  // Bralniki zaslona: kratek povzetek kroga; tipkovnica: fokus na »naprej«
  const live = document.getElementById("sr-live");
  if (live) {
    live.textContent = guessRecord.timedOut
      ? `Čas je potekel. Pravilna letnica je ${ev.year}.`
      : `${guessRecord.diff === 0 ? "Zadetek v nulo!" : `Odstopanje ${guessRecord.diff} ${formatYearsWord(guessRecord.diff)}.`} Tvoj odgovor ${guessRecord.guessYear}, pravilno ${ev.year}. Časoplov je v letu ${newJourneyYear}.`;
  }
  if (!IS_TOUCH) setTimeout(() => nextBtn.focus({ preventScroll: true }), 500);
  unlockPassedLandmarks(newJourneyYear);
  if (audio && !guessRecord.timedOut && !PREFERS_REDUCED_MOTION) {
    setTimeout(() => audio.pin(), 420);
    setTimeout(() => audio.pin(), 1180);
  }
}

function advanceToNextRound() {
  if (finale.active) {
    finishFinale(true);
    return;
  }
  if (!state.roundSubmitted) return;

  // Med poletom Enter / klik najprej preskoči animacijo
  if (gameScene && gameScene.isFlying) {
    gameScene.skipFlight();
    return;
  }
  if (document.getElementById("round-result").classList.contains("in-flight")) return;

  if (state.currentRound < 4) {
    state.currentRound++;
    state.roundSubmitted = false;
    updateHud();
    renderCurrentRound();
  } else {
    finishGameSession();
  }
}

// ============================================================================
// ZAKLJUČEK IGRE IN POVZETEK 5 VPRAŠANJ
// ============================================================================
function finishGameSession() {
  stopRoundTimer();
  const totalScore = state.guesses.reduce((sum, g) => sum + g.points, 0);
  const reachedYear = computeJourneyYearFromGuesses(state.guesses, goalYear);
  state.journeyYear = reachedYear;
  recordSeen(state.guesses);

  let isFreshDaily = false;
  if (state.mode === "daily") clearDailyProgress();
  if (state.mode === "daily" && state.activeDateKey) {
    const alreadySaved = state.dailyHistory[state.activeDateKey];
    isFreshDaily = !alreadySaved;
    if (!alreadySaved) {
      state.dailyHistory[state.activeDateKey] = {
        score: totalScore,
        reachedYear,
        guesses: state.guesses,
        completedAt: Date.now()
      };

      const todayKey = formatDateKey(new Date());
      if (state.activeDateKey === todayKey) {
        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);
        const yesterdayKey = formatDateKey(yesterday);

        if (state.lastCompletedDate === yesterdayKey) {
          state.streak += 1;
        } else if (state.lastCompletedDate !== todayKey) {
          state.streak = 1;
        }
        state.lastCompletedDate = todayKey;
      }

      savePersistedState();
      updateTopbarStreak();
    }
  }

  if (state.mode === "freeplay" && !state.practiceEra) {
    state.freeplayTotal += 1;
    savePersistedState();
  }
  if (!state.practiceEra) reportPlayAnonymously(isFreshDaily);
  if (isFreshDaily && state.activeDateKey === formatDateKey(new Date())) reportPushPlayed();
  const freshAchievements = checkAchievements(state.guesses);

  const roomsBox = document.getElementById("summary-rooms");
  if (roomsBox) roomsBox.hidden = true;
  if (state.mode === "daily" && state.activeDateKey && window.CasolovRooms) {
    window.CasolovRooms.onDailyFinished(state.activeDateKey, state.guesses);
  }

  playFinale(() => {
    if (reachedYear >= 1800 && typeof confetti === "function") {
      const gold = ["#fde68a", "#f5b942", "#ffffff", "#fcd770"];
      confetti({ particleCount: isLanding(reachedYear) ? 180 : 80, spread: 75, origin: { y: 0.55 }, colors: isLanding(reachedYear) ? gold : undefined });
    }
    renderSummary();
    announceAchievements(freshAchievements);
  });
}

// ============================================================================
// OPOMNIKI: spletna push obvestila za nov dnevni izziv
// ============================================================================
const PUSH_HOUR_KEY = "casolov_push_hour";

function pushSupported() {
  return (location.protocol === "https:" || location.hostname === "localhost") && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

function isIOSDevice() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function isStandaloneApp() {
  return (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
}

function b64uToBytes(str) {
  const s = str.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(s + "=".repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function currentPushSub() {
  if (!pushSupported()) return null;
  try {
    const reg = await navigator.serviceWorker.getRegistration("/");
    return reg ? await reg.pushManager.getSubscription() : null;
  } catch {
    return null;
  }
}

function savedReminderHour() {
  try {
    const h = Number(localStorage.getItem(PUSH_HOUR_KEY));
    return Number.isInteger(h) && h >= 6 && h <= 22 ? h : 8;
  } catch {
    return 8;
  }
}

function pushContext() {
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  return {
    playedToday: !!state.dailyHistory[formatDateKey(today)],
    playedYesterday: !!state.dailyHistory[formatDateKey(yesterday)],
    streak: state.streak
  };
}

async function enableReminder(hour) {
  const perm = await Notification.requestPermission();
  if (perm !== "granted") throw new Error(perm === "denied" ? "denied" : "dismissed");
  const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const res = await fetch("/api/push/key");
    const { key } = await res.json();
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToBytes(key) });
  }
  const res = await fetch("/api/push/subscribe", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ subscription: sub.toJSON(), hour, ...pushContext() })
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "server");
  }
  try {
    localStorage.setItem(PUSH_HOUR_KEY, String(hour));
  } catch {
    /* ni pomembno */
  }
}

async function disableReminder() {
  const sub = await currentPushSub();
  if (!sub) return;
  await fetch("/api/push/unsubscribe", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ endpoint: sub.endpoint })
  }).catch(() => {});
  await sub.unsubscribe().catch(() => {});
}

async function reportPushPlayed() {
  const sub = await currentPushSub();
  if (!sub) return;
  fetch("/api/push/played", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ endpoint: sub.endpoint, streak: state.streak, date: formatDateKey(new Date()) }),
    keepalive: true
  }).catch(() => {});
}

let reminderBusy = false;

function renderReminderCard() {
  const today = formatDateKey(new Date());
  renderReminderInto(document.getElementById("reminder-card"), !state.practiceEra);
  // na začetnem zaslonu le, ko je današnji izziv že odigran
  renderReminderInto(document.getElementById("reminder-card-menu"), !!state.dailyHistory[today]);
}

async function renderReminderInto(card, wanted) {
  if (!card) return;
  const q = (r) => card.querySelector(`[data-r="${r}"]`);
  const title = q("title");
  const sub = q("sub");
  const controls = q("controls");
  const select = q("hour");
  const btn = q("toggle");
  const note = q("note");

  if (!wanted) {
    card.hidden = true;
    return;
  }
  // iPhone: obvestila delujejo le v aplikaciji na začetnem zaslonu
  if (isIOSDevice() && !isStandaloneApp()) {
    card.hidden = false;
    card.classList.remove("on");
    title.textContent = "Opomni me na nov izziv";
    sub.textContent = "Na iPhonu najprej dodaj Časolov na začetni zaslon: tapni Deli (kvadrat s puščico) in nato »Dodaj na začetni zaslon«. Opomnik nato vklopiš v tej aplikaciji.";
    controls.hidden = true;
    note.hidden = true;
    return;
  }
  if (!pushSupported()) {
    card.hidden = true;
    return;
  }

  if (!select.options.length) {
    for (let h = 6; h <= 22; h++) select.add(new Option(`ob ${h}.00`, String(h)));
  }
  const active = (await currentPushSub()) && Notification.permission === "granted";
  card.hidden = false;
  controls.hidden = false;
  card.classList.toggle("on", !!active);
  select.value = String(savedReminderHour());
  title.textContent = active ? "Opomnik je vklopljen" : "Opomni me na nov izziv";
  sub.textContent = active
    ? `Vsak dan ob ${select.value}.00 te opomnim na nov izziv, a le, če ga še nisi odigral.`
    : "Vsak dan ob izbrani uri, a le, če izziva še nisi odigral.";
  btn.textContent = active ? "Izklopi" : "Vklopi opomnik";
  btn.classList.toggle("off", !!active);
  if (Notification.permission === "denied") {
    note.hidden = false;
    note.textContent = "Obvestila so za to stran v brskalniku blokirana. Dovoli jih v nastavitvah strani (ikona ob naslovu), nato poskusi znova.";
  } else {
    note.hidden = true;
  }

  btn.onclick = async () => {
    if (reminderBusy) return;
    reminderBusy = true;
    btn.disabled = true;
    try {
      if (active) await disableReminder();
      else await enableReminder(Number(select.value));
    } catch (err) {
      if (err.message !== "dismissed" && err.message !== "denied") {
        showToast(`Opomnika ni bilo mogoče vklopiti${err.message && err.message !== "server" ? `: ${String(err.message).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c])}` : "."}`);
      }
    } finally {
      reminderBusy = false;
      btn.disabled = false;
      renderReminderCard();
    }
  };
  select.onchange = async () => {
    try {
      localStorage.setItem(PUSH_HOUR_KEY, select.value);
    } catch {
      /* ni pomembno */
    }
    if (active) {
      try {
        await enableReminder(Number(select.value));
      } catch {
        /* ostane stara ura */
      }
      renderReminderCard();
    }
  };
}

// Anonimna statistika: koliko iger je odigranih (brez osebnih podatkov)
// Anonimno štetje obiskov (strežnik shrani le dnevno psevdonimno oznako, ne IP-naslova)
function reportVisitAnonymously() {
  if (!/^https?:$/.test(location.protocol)) return;
  try {
    fetch("/api/visit", { method: "POST", keepalive: true }).catch(() => {});
  } catch {
    /* statistika ni pomembna za igro */
  }
}

function reportPlayAnonymously(isFreshDaily) {
  if (!/^https?:$/.test(location.protocol)) return;
  if (state.mode === "daily" && !isFreshDaily) return;
  const body = JSON.stringify({
    mode: state.mode,
    dateKey: state.mode === "daily" ? state.activeDateKey : undefined,
    answers: state.guesses.map((g) => ({ e: g.eventId, y: g.timedOut ? null : g.guessYear }))
  });
  try {
    fetch("/api/play", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true }).catch(() => {});
  } catch {
    /* statistika ni pomembna za igro */
  }
}

// ============================================================================
// VELIKI FINALE: ponovitev celotnega poleta krog za krogom
// ============================================================================
const finale = { active: false, timers: [], done: null, finalYear: 0 };

function playFinale(onDone) {
  const guesses = state.guesses.slice();
  const finalYear = state.journeyYear;
  if (!gameScene || PREFERS_REDUCED_MOTION || guesses.length !== 5) {
    onDone();
    return;
  }

  finale.active = true;
  finale.done = onDone;
  finale.finalYear = finalYear;
  finale.timers = [];

  document.getElementById("active-round-area").style.display = "none";
  const strip = document.getElementById("finale-strip");
  const chips = document.getElementById("finale-chips");
  chips.innerHTML = guesses
    .map((g, i) => `<span class="fin-chip" data-i="${i}"><b>${i + 1}</b><i>${g.timedOut ? "⏰" : g.diff === 0 ? "🎯" : "+" + (g.yearGain || 0)}</i></span>`)
    .join("");
  document.getElementById("finale-title").textContent = "Ponovitev tvojega poleta skozi čas";
  strip.classList.add("visible");

  const stage = document.getElementById("eraly-stage-card");
  const top = stage.getBoundingClientRect().top;
  if (top < 50 || top > window.innerHeight * 0.4) {
    const topbarH = document.querySelector(".topbar")?.offsetHeight || 0;
    window.scrollTo({ top: window.scrollY + top - topbarH - 10, behavior: "smooth" });
  }

  gameScene.setInstantYear(0, false);
  let from = 0;
  let i = 0;
  const later = (fn, ms) => finale.timers.push(setTimeout(fn, ms));

  const nextLeg = () => {
    if (!finale.active) return;
    if (i >= guesses.length) {
      finishFinale(false);
      return;
    }
    const g = guesses[i];
    const to = typeof g.targetYearAfter === "number" ? g.targetYearAfter : from;
    const gain = Math.max(0, to - from);
    const chip = chips.querySelector(`[data-i="${i}"]`);
    if (chip) chip.classList.add("on", g.timedOut ? "tier-timeout" : g.tier);

    gameScene.triggerFlight(
      from,
      to,
      {
        isExact: !g.timedOut && g.diff === 0,
        isTimeout: g.timedOut,
        duration: gain > 0 ? 1050 + Math.min(gain, 700) * 1.1 : 650
      },
      () => later(nextLeg, 260)
    );
    const badge = document.getElementById("fco-badge");
    if (badge) {
      badge.textContent = `Krog ${i + 1} · ${g.timedOut ? "čas je potekel" : g.diff === 0 ? "zlati polet" : "±" + g.diff + " " + formatYearsWord(g.diff)}`;
    }
    from = to;
    i++;
  };
  later(nextLeg, 450);
}

function finishFinale(skipped) {
  if (!finale.active) return;
  finale.active = false;
  finale.timers.forEach(clearTimeout);
  finale.timers = [];
  const golden = isLanding(finale.finalYear);

  if (skipped && gameScene) gameScene.setInstantYear(finale.finalYear, golden);

  if (audio) audio.finale(golden);
  if (golden && gameScene && !skipped) {
    gameScene.goldenTarget = 1;
    gameScene.flash = 0.9;
    gameScene.flashColor = [255, 226, 140];
    gameScene.shake = 1;
    const badge = document.getElementById("fco-badge");
    const overlay = document.getElementById("flight-cinematic-overlay");
    if (badge && overlay) {
      badge.textContent = "👑 Pristanek v sedanjosti";
      overlay.classList.add("visible", "kind-golden");
      setTimeout(() => overlay.classList.remove("visible"), 1800);
    }
  }

  document.getElementById("finale-title").textContent = golden ? `Pristal si v letu ${finale.finalYear}!` : "Pristanek";
  const done = finale.done;
  finale.done = null;
  setTimeout(
    () => {
      document.getElementById("finale-strip").classList.remove("visible");
      if (done) done();
    },
    skipped ? 0 : golden ? 1100 : 500
  );
}

// Zahtevnost izziva in ocena glede na pričakovani rezultat za ta vprašanja
function summaryRatingInfo(totalScore) {
  const diff = challengeDifficulty(state.events);
  const unified = state.mode !== "daily" || !state.activeDateKey || state.activeDateKey >= UNIFIED_SCORING_FROM;
  const rated = !state.practiceEra && unified;
  return { diff, rating: rated ? performanceRating(totalScore, diff.expected) : null };
}

function formatRating(r) {
  return r.toFixed(1).replace(".", ",");
}

function renderSummaryDifficulty(totalScore) {
  const el = document.getElementById("summary-difficulty");
  if (!el) return;
  const { diff, rating } = summaryRatingInfo(totalScore);
  const verdict = rating === null ? "" : rating >= 9 ? "Izjemno!" : rating >= 7.5 ? "Odlično!" : rating >= 6 ? "Nad pričakovanji!" : rating >= 4.5 ? "Solidno." : "Danes je šlo težje.";
  el.hidden = false;
  el.innerHTML = `
    <div class="sd-row"><span class="sd-lbl">Zahtevnost izziva</span><span class="sd-stars" aria-label="${diff.level} od 5">${difficultyStars(diff.level)}</span><span class="sd-name">${diff.label}</span></div>
    ${
      rating === null
        ? ""
        : `<div class="sd-rating"><b>${formatRating(rating)}</b><span>/ 10</span><em>${verdict}</em></div>
    <div class="sd-note">Za tako zahtevna vprašanja je pričakovan rezultat okoli ${diff.expected.toLocaleString("sl-SI")} točk, ti si jih zbral ${totalScore.toLocaleString("sl-SI")}.</div>`
    }`;
}

// Po dnevnem izzivu povabi k današnji naslovnici, če je igralec še ni odigral
function renderNextGame() {
  const N = window.CasolovNaslovnice;
  const show = state.mode === "daily" && !N.gameCards(!!state.dailyHistory[N.dateKey()]);
  document.getElementById("next-game").hidden = !show;
  if (show) document.getElementById("next-game-img").src = `naslovnice/strani/${N.dailyId(N.dateKey())}-1-m.webp`;
}

function renderSummary() {
  renderNextGame();
  document.getElementById("active-round-area").style.display = "none";
  renderReminderCard();
  const summaryPanel = document.getElementById("summary-panel");
  summaryPanel.classList.add("visible");

  const totalScore = state.guesses.reduce((sum, g) => sum + g.points, 0);
  const reachedYear = state.journeyYear;

  document.getElementById("summary-rank").textContent = getRankTitleByYear(reachedYear);
  animateNumber(document.getElementById("summary-year-reached"), 0, reachedYear, 1400, (v) => `Leto ${v}`);
  restartAnimation(summaryPanel, "summary-enter");

  renderSummaryDifficulty(totalScore);
  const exactCount = state.guesses.filter((g) => !g.timedOut && g.diff === 0).length;
  document.getElementById("summary-subtitle").textContent =
    isLanding(reachedYear)
      ? `Popolnih 5/5 zadetkov v nulo! Tvoj časoplov je pristal v letu ${reachedYear} (${totalScore} / 5000 točk)!`
      : `Zbral si ${totalScore} / 5000 točk (${exactCount}/5 zlatih poletov v nulo). Do leta ${goalYear} prideš le z vsemi 5 zadetki v nulo!`;

  const listEl = document.getElementById("summary-rounds-list");
  listEl.innerHTML = "";

  state.guesses.forEach((g, idx) => {
    const row = document.createElement("div");
    row.className = `summary-round-item ${g.timedOut ? "tier-timeout" : g.tier || ""}`;
    row.style.animationDelay = `${0.25 + idx * 0.09}s`;
    const userText = g.timedOut
      ? "⏰ Potekel čas (25 s)"
      : `Tvoj vnos: <strong>${g.guessYear}</strong> (${g.diff === 0 ? "Zlati polet!" : "±" + g.diff + " " + formatYearsWord(g.diff)})`;

    row.innerHTML = `
      <div class="sri-left">
        <span class="sri-emoji">${g.emoji}</span>
        <div>
          <div class="sri-title">${idx + 1}. ${g.title}</div>
          <div class="sri-years">${userText} · Pravilno: <strong>${g.actualYear}</strong></div>
        </div>
      </div>
      <div class="sri-score">+${g.yearGain ?? 0} let (${g.points} tč)</div>
    `;
    listEl.appendChild(row);
  });

  const timerEl = document.getElementById("next-daily-timer");
  timerEl.dataset.mode = state.mode;
  if (state.mode !== "daily") {
    timerEl.textContent = "V prosti igri lahko takoj poletiš znova!";
  }
  updateCountdowns();
}

// ============================================================================
// ODŠTEVANJE DO NASLEDNJEGA DNEVNEGA IZZIVA (polnoč po lokalnem času)
// ============================================================================
function formatCountdown() {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const total = Math.max(0, Math.floor((next - now) / 1000));
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(Math.floor(total / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
}

function updateCountdowns() {
  const cd = formatCountdown();
  renderFreeplayLimit();
  const timerEl = document.getElementById("next-daily-timer");
  if (timerEl && timerEl.dataset.mode === "daily") {
    timerEl.innerHTML = `Nov dnevni izziv čez <strong class="countdown">${cd}</strong>`;
  }
  const todayKey = formatDateKey(new Date());
  const tag = document.getElementById("menu-daily-status-tag");
  if (tag && state.dailyHistory[todayKey]) {
    tag.textContent = `ODIGRANO · NOV IZZIV ČEZ ${cd}`;
  }
  // ob polnoči osveži meni (nov izziv)
  if (cd === "00:00:00" && state.view === "menu") setTimeout(renderMenuDashboard, 1200);
}

// ============================================================================
// DELJENJE REZULTATA: besedilo in slika (PNG, 1080 × 1350)
// ============================================================================
function buildShareText() {
  const totalScore = state.guesses.reduce((sum, g) => sum + g.points, 0);
  const reachedYear = state.journeyYear;
  const headerTitle =
    state.mode === "daily"
      ? `Časolov #${state.activeDayNumber} 🇸🇮`
      : `Časolov · prosta igra 🇸🇮`;
  const emojiRow = state.guesses.map((g) => (g.timedOut ? "⏰" : g.emoji)).join("");
  const { diff, rating } = summaryRatingInfo(totalScore);
  const statLine = `🛸 Leto ${reachedYear} / ${goalYear} · ${totalScore} tč`;
  const diffLine = `📊 Zahtevnost ${difficultyStars(diff.level)}${rating === null ? "" : ` · ocena ${formatRating(rating)}/10`}`;
  const challenge = state.mode === "daily" ? "Me premagaš v današnjem izzivu? 👉" : "Me premagaš? 👉";
  return `${headerTitle}\n${emojiRow}\n${statLine}\n${diffLine}\n${challenge} https://casolov.si`;
}

function flashButtonLabel(btnId, text) {
  const label = document.querySelector(`#${btnId} .btn-label`);
  if (!label) return;
  const orig = label.dataset.orig || label.textContent;
  label.dataset.orig = orig;
  label.textContent = text;
  clearTimeout(label._t);
  label._t = setTimeout(() => {
    label.textContent = orig;
  }, 2200);
}

// Na telefonu odpre sistemski meni za deljenje (Viber, WhatsApp, Messenger …),
// drugje besedilo skopira v odložišče.
async function shareResultToClipboard() {
  const text = buildShareText();
  const touch = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
  if (touch && navigator.share) {
    try {
      await navigator.share({ text });
      flashButtonLabel("btn-copy-result", "Poslano ✓");
      return;
    } catch (err) {
      if (err && err.name === "AbortError") return;
    }
  }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(
      () => flashButtonLabel("btn-copy-result", "Skopirano – prilepi prijatelju ✓"),
      () => flashButtonLabel("btn-copy-result", "Kopiranje ni uspelo")
    );
  }
}

const TIER_COLORS = {
  "tier-perfect": ["#fde047", "#f59e0b"],
  "tier-great": ["#6ee7b7", "#10b981"],
  "tier-good": ["#fde68a", "#eab308"],
  "tier-ok": ["#fdba74", "#f97316"],
  "tier-miss": ["#fca5a5", "#ef4444"],
  "tier-timeout": ["#94a3b8", "#475569"]
};

async function renderShareImage() {
  const W = 1080;
  const H = 1350;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d");
  const reached = state.journeyYear;
  const golden = isLanding(reached);
  const totalScore = state.guesses.reduce((sum, g) => sum + g.points, 0);

  try {
    await Promise.all([
      document.fonts.load('900 200px "Fraunces"'),
      document.fonts.load('italic 700 60px "Fraunces"'),
      document.fonts.load('800 40px "Inter"')
    ]);
  } catch (e) {
    /* nadomestne pisave */
  }

  // Nebo v barvah doseženega obdobja (isti izračun kot na odru)
  const skyFx = new EralySceneRenderer("__share__", true);
  skyFx.goldenGlow = golden ? 1 : 0;
  const sky = skyFx.getSky(reached);
  const rgb = (a, al = 1) => `rgba(${a[0] | 0},${a[1] | 0},${a[2] | 0},${al})`;
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, rgb(sky.top));
  grad.addColorStop(0.55, rgb(sky.mid));
  grad.addColorStop(0.85, rgb(sky.bot));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Zvezde (deterministično, da je slika vedno enaka)
  const rnd = seededRandom(hashString("share" + reached));
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.15 + rnd() * 0.5})`;
    ctx.beginPath();
    ctx.arc(rnd() * W, rnd() * H * 0.5, 0.8 + rnd() * 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Sonce
  const sx = W * 0.8;
  const sy = H * 0.2;
  const halo = ctx.createRadialGradient(sx, sy, 10, sx, sy, 260);
  halo.addColorStop(0, rgb([255, 240, 200], 0.7));
  halo.addColorStop(1, rgb(sky.bot, 0));
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "rgba(255,248,225,0.95)";
  ctx.beginPath();
  ctx.arc(sx, sy, 58, 0, Math.PI * 2);
  ctx.fill();

  // Gorske plasti
  const ridge = (t) => Math.pow(1 - Math.abs(Math.sin(t)), 2);
  const layer = (base, amp, f, col, seed) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 8) {
      ctx.lineTo(x, base - amp * ridge(x * f + seed) - amp * 0.35 * Math.sin(x * f * 3.1 + seed));
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
  };
  layer(H * 0.78, 150, 0.006, rgb([20, 26, 46], 0.55), 1.3);
  layer(H * 0.85, 90, 0.009, rgb([12, 16, 30], 0.8), 2.7);
  layer(H * 0.93, 40, 0.014, "rgba(5,8,16,0.96)", 0.4);
  const fade = ctx.createLinearGradient(0, H * 0.25, 0, H);
  fade.addColorStop(0, "rgba(4,7,16,0)");
  fade.addColorStop(1, "rgba(4,7,16,0.55)");
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, W, H);

  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";

  // Glava
  ctx.fillStyle = "#fcd770";
  ctx.font = '800 34px "Inter", sans-serif';
  ctx.fillText("Č A S O L O V", W / 2, 130);
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.font = '600 32px "Inter", sans-serif';
  const sub =
    state.mode === "daily"
      ? `Dnevni izziv #${state.activeDayNumber} · ${formatSlovenianDate(state.activeDateKey)}`
      : "Prosta igra";
  ctx.fillText(sub, W / 2, 180);

  // Glavna letnica
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  ctx.font = 'italic 700 46px "Fraunces", Georgia, serif';
  ctx.fillText("Moj časoplov je priletel do", W / 2, 360);
  const yearGrad = ctx.createLinearGradient(0, 400, 0, 600);
  yearGrad.addColorStop(0, "#fff3c4");
  yearGrad.addColorStop(0.45, "#fcd770");
  yearGrad.addColorStop(1, "#e0901a");
  ctx.fillStyle = yearGrad;
  ctx.shadowColor = "rgba(245,158,11,0.55)";
  ctx.shadowBlur = 40;
  ctx.font = '900 230px "Fraunces", Georgia, serif';
  ctx.fillText(`${reached}`, W / 2, 590);
  ctx.shadowBlur = 0;
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.font = '700 44px "Fraunces", Georgia, serif';
  ctx.fillText(`od ${goalYear} let`, W / 2, 660);

  // Pot 0 → cilj
  const bx = 140;
  const bw = W - 280;
  const by = 735;
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, 14, 7);
  ctx.fill();
  const fillGrad = ctx.createLinearGradient(bx, 0, bx + bw, 0);
  fillGrad.addColorStop(0, "#3b82f6");
  fillGrad.addColorStop(0.4, "#8b5cf6");
  fillGrad.addColorStop(0.75, "#f59e0b");
  fillGrad.addColorStop(1, "#fcd770");
  ctx.fillStyle = fillGrad;
  ctx.beginPath();
  ctx.roundRect(bx, by, Math.max(14, (bw * reached) / goalYear), 14, 7);
  ctx.fill();
  ctx.fillStyle = "#fff7d6";
  ctx.shadowColor = "rgba(251,191,36,0.9)";
  ctx.shadowBlur = 24;
  ctx.beginPath();
  ctx.arc(bx + (bw * reached) / goalYear, by + 7, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = "rgba(255,255,255,0.5)";
  ctx.font = '700 26px "Inter", sans-serif';
  ctx.textAlign = "left";
  ctx.fillText("0", bx, by + 56);
  ctx.textAlign = "right";
  ctx.fillText(String(goalYear), bx + bw, by + 56);
  ctx.textAlign = "center";

  // Pet krogov
  const size = 128;
  const gap = 24;
  const rowW = size * 5 + gap * 4;
  let x0 = (W - rowW) / 2;
  state.guesses.forEach((g, i) => {
    const tier = g.timedOut ? "tier-timeout" : g.tier;
    const [c1, c2] = TIER_COLORS[tier] || TIER_COLORS["tier-miss"];
    const x = x0 + i * (size + gap);
    const y = 860;
    const tg = ctx.createLinearGradient(x, y, x + size, y + size);
    tg.addColorStop(0, c1);
    tg.addColorStop(1, c2);
    ctx.fillStyle = tg;
    if (tier === "tier-perfect") {
      ctx.shadowColor = "rgba(251,191,36,0.8)";
      ctx.shadowBlur = 30;
    }
    ctx.beginPath();
    ctx.roundRect(x, y, size, size, 26);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(10,12,20,0.85)";
    ctx.font = '900 56px "Fraunces", Georgia, serif';
    ctx.fillText(String(i + 1), x + size / 2, y + 82);
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.font = '800 28px "Inter", sans-serif';
    ctx.fillText(g.timedOut ? "čas" : g.diff === 0 ? "v nulo" : `±${g.diff}`, x + size / 2, y + size + 44);
  });

  // Naziv in točke
  ctx.fillStyle = golden ? "#fde68a" : "#ffffff";
  ctx.font = '800 38px "Inter", sans-serif';
  const rank = getRankTitleByYear(reached).replace(/^[^A-Za-zČŠŽčšž]+/u, "").split(" — ")[0];
  ctx.fillText(rank, W / 2, 1130);
  ctx.fillStyle = "rgba(255,255,255,0.6)";
  ctx.font = '600 32px "Inter", sans-serif';
  ctx.fillText(`${totalScore} / 5000 točk`, W / 2, 1180);

  ctx.fillStyle = "#fcd770";
  ctx.font = 'italic 700 40px "Fraunces", Georgia, serif';
  ctx.fillText("Poleti tudi ti → casolov.si", W / 2, 1275);

  return new Promise((resolve) => c.toBlob((blob) => resolve(blob), "image/png"));
}

async function shareResultImage() {
  const btn = document.getElementById("btn-share-result");
  btn.disabled = true;
  try {
    const blob = await renderShareImage();
    const name = state.mode === "daily" ? `casolov-${state.activeDayNumber}.png` : "casolov.png";
    const file = new File([blob], name, { type: "image/png" });
    const text = buildShareText();
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], text });
        flashButtonLabel("btn-share-result", "Deljeno ✓");
      } catch (err) {
        if (err && err.name !== "AbortError") throw err;
      }
    } else {
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      flashButtonLabel("btn-share-result", "Slika shranjena ✓");
    }
  } catch (err) {
    console.warn("Deljenje slike ni uspelo:", err);
    flashButtonLabel("btn-share-result", "Ni uspelo");
  } finally {
    btn.disabled = false;
  }
}

// ============================================================================
// ARHIV DNEVNIH IZZIVOV IN STATISTIKA
// ============================================================================
// Koledar dnevnih izzivov: barvna lestvica enega odtenka (zlato) po doseženem letu
const SL_MONTHS = ["januar", "februar", "marec", "april", "maj", "junij", "julij", "avgust", "september", "oktober", "november", "december"];
const SL_WEEKDAYS = ["Pon", "Tor", "Sre", "Čet", "Pet", "Sob", "Ned"];

function reachedYearOf(entry) {
  return entry.reachedYear ?? computeJourneyYearFromGuesses(entry.guesses, FIRST_GOAL_YEAR);
}

function renderArchiveGrid() {
  const grid = document.getElementById("archive-grid");
  grid.innerHTML = "";

  const today = new Date();
  const todayKey = formatDateKey(today);
  const epochKey = formatDateKey(EPOCH_START);
  let cursor = new Date(today.getFullYear(), today.getMonth(), 1);
  const firstMonth = new Date(EPOCH_START.getFullYear(), EPOCH_START.getMonth(), 1);
  let monthIdx = 0;

  while (cursor >= firstMonth) {
    const y = cursor.getFullYear();
    const m = cursor.getMonth();
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const lead = (new Date(y, m, 1).getDay() + 6) % 7; // ponedeljek = 0
    let played = 0;

    let cells = "";
    for (let i = 0; i < lead; i++) cells += '<span class="cal-cell empty" aria-hidden="true"></span>';
    for (let d = 1; d <= daysInMonth; d++) {
      const key = formatDateKey(new Date(y, m, d));
      const saved = state.dailyHistory[key];
      const isFuture = key > todayKey;
      const beforeEpoch = key < epochKey;
      const isToday = key === todayKey;
      if (isFuture || beforeEpoch) {
        cells += `<span class="cal-cell off" aria-hidden="true"><b>${d}</b></span>`;
        continue;
      }
      const dayNum = getDayNumberFromDateKey(key);
      const dLevel = challengeDifficulty(getDailyEventsForDateKey(key)).level;
      const dTip = `zahtevnost ${dLevel}/5`;
      const dDots = `<u class="cal-diff" aria-hidden="true">${"•".repeat(dLevel)}</u>`;
      if (!saved && !canPlayDay(key, todayKey)) {
        cells += `<span class="cal-cell locked" data-key="${key}" data-tip="Izziv #${dayNum} · ${formatSlovenianDate(key)} · zaklenjen"
          aria-label="Izziv ${dayNum}, ${formatSlovenianDate(key)}, zaklenjen"><b>${d}</b><i>🔒</i></span>`;
        continue;
      }
      if (saved) {
        played++;
        const yr = reachedYearOf(saved);
        const t = Math.max(0, Math.min(1, yr / goalYear));
        const pct = Math.round(18 + t * 72);
        cells += `<button type="button" class="cal-cell played${isLanding(yr) ? " perfect" : ""}${isToday ? " today" : ""}" data-key="${key}"
          style="--heat: ${pct}%" data-tip="Izziv #${dayNum} · ${formatSlovenianDate(key)} · ${dTip} · Leto ${yr}"
          aria-label="Izziv ${dayNum}, ${formatSlovenianDate(key)}, ${dTip}, odigrano, doseženo leto ${yr}">
          <b>${d}</b><i>${yr}</i>${dDots}</button>`;
      } else {
        cells += `<button type="button" class="cal-cell open${isToday ? " today" : ""}" data-key="${key}"
          data-tip="Izziv #${dayNum} · ${formatSlovenianDate(key)} · ${dTip} · še ni odigran"
          aria-label="Izziv ${dayNum}, ${formatSlovenianDate(key)}, ${dTip}, še ni odigran">
          <b>${d}</b><i>${isToday ? "danes" : "▶"}</i>${dDots}</button>`;
      }
    }

    const section = document.createElement("section");
    section.className = "cal-month";
    section.style.animation = `cardEnter 0.45s var(--ease-out) ${monthIdx * 0.08}s both`;
    section.innerHTML = `
      <header class="cal-head">
        <h3>${SL_MONTHS[m]} ${y}</h3>
        <span>${played} odigranih</span>
      </header>
      <div class="cal-grid">
        ${SL_WEEKDAYS.map((w) => `<span class="cal-wd">${w}</span>`).join("")}
        ${cells}
      </div>`;
    grid.appendChild(section);
    cursor = new Date(y, m - 1, 1);
    monthIdx++;
  }

  const legend = document.createElement("div");
  legend.className = "cal-legend";
  legend.innerHTML = `
    <span><i class="lg-cell open"></i>Še ni odigrano</span>
    ${isSupporterLocal() ? `<span>⭐ Kot podpornik lahko odigraš vse pretekle izzive. Hvala!</span>` : `<span><i class="lg-cell locked">🔒</i>Zaklenjeno: zamujen izziv lahko odigraš le še naslednji dan</span>`}
    <span class="lg-scale">Doseženo leto <em>0</em><i class="lg-ramp"></i><em>${goalYear}</em></span>
    <span><i class="lg-diff">•••</i>Zahtevnost izziva: 1 pika = lahek, 5 pik = zelo zahteven</span>`;
  grid.appendChild(legend);

  grid.querySelectorAll("button.cal-cell").forEach((btn) => {
    btn.addEventListener("click", () => startDailyGame(btn.dataset.key));
  });
  if (supportAvailable()) {
    grid.querySelectorAll(".cal-cell.locked").forEach((el) => {
      el.setAttribute("role", "button");
      el.tabIndex = 0;
      el.style.cursor = "pointer";
      el.addEventListener("click", openSupportModal);
      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openSupportModal();
        }
      });
    });
  }
}

function renderStatsModal() {
  const entries = Object.entries(state.dailyHistory).sort((a, b) => a[0].localeCompare(b[0]));
  const played = entries.length;
  const years = entries.map(([, e]) => reachedYearOf(e));
  const bestYear = played > 0 ? Math.max(...years) : 0;
  const avgYear = played > 0 ? Math.round(years.reduce((s, y) => s + y, 0) / played) : 0;

  document.getElementById("st-played").textContent = played;
  document.getElementById("st-avg").textContent = avgYear;
  document.getElementById("st-best").textContent = bestYear;
  document.getElementById("st-streak").textContent = state.streak;
  renderAchievements();

  // 1) Doseženo leto v zadnjih 14 odigranih dnevih (stolpci, en odtenek)
  const recent = entries.slice(-14);
  const trend = document.getElementById("stats-trend");
  if (recent.length === 0) {
    trend.innerHTML = '<p class="chart-empty">Odigraj prvi dnevni izziv, pa se bo tu izrisal tvoj napredek.</p>';
  } else {
    const best = Math.max(...recent.map(([, e]) => reachedYearOf(e)));
    trend.innerHTML = `
      <div class="trend-plot" role="list">
        ${recent
          .map(([key, e]) => {
            const yr = reachedYearOf(e);
            const h = Math.max(3, (yr / goalYear) * 100);
            const [, mm, dd] = key.split("-");
            return `<div class="trend-col" role="listitem" data-tip="${formatSlovenianDate(key)} · Leto ${yr}" aria-label="${formatSlovenianDate(key)}: leto ${yr}">
              <span class="trend-val">${yr === best ? yr : ""}</span>
              <span class="trend-bar${isLanding(yr) ? " perfect" : ""}" style="height: ${h}%"></span>
              <span class="trend-x">${Number(dd)}.<span class="trend-mm"> ${Number(mm)}.</span></span>
            </div>`;
          })
          .join("")}
      </div>
      <div class="trend-axis"><span>${goalYear}</span><span>${Math.round(goalYear / 2)}</span><span>0</span></div>`;
  }

  // 2) Natančnost po obdobjih: povprečne točke na vprašanje (0–1000)
  const byId = new Map(SLOVENIAN_EVENTS.map((ev) => [ev.id, ev]));
  const agg = SLOVENIAN_ERAS.map((er) => ({ era: er, n: 0, pts: 0, diffSum: 0, diffN: 0 }));
  entries.forEach(([, e]) =>
    (e.guesses || []).forEach((g) => {
      const ev = byId.get(g.eventId);
      if (!ev) return;
      const a = agg[ev.era - 1];
      a.n++;
      a.pts += g.points || 0;
      if (!g.timedOut && typeof g.diff === "number") {
        a.diffSum += g.diff;
        a.diffN++;
      }
    })
  );
  const eraBox = document.getElementById("stats-eras");
  const withData = agg.filter((a) => a.n > 0);
  if (withData.length === 0) {
    eraBox.innerHTML = '<p class="chart-empty">Tu boš videl, v katerem obdobju si najmočnejši.</p>';
  } else {
    const weakest = withData.reduce((w, a) => (a.pts / a.n < w.pts / w.n ? a : w));
    eraBox.innerHTML =
      agg
        .map((a) => {
          const avg = a.n ? Math.round(a.pts / a.n) : 0;
          const diff = a.diffN ? Math.round(a.diffSum / a.diffN) : null;
          const label = a.n ? `${avg} tč${diff !== null ? ` · ±${diff} ${formatYearsWord(diff)}` : ""}` : "brez podatkov";
          return `<div class="era-row${a === weakest && withData.length > 1 ? " weakest" : ""}" data-tip="${a.era.code}. ${a.era.name}: ${a.n} vprašanj">
            <span class="era-name"><b>${a.era.code}</b>${a.era.rangeText}</span>
            <span class="era-track"><span class="era-fill" style="width: ${Math.max(a.n ? 2 : 0, avg / 10)}%"></span></span>
            <span class="era-val">${label}</span>
          </div>`;
        })
        .join("") +
      (withData.length > 1
        ? `<p class="era-note">Najšibkejši sklop: <strong>${weakest.era.code}. ${weakest.era.name}</strong></p>`
        : "");
  }

  // 3) Porazdelitev doseženih let
  const buckets = [
    { label: "Pristanek", min: FIRST_GOAL_YEAR, max: Infinity, count: 0 },
    { label: "1800 – 2025", min: 1800, max: 2025, count: 0 },
    { label: "1400 – 1799", min: 1400, max: 1799, count: 0 },
    { label: "800 – 1399", min: 800, max: 1399, count: 0 },
    { label: "0 – 799", min: 0, max: 799, count: 0 }
  ];
  years.forEach((y) => {
    const b = buckets.find((bk) => y >= bk.min && y <= bk.max);
    if (b) b.count++;
  });
  const maxCount = Math.max(1, ...buckets.map((b) => b.count));
  const distContainer = document.getElementById("stats-distribution");
  distContainer.innerHTML = buckets
    .map((b) => {
      const pct = b.count ? Math.max(6, Math.round((b.count / maxCount) * 100)) : 0;
      return `<div class="dist-row">
        <div class="dist-label">${b.label}</div>
        <div class="dist-bar-wrap"><div class="dist-bar" style="width: ${pct}%"></div></div>
        <div class="dist-count">${b.count}</div>
      </div>`;
    })
    .join("");
}

// ============================================================================
// ZBIRKA MEJNIKOV: odkleneš jih, ko jih časoplov preleti
// ============================================================================
let thumbRenderer = null;

// Portal cilja se seli z letom, odklene pa ga vsak pristanek v sedanjosti
function landmarkReached(lm, year) {
  return lm.type === "portal2026" ? isLanding(year) : lm.year <= year;
}

function unlockPassedLandmarks(reachedYear) {
  const fresh = LANDMARKS.filter((lm) => landmarkReached(lm, reachedYear) && !state.unlocked.includes(lm.type));
  if (fresh.length === 0) return;
  fresh.forEach((lm) => state.unlocked.push(lm.type));
  savePersistedState();
  renderCollectionCount();
  renderHistoryCount();
  fresh.forEach((lm, i) =>
    setTimeout(() => {
      showToast(
        `<span class="toast-k">Nov mejnik v zbirki</span><strong>${lm.name}</strong><span class="toast-y">${lm.year}</span>`,
        () => openCollection(lm.type)
      );
      if (audio && i === 0) audio.unlockLandmark();
    }, 900 + i * 700)
  );
}

function renderCollectionCount() {
  const el = document.getElementById("collection-count");
  if (el) el.textContent = `${state.unlocked.length} / ${LANDMARKS.length} odklenjenih`;
  const bar = document.getElementById("collection-bar");
  if (bar) bar.style.width = `${(state.unlocked.length / LANDMARKS.length) * 100}%`;
}

function openCollection(focusType) {
  const grid = document.getElementById("collection-grid");
  if (!thumbRenderer) thumbRenderer = new EralySceneRenderer(document.createElement("canvas"), true);
  grid.innerHTML = "";
  LANDMARKS.forEach((lm) => {
    const unlocked = state.unlocked.includes(lm.type);
    const card = document.createElement("article");
    card.className = `coll-card${unlocked ? "" : " locked"}${focusType === lm.type ? " focus" : ""}`;
    card.innerHTML = `
      <canvas class="coll-thumb" aria-hidden="true"></canvas>
      <div class="coll-body">
        <div class="coll-year">${unlocked ? lm.year : "????"}</div>
        <div class="coll-name">${unlocked ? lm.name : "Še neodkrit mejnik"}</div>
        <p class="coll-desc">${unlocked ? lm.desc : "Preleti ga s časoplovom, da ga odkleneš."}</p>
      </div>`;
    grid.appendChild(card);
    const cv = card.querySelector("canvas");
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = 220;
    const h = 120;
    cv.width = w * dpr;
    cv.height = h * dpr;
    const ctx = cv.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    thumbRenderer.drawLandmarkThumb(ctx, w, h, lm, unlocked);
  });
  document.getElementById("collection-summary").textContent = `${state.unlocked.length} od ${LANDMARKS.length} mejnikov odklenjenih`;
  renderNaslovniceCollection();
  openModal("modal-collection");
  const focus = grid.querySelector(".focus");
  if (focus) setTimeout(() => focus.scrollIntoView({ block: "nearest", behavior: "smooth" }), 250);
}

// ============================================================================
// DOSEŽKI: odklenejo se ob koncu igre, shranjeni so v tej napravi
// ============================================================================
const isExactGuess = (g) => g && !g.timedOut && g.diff === 0;

const ACHIEVEMENTS = [
  { id: "first-flight", icon: "🛫", name: "Prvi polet", desc: "Odigraj svoj prvi dnevni izziv.", test: (c) => c.daily.length >= 1 },
  { id: "daily-10", icon: "🗓️", name: "Stalni potnik", desc: "Odigraj 10 dnevnih izzivov.", test: (c) => c.daily.length >= 10 },
  { id: "daily-50", icon: "📚", name: "Kronist", desc: "Odigraj 50 dnevnih izzivov.", test: (c) => c.daily.length >= 50 },
  { id: "daily-100", icon: "💯", name: "Stoti polet", desc: "Odigraj 100 dnevnih izzivov.", test: (c) => c.daily.length >= 100 },
  { id: "streak-3", icon: "🔥", name: "Na ognju", desc: "Dnevni niz 3 dni zapored.", test: (c) => c.streak >= 3 },
  { id: "streak-7", icon: "⚡", name: "Teden v časoplovu", desc: "Dnevni niz 7 dni zapored.", test: (c) => c.streak >= 7 },
  { id: "streak-30", icon: "🌙", name: "Mesec brez premora", desc: "Dnevni niz 30 dni zapored.", test: (c) => c.streak >= 30 },
  { id: "streak-100", icon: "☄️", name: "Sto dni brez premora", desc: "Dnevni niz 100 dni zapored.", test: (c) => c.streak >= 100 },
  { id: "exact-1", icon: "🎯", name: "Zadetek v nulo", desc: "Prvič zadeni točno letnico.", test: (c) => c.anyExact },
  { id: "exact-3", icon: "🏹", name: "Ostrostrelec", desc: "V eni igri zadeni vsaj 3 letnice točno.", test: (c) => c.maxExactInGame >= 3 },
  { id: "exact-row", icon: "🎳", name: "Dvojni zadetek", desc: "Zadeni točno dve letnici zapored v isti igri.", test: (c) => c.exactInRow },
  { id: "exact-10", icon: "🎖️", name: "Deset v nulo", desc: "Točno zadeni letnice 10 različnih dogodkov.", test: (c) => c.exactEvents.length >= 10 },
  { id: "exact-eras", icon: "🌈", name: "Mojster vseh obdobij", desc: "Zadeni točno vsaj eno letnico v vsakem od petih obdobij.", test: (c) => new Set(c.exactEvents.map((e) => e.era)).size >= 5 },
  { id: "exact-hard", icon: "🌰", name: "Trd oreh", desc: "Točno zadeni letnico dogodka najvišje zahtevnosti.", test: (c) => c.exactEvents.some((e) => e.difficulty === 5) },
  { id: "exact-ancient", icon: "🏺", name: "Sledi davnine", desc: "Točno zadeni letnico dogodka pred letom 1000.", test: (c) => c.exactEvents.some((e) => e.year < 1000) },
  { id: "year-623", icon: "🪨", name: "Do Karantanije", desc: "V dnevnem izzivu prileti vsaj do leta 623.", test: (c) => c.bestYear >= 623 },
  { id: "year-1550", icon: "📖", name: "Do Trubarja", desc: "V dnevnem izzivu prileti vsaj do leta 1550.", test: (c) => c.bestYear >= 1550 },
  { id: "year-1800", icon: "🕯️", name: "Do pomladi narodov", desc: "V dnevnem izzivu prileti vsaj do leta 1800.", test: (c) => c.bestYear >= 1800 },
  { id: "year-1950", icon: "📻", name: "V 20. stoletje", desc: "V dnevnem izzivu prileti vsaj do leta 1950.", test: (c) => c.bestYear >= 1950 },
  { id: "year-2026", icon: "🏆", name: "Pristanek v sedanjosti", desc: "Prileti do sedanjosti — vseh 5 letnic točno (dnevni izziv ali prosta igra).", test: (c) => isLanding(c.bestYear) || c.perfectGame },
  { id: "all-close", icon: "🧭", name: "Vsestranski", desc: "V eni igri vseh 5 letnic zgreši za največ 10 let.", test: (c) => c.allCloseGame },
  { id: "all-close-5", icon: "⏱️", name: "Švicarska ura", desc: "V eni igri vseh 5 letnic zgreši za največ 5 let.", test: (c) => c.allVeryCloseGame },
  { id: "comeback", icon: "🦅", name: "Feniks", desc: "Prvo letnico zgreši za več kot 100 let, a igro končaj z vsaj 3000 točkami.", test: (c) => c.comeback },
  { id: "archivist", icon: "🗄️", name: "Arhivar", desc: "Iz koledarja odigraj 5 zamujenih izzivov.", test: (c) => c.catchUps >= 5 },
  { id: "seen-100", icon: "🔎", name: "Raziskovalni duh", desc: "Odkrij 100 različnih dogodkov.", test: (c) => c.seenCount >= 100 },
  { id: "seen-300", icon: "🧠", name: "Hodeča enciklopedija", desc: "Odkrij 300 različnih dogodkov.", test: (c) => c.seenCount >= 300 },
  { id: "night-owl", icon: "🦉", name: "Nočni polet", desc: "Dnevni izziv končaj med polnočjo in peto uro zjutraj.", test: (c) => c.nightGame },
  { id: "new-year", icon: "🎆", name: "Novoletni polet", desc: "Dnevni izziv odigraj 1. ali 2. januarja.", test: (c) => c.playedOn("01-01", "01-02") },
  { id: "holiday", icon: "🇸🇮", name: "Praznični polet", desc: "Dnevni izziv odigraj 8. februarja, 27. aprila, 25. junija ali 26. decembra.", test: (c) => c.playedOn("02-08", "04-27", "06-25", "12-26") },
  { id: "freeplay-10", icon: "🔀", name: "Trening dela mojstra", desc: "Odigraj 10 prostih iger.", test: (c) => c.freeplayTotal >= 10 },
  { id: "collector", icon: "🏛️", name: "Zbiratelj mejnikov", desc: "Odkleni vse mejnike v zbirki.", test: (c) => c.unlockedAll },
  { id: "cover-1", icon: "📰", name: "Prva naslovnica", desc: "V Časopisnem Časolovu ugani letnico prvega časopisa.", test: (c) => c.coversFound >= 1 },
  { id: "cover-10", icon: "🗞️", name: "Časopisni zbiralec", desc: "V Časopisnem Časolovu odkrij 10 različnih časopisov.", test: (c) => c.coversFound >= 10 },
  { id: "cover-first", icon: "🔮", name: "Iz prve roke", desc: "Letnico naslovnice dneva ugani v prvem poskusu.", test: (c) => c.coverFirstTry },
  { id: "both-games", icon: "🤝", name: "Dvojni dan", desc: "Odigraj dnevni izziv in naslovnico istega dne.", test: (c) => c.bothGames }
];

function achievementContext(lastGuesses) {
  const daily = Object.entries(state.dailyHistory);
  const games = daily.map(([, e]) => e.guesses || []);
  if (lastGuesses && lastGuesses.length === 5) games.push(lastGuesses);
  const exactCounts = games.map((gs) => gs.filter(isExactGuess).length);
  const within = (years) => games.some((gs) => gs.length === 5 && gs.every((g) => !g.timedOut && g.diff !== null && g.diff <= years));
  const seen = Object.entries(state.seen).filter(([id]) => EVENT_BY_ID.has(id));
  // Izzivi, odigrani na svoj dan (ne kot zamujeni)
  const onTime = daily.filter(([key, e]) => e.completedAt && formatDateKey(new Date(e.completedAt)) === key).map(([key]) => key);
  const covers = window.CasolovNaslovnice.read();
  return {
    daily,
    streak: state.streak,
    anyExact: exactCounts.some((n) => n > 0),
    maxExactInGame: exactCounts.length ? Math.max(...exactCounts) : 0,
    bestYear: daily.length ? Math.max(...daily.map(([, e]) => reachedYearOf(e))) : 0,
    // Pristanek v sedanjosti šteje tudi v prosti igri (5 točnih letnic)
    perfectGame: games.some((gs) => gs.length === 5 && gs.every(isExactGuess)),
    allCloseGame: within(10),
    allVeryCloseGame: within(5),
    exactInRow: games.some((gs) => gs.some((g, i) => i > 0 && isExactGuess(g) && isExactGuess(gs[i - 1]))),
    exactEvents: seen.filter(([, v]) => v.d === 0).map(([id]) => EVENT_BY_ID.get(id)),
    seenCount: seen.length,
    comeback: games.some((gs) => gs.length === 5 && !gs[0].timedOut && gs[0].diff > 100 && gs.reduce((sum, g) => sum + (g.points || 0), 0) >= 3000),
    nightGame: daily.some(([, e]) => e.completedAt && new Date(e.completedAt).getHours() < 5),
    playedOn: (...days) => onTime.some((key) => days.includes(key.slice(5))),
    coversFound: Object.keys(covers.found).length,
    coverFirstTry: Object.values(covers.days).some((x) => x && x.w === true && Array.isArray(x.g) && x.g.length === 1),
    bothGames: daily.some(([key]) => playedNaslovnica(key)),
    catchUps: daily.filter(([key, e]) => e.completedAt && formatDateKey(new Date(e.completedAt)) > key).length,
    freeplayTotal: state.freeplayTotal,
    unlockedAll: state.unlocked.length >= LANDMARKS.length
  };
}

// Vrne na novo odklenjene dosežke (in jih shrani)
function checkAchievements(lastGuesses) {
  const ctx = achievementContext(lastGuesses);
  const fresh = ACHIEVEMENTS.filter((a) => !state.achievements[a.id] && a.test(ctx));
  if (fresh.length === 0) return [];
  const now = Date.now();
  fresh.forEach((a) => (state.achievements[a.id] = now));
  savePersistedState();
  return fresh;
}

// Ob odprtju strani: dosežke iz Časopisnega Časolova objavi kot nove; kar je
// igralec izpolnil že pred dodajanjem novih dosežkov, pa povzame v enem oblačku
const ACHIEVEMENTS_KNOWN_KEY = "casolov_achievements_known";

function catchUpAchievements() {
  const fresh = checkAchievements(null);
  let known = null;
  try {
    known = Number(localStorage.getItem(ACHIEVEMENTS_KNOWN_KEY));
    localStorage.setItem(ACHIEVEMENTS_KNOWN_KEY, String(ACHIEVEMENTS.length));
  } catch {
    /* zasebni način */
  }
  if (fresh.length === 0) return;
  if (known === ACHIEVEMENTS.length) announceAchievements(fresh);
  else
    setTimeout(
      () => showToast(`<span class="toast-k">V igri so novi dosežki</span><strong>✨ Že odklenjenih: ${fresh.length}</strong>`, () => openStatsAt("stats-achievements-head")),
      1200
    );
}

function announceAchievements(list) {
  list = list || [];
  // Največ trije oblački naenkrat; ostale povzame zadnji
  if (list.length > 3) {
    const rest = list.length - 2;
    list = [...list.slice(0, 2), { icon: "✨", name: `in še ${rest} ${rest === 2 ? "dosežka" : rest === 3 || rest === 4 ? "dosežki" : "dosežkov"}` }];
  }
  list.forEach((a, i) =>
    setTimeout(() => {
      showToast(
        `<span class="toast-k">Nov dosežek</span><strong>${a.icon} ${a.name}</strong>`,
        () => openStatsAt("stats-achievements-head")
      );
      if (audio && i === 0) audio.unlockLandmark();
    }, 1200 + i * 900)
  );
}

function renderAchievements() {
  const box = document.getElementById("stats-achievements");
  if (!box) return;
  const done = ACHIEVEMENTS.filter((a) => state.achievements[a.id]).length;
  const head = document.getElementById("achievements-count");
  if (head) head.textContent = `${done} / ${ACHIEVEMENTS.length}`;
  box.innerHTML = ACHIEVEMENTS.map((a) => {
    const at = state.achievements[a.id];
    return `<div class="ach${at ? " done" : ""}" title="${a.desc}">
        <span class="ach-icon" aria-hidden="true">${at ? a.icon : "🔒"}</span>
        <span class="ach-text"><strong>${a.name}</strong><span>${a.desc}</span></span>
      </div>`;
  }).join("");
}

function openStatsAt(sectionId) {
  renderStatsModal();
  openModal("modal-stats");
  const el = document.getElementById(sectionId);
  if (el) setTimeout(() => el.scrollIntoView({ block: "start", behavior: "smooth" }), 250);
}

// ============================================================================
// OBVESTILA (TOAST) IN MODALNA OKNA
// ============================================================================
function showToast(html, onClick) {
  const wrap = document.getElementById("toast-wrap");
  const t = document.createElement("button");
  t.type = "button";
  t.className = "toast";
  t.innerHTML = html;
  t.addEventListener("click", () => {
    t.remove();
    if (onClick) onClick();
  });
  wrap.appendChild(t);
  setTimeout(() => t.classList.add("out"), 4200);
  setTimeout(() => t.remove(), 4700);
}

let lastFocusBeforeModal = null;

function openModal(id) {
  const m = document.getElementById(id);
  lastFocusBeforeModal = document.activeElement;
  m.classList.add("visible");
  const closeBtn = m.querySelector(".btn-close-modal");
  if (closeBtn) setTimeout(() => closeBtn.focus(), 30);
}

function closeModal(id) {
  const m = document.getElementById(id);
  m.classList.remove("visible");
  if (lastFocusBeforeModal && document.contains(lastFocusBeforeModal)) lastFocusBeforeModal.focus();
}

// ============================================================================
// POVEZAVA DOGODKOV (EVENT LISTENERS)
// ============================================================================
document.addEventListener("DOMContentLoaded", () => {
  loadPersistedState();
  window.addEventListener("pageshow", (e) => {
    if (!e.persisted) return;
    syncSharedState();
    catchUpAchievements();
  });
  window.addEventListener("storage", (e) => e.key === STORAGE_KEY && syncSharedState());
  reportVisitAnonymously();
  initSupport();
  document.querySelectorAll("[data-support]").forEach((el) => el.addEventListener("click", () => openSupportModal()));
  catchUpAchievements();
  applyTheme();
  updateTopbarStreak();

  // Inicializiraj oba 60fps Eraly.io Canvas pogona
  menuScene = new EralySceneRenderer("menu-preview-canvas", true);
  gameScene = new EralySceneRenderer("eraly-game-canvas", false);
  startAnimationLoop();
  observeCanvasVisibility();

  // Brskalniki dovolijo zvok šele po prvi interakciji uporabnika
  const unlockAudio = () => {
    if (audio) audio.unlock();
    window.removeEventListener("pointerdown", unlockAudio);
    window.removeEventListener("keydown", unlockAudio);
  };
  window.addEventListener("pointerdown", unlockAudio);
  window.addEventListener("keydown", unlockAudio);

  const soundBtn = document.getElementById("btn-sound-toggle");
  const syncSoundBtn = () => {
    const on = audio ? audio.enabled : false;
    document.getElementById("sound-icon").setAttribute("href", on ? "#i-sound" : "#i-mute");
    soundBtn.setAttribute("aria-pressed", on ? "true" : "false");
    soundBtn.title = on ? "Izklopi zvok in vibracijo" : "Vklopi zvok in vibracijo";
    soundBtn.setAttribute("aria-label", soundBtn.title);
  };
  if (soundBtn) {
    if (!audio) soundBtn.hidden = true;
    syncSoundBtn();
    soundBtn.addEventListener("click", () => {
      if (!audio) return;
      audio.setEnabled(!audio.enabled);
      syncSoundBtn();
    });
  }

  // Ob odprtju prikaži Vstopni meni
  showMenuView();

  // Preklop teme
  document.getElementById("btn-theme-toggle").addEventListener("click", () => {
    state.theme = state.theme === "dark" ? "light" : "dark";
    applyTheme();
    savePersistedState();
  });

  // Gumbi za vrnitev v Vstopni meni
  document.getElementById("btn-home").addEventListener("click", showMenuView);
  document.getElementById("btn-home").addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      e.stopPropagation();
      showMenuView();
    }
  });
  document.getElementById("btn-back-menu").addEventListener("click", showMenuView);
  document.getElementById("btn-summary-back-menu").addEventListener("click", showMenuView);
  document.getElementById("btn-archive-back-menu").addEventListener("click", showMenuView);

  // Gumbi v Vstopnem meniju
  document.getElementById("btn-menu-start-daily").addEventListener("click", () => {
    startDailyGame(formatDateKey(new Date()));
  });

  document.getElementById("btn-menu-start-freeplay").addEventListener("click", () => {
    startFreeplayGame();
  });

  document.getElementById("btn-menu-open-archive").addEventListener("click", () => {
    showArchiveView();
  });

  // Sinhronizacija vnosnega polja in drsnika
  const yearInput = document.getElementById("year-input");
  const slider = document.getElementById("timeline-slider");

  yearInput.addEventListener("input", () => {
    const digits = yearInput.value.replace(/\D/g, "").slice(0, 4);
    if (digits !== yearInput.value) yearInput.value = digits;
    const v = parseInt(digits, 10);
    if (!isNaN(v) && v >= 1 && v <= goalYear) slider.value = yearToPos(v);
    updateSliderBubble();
  });

  // Puščice: ±1, s Shift ±10; PageUp/PageDown ±10
  yearInput.addEventListener("keydown", (e) => {
    const map = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 };
    if (!(e.key in map) || state.roundSubmitted) return;
    e.preventDefault();
    nudgeYear(map[e.key] * (e.shiftKey && Math.abs(map[e.key]) === 1 ? 10 : 1));
  });

  slider.addEventListener("input", () => {
    yearInput.value = String(posToYear(slider.value));
    updateSliderBubble();
  });
  setupFineSlider(slider);
  // Po premiku drsnika ostane fokus na letnici, da tipke in Enter delujejo naprej
  slider.addEventListener("change", () => {
    if (!IS_TOUCH) yearInput.focus({ preventScroll: true });
  });

  // Kolesce miške nad letnico ali drsnikom: ±1 (s Shift ±10)
  [yearInput, slider].forEach((el) =>
    el.addEventListener(
      "wheel",
      (e) => {
        if (state.roundSubmitted || state.view !== "game") return;
        e.preventDefault();
        nudgeYear((e.deltaY < 0 ? 1 : -1) * (e.shiftKey ? 10 : 1));
      },
      { passive: false }
    )
  );

  document.getElementById("timeline-ticks").addEventListener("click", (e) => {
    const tick = e.target.closest("span[data-year]");
    if (!tick) return;
    const y = tick.getAttribute("data-year");
    yearInput.value = y;
    slider.value = yearToPos(Number(y));
    updateSliderBubble();
    if (!IS_TOUCH) yearInput.focus();
  });

  // Številke, natipkane kjerkoli med vprašanjem, gredo v polje za letnico
  document.addEventListener("keydown", (e) => {
    if (state.view !== "game" || state.roundSubmitted) return;
    if (document.activeElement === yearInput || e.ctrlKey || e.metaKey || e.altKey) return;
    if (document.querySelector(".modal-backdrop.visible")) return;
    const tag = (document.activeElement && document.activeElement.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    if (/^[0-9]$/.test(e.key)) {
      e.preventDefault();
      yearInput.focus({ preventScroll: true });
      yearInput.value = (yearInput.value + e.key).slice(-4);
      yearInput.dispatchEvent(new Event("input"));
    } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      nudgeYear((e.key === "ArrowUp" ? 1 : -1) * (e.shiftKey ? 10 : 1));
    }
  });

  // Klik na nebo med poletom preskoči animacijo
  document.getElementById("eraly-canvas-viewport").addEventListener("click", () => {
    if (finale.active) {
      finishFinale(true);
      return;
    }
    if (gameScene) gameScene.skipFlight();
  });
  document.getElementById("finale-skip").addEventListener("click", () => finishFinale(true));

  // Oddaja odgovora in naslednje vprašanje
  document.getElementById("btn-submit-year").addEventListener("click", submitCurrentGuess);
  document.getElementById("btn-next-round").addEventListener("click", advanceToNextRound);

  // Tipka Enter
  document.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      if (state.view !== "game") return;
      const statsOpen = document.getElementById("modal-stats").classList.contains("visible");
      const rulesOpen = document.getElementById("modal-rules").classList.contains("visible");
      const collOpen = document.getElementById("modal-collection").classList.contains("visible");
      if (statsOpen || rulesOpen || collOpen) return;

      const summaryVisible = document.getElementById("summary-panel").classList.contains("visible");
      if (summaryVisible) return;

      e.preventDefault();
      if (!state.roundSubmitted) {
        submitCurrentGuess();
      } else {
        advanceToNextRound();
      }
    }
  });

  // Akcije na končnem povzetku
  document.getElementById("btn-share-result").addEventListener("click", shareResultImage);
  document.getElementById("btn-copy-result").addEventListener("click", shareResultToClipboard);
  updateCountdowns();
  setInterval(updateCountdowns, 1000);
  document.getElementById("btn-summary-play-more").addEventListener("click", () => {
    startFreeplayGame();
  });

  // Modala za statistiko in pravila
  const openStats = () => {
    renderStatsModal();
    openModal("modal-stats");
  };
  document.getElementById("btn-open-stats").addEventListener("click", openStats);
  document.getElementById("btn-streak").addEventListener("click", openStats);
  document.getElementById("btn-open-rules").addEventListener("click", () => openModal("modal-rules"));
  document.getElementById("btn-menu-open-collection").addEventListener("click", () => openCollection());
  document.getElementById("btn-summary-collection").addEventListener("click", () => openCollection());
  document.getElementById("btn-menu-open-history").addEventListener("click", () => openHistory());
  document.getElementById("btn-summary-history").addEventListener("click", () => openHistory());
  // Tiho naknadno odklepanje za igralce z obstoječo zgodovino
  const bestEver = Math.max(0, ...Object.values(state.dailyHistory).map(reachedYearOf));
  LANDMARKS.forEach((lm) => {
    if (landmarkReached(lm, bestEver) && !state.unlocked.includes(lm.type)) state.unlocked.push(lm.type);
  });
  renderCollectionCount();
  renderHistoryCount();

  document.querySelectorAll(".btn-close-modal").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.getAttribute("data-close")));
  });

  document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeModal(backdrop.id);
    });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const open = document.querySelector(".modal-backdrop.visible");
    if (open) closeModal(open.id);
  });

  // Zasebne sobe (rooms.js)
  if (window.CasolovRooms) window.CasolovRooms.init();
  // Šolski način je za zdaj viden samo lastniku (prijava v /statistika)
  if (/^https?:$/.test(location.protocol)) {
    fetch("/api/beta", { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && d.owner && enableSchoolMode())
      .catch(() => {});
  }

  // Povezava iz arhiva: /?izziv=N odpre pretekli dnevni izziv
  const izziv = Number(new URLSearchParams(location.search).get("izziv"));
  if (Number.isInteger(izziv) && izziv >= 1) {
    const key = formatDateKey(new Date(EPOCH_START.getFullYear(), EPOCH_START.getMonth(), EPOCH_START.getDate() + izziv - 1));
    history.replaceState(null, "", location.pathname + location.hash);
    if (key <= formatDateKey(new Date())) startDailyGame(key);
    // zaklenjen izziv: startDailyGame pokaže obvestilo in koledar
  } else {
    announceNaslovnice();
  }
});

// Novost: vabilo v Časopisni Časolov se pokaže enkrat, prvih 30 dni po začetku.
// Ne moti povezav v sobe, vrnitve s plačila in igralcev, ki igro že poznajo.
const NEWS_KEY = "casolov_novost_casopisni";
function announceNaslovnice() {
  const N = window.CasolovNaslovnice;
  const day = N.dayNumber(formatDateKey(new Date()));
  if (day < 1 || day > 30 || location.hash || new URLSearchParams(location.search).has("podpornik")) return;
  try {
    if (localStorage.getItem(NEWS_KEY)) return;
  } catch {
    return; // brez shrambe bi se vabilo ponavljalo ob vsakem obisku
  }
  const { found, days } = N.read();
  if (Object.keys(found).length || Object.keys(days).length) return;
  document.getElementById("news-stay").addEventListener("click", () => closeModal("modal-news"));
  setTimeout(() => {
    if (state.view !== "menu" || document.querySelector(".modal-backdrop.visible")) return;
    try {
      localStorage.setItem(NEWS_KEY, "1");
    } catch {
      return;
    }
    openModal("modal-news");
  }, 900);
}

// ============================================================================
// PODPORNIKI: enkratno plačilo 5 € odklene vse pretekle izzive in neomejeno
// prosto igro v Časolovu in Časopisnem Časolovu. Status je vezan na profil igralca.
// ============================================================================
const SUPPORTER_KEY = "casolov_supporter";
const PLAYER_STORE_KEY = "casolov_player";
let supportCheckoutUrl = null;

function storedPlayer() {
  try {
    const p = JSON.parse(localStorage.getItem(PLAYER_STORE_KEY) || "null");
    return p && p.id && p.token ? p : null;
  } catch {
    return null;
  }
}

function isSupporterLocal() {
  const p = storedPlayer();
  try {
    return !!p && localStorage.getItem(SUPPORTER_KEY) === p.id;
  } catch {
    return false;
  }
}

function canPlayDay(key, todayKey) {
  if (key > todayKey || key < formatDateKey(EPOCH_START)) return false;
  return isSupporterLocal() || isDailyPlayable(key, todayKey);
}

function supportProvider() {
  try {
    return new URL(supportCheckoutUrl).hostname === "buy.stripe.com" ? "Stripe" : "Lemon Squeezy";
  } catch {
    return "plačilni ponudnik";
  }
}

function supportAvailable() {
  return !!supportCheckoutUrl && !isSupporterLocal();
}

function renderSupportEntryPoints() {
  document.querySelectorAll("[data-support]").forEach((el) => {
    if (el.id === "freeplay-support") return;
    el.hidden = !supportAvailable();
  });
  renderFreeplayLimit();
  if (state.view === "archive") renderArchiveGrid();
}

async function refreshSupporter() {
  const p = storedPlayer();
  if (!p) return false;
  try {
    const res = await fetch("/api/me", { headers: { "x-casolov-player": p.token } });
    if (!res.ok) return isSupporterLocal();
    const data = await res.json();
    if (data.supporter) localStorage.setItem(SUPPORTER_KEY, p.id);
    else if (localStorage.getItem(SUPPORTER_KEY) === p.id) localStorage.removeItem(SUPPORTER_KEY);
  } catch {
    /* brez povezave: ostane shranjeno stanje */
  }
  return isSupporterLocal();
}

async function initSupport() {
  try {
    const res = await fetch("/api/support/config");
    if (res.ok) supportCheckoutUrl = (await res.json()).checkoutUrl || null;
  } catch {
    /* ni pomembno */
  }
  await refreshSupporter();
  renderSupportEntryPoints();

  // Vrnitev s plačila: počakaj, da strežnik prejme potrdilo
  if (new URLSearchParams(location.search).get("podpornik") !== null) {
    history.replaceState(null, "", location.pathname + location.hash);
    openSupportModal("waiting");
    for (let i = 0; i < 20 && !isSupporterLocal(); i++) {
      await new Promise((r) => setTimeout(r, 3000));
      await refreshSupporter();
    }
    renderSupportEntryPoints();
    openSupportModal(isSupporterLocal() ? "thanks" : "pending");
  }
}

function openSupportModal(mode = "offer") {
  const body = document.getElementById("support-body");
  if (!body) return;
  const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const perks = `<div class="both-games" role="img" aria-label="Ena podpora odklene obe igri: Časolov in Časopisni Časolov">
      <span><svg class="ic"><use href="#i-calendar" /></svg><b>Časolov</b><small>✓ vključen</small></span>
      <i>+</i>
      <span><svg class="ic"><use href="#i-scroll" /></svg><b>Časopisni</b><small>✓ vključen</small></span>
    </div>
    <ul class="support-perks">
      <li><span>🗓️</span><p><b>Vsi pretekli izzivi in naslovnice</b> odklenjeni</p></li>
      <li><span>♾️</span><p><b>Neomejena prosta igra</b>, ne le ena na dan</p></li>
      <li><span>⭐</span><p>Enkratno plačilo, <b>za vedno</b> — brez naročnine</p></li>
    </ul>`;
  if (mode === "waiting") {
    body.innerHTML = `<p class="support-lead">Preverjam plačilo … To lahko traja nekaj sekund.</p>`;
  } else if (mode === "thanks" || (mode === "offer" && isSupporterLocal())) {
    const p = storedPlayer();
    const link = p ? `${location.origin}/#prenos-${p.token}` : "";
    body.innerHTML = `<p class="support-lead">Hvala za podporo! ⭐ Odklenjeni imaš <b>obe igri</b>.</p>${perks}
      <p class="support-fine"><a href="/naslovnice">Odpri Časopisni Časolov ▸</a></p>
      ${p ? `<div class="support-transfer">
        <p class="st-title">📱 Igraš tudi na drugi napravi?</p>
        <p class="st-text">Podpora je shranjena <b>v tem brskalniku</b>. Da jo dobiš tudi na telefonu ali računalniku, odpri spodnjo povezavo na drugi napravi. Pošlji jo samo sebi in jo shrani — z njo podporo obnoviš tudi, če počistiš brskalnik.</p>
        <div class="st-row">
          <input id="support-transfer-link" readonly value="${esc(link)}" />
          <button type="button" id="support-transfer-copy">Kopiraj</button>
        </div>
      </div>` : ""}
      <p class="support-fine">Povezavo najdeš tudi pozneje: Sobe s prijatelji → »Igraj na drugi napravi«.</p>`;
    const copyBtn = document.getElementById("support-transfer-copy");
    if (copyBtn)
      copyBtn.addEventListener("click", async () => {
        const input = document.getElementById("support-transfer-link");
        try {
          await navigator.clipboard.writeText(input.value);
        } catch {
          input.select();
          document.execCommand && document.execCommand("copy");
        }
        copyBtn.textContent = "Kopirano ✓";
      });
  } else if (mode === "pending") {
    body.innerHTML = `<p class="support-lead">Plačila še nisem prejel.</p>
      <p class="support-fine">Če si plačal, osveži stran čez minuto ali dve. Če se odklepanje ne zgodi, piši prek strani <a href="/stik">Stik</a> in priloži številko naročila iz e-pošte.</p>`;
  } else {
    const p = storedPlayer();
    body.innerHTML = `<p class="support-lead">Obe igri sta <b>brez oglasov</b> in ju ustvarjam sam. Če sta ti všeč, ju podpri z <b>enim plačilom 5 €</b> — denar gre za njuno delovanje (strežnik, domena, nova vprašanja). V zahvalo v obeh dobiš:</p>
      ${perks}
      ${p ? `<p class="support-fine">Podpora se shrani na tvoj profil <b>${esc(p.name)}</b>.</p>` : `<label class="support-name">Izberi vzdevek, na katerega se shrani podpora (vidijo ga le prijatelji v sobah)
        <input id="support-name" maxlength="24" autocomplete="nickname" placeholder="npr. Zgodovinar" /></label>`}
      <button type="button" class="support-pay" id="support-pay">Odkleni obe igri · 5 € enkratno ▸</button>
      <p class="support-error" id="support-error" hidden></p>
      <p class="support-fine">Plačilo varno izvede <b>${supportProvider()}</b>, ki ti pošlje tudi račun. Ob nakupu sprejmeš <a href="/pogoji">pogoje</a>.</p>`;
    document.getElementById("support-pay").addEventListener("click", startSupportCheckout);
  }
  if (!document.getElementById("modal-support").classList.contains("visible")) openModal("modal-support");
}

async function startSupportCheckout() {
  const btn = document.getElementById("support-pay");
  const errEl = document.getElementById("support-error");
  errEl.hidden = true;
  btn.disabled = true;
  try {
    let p = storedPlayer();
    if (!p) {
      const name = (document.getElementById("support-name")?.value || "").trim();
      if (name.length < 2) throw new Error("Vpiši vzdevek (vsaj 2 znaka).");
      const res = await fetch("/api/players", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Profila ni bilo mogoče ustvariti.");
      p = { id: data.player.id, name: data.player.name, token: data.token };
      localStorage.setItem(PLAYER_STORE_KEY, JSON.stringify(p));
    }
    const u = new URL(supportCheckoutUrl);
    if (u.hostname === "buy.stripe.com") u.searchParams.set("client_reference_id", p.id);
    else u.searchParams.set("checkout[custom][player_id]", p.id);
    location.href = u.toString();
  } catch (err) {
    errEl.textContent = err.message;
    errEl.hidden = false;
    btn.disabled = false;
  }
}

// ============================================================================
// MOJA ZGODOVINA: vsi dogodki, ki si jih kdaj ugibal, na enem časovnem traku
// ============================================================================
const EVENT_BY_ID = new Map(SLOVENIAN_EVENTS.map((e) => [e.id, e]));
let historyEra = null;

function mergeSeen(eventId, diff, at) {
  if (!EVENT_BY_ID.has(eventId)) return false;
  const prev = state.seen[eventId];
  const d = typeof diff === "number" ? diff : null;
  if (!prev) {
    state.seen[eventId] = { d, at: at || Date.now() };
    return true;
  }
  if (d !== null && (prev.d === null || d < prev.d)) {
    prev.d = d;
    return true;
  }
  return false;
}

function recordSeen(guesses) {
  let changed = false;
  (guesses || []).forEach((g) => {
    if (mergeSeen(g.eventId, g.timedOut ? null : g.diff, Date.now())) changed = true;
  });
  if (changed) savePersistedState();
}

// Dnevni izzivi, odigrani pred to funkcijo, se dodajo iz zgodovine
function backfillSeen() {
  let changed = false;
  Object.values(state.dailyHistory).forEach((entry) => {
    (entry.guesses || []).forEach((g) => {
      if (mergeSeen(g.eventId, g.timedOut ? null : g.diff, entry.completedAt)) changed = true;
    });
  });
  if (changed) savePersistedState();
}

function renderHistoryCount() {
  const n = Object.keys(state.seen).length;
  const el = document.getElementById("history-count");
  if (el) el.textContent = `${n} / ${SLOVENIAN_EVENTS.length} dogodkov odkritih`;
  const bar = document.getElementById("history-bar");
  if (bar) bar.style.width = `${(n / SLOVENIAN_EVENTS.length) * 100}%`;
}

function seenMark(d) {
  if (d === null || d === undefined) return { cls: "tier-timeout", emoji: "⏰" };
  const t = tierForPoints(unifiedPoints(d), d);
  return { cls: t.tier, emoji: t.emoji };
}

function openHistory(era) {
  const seenIds = Object.keys(state.seen).filter((id) => EVENT_BY_ID.has(id));
  const seenEvents = seenIds.map((id) => ({ ev: EVENT_BY_ID.get(id), ...state.seen[id] }));
  const exact = seenEvents.filter((s) => s.d === 0).length;
  document.getElementById("history-summary").textContent = seenEvents.length
    ? `${seenEvents.length} od ${SLOVENIAN_EVENTS.length} dogodkov odkritih · ${exact} v nulo`
    : "Še nič odkritega — odigraj izziv in tvoja zgodovina se začne polniti.";

  if (era) historyEra = era;
  if (!historyEra) {
    const latest = seenEvents.sort((a, b) => (b.at || 0) - (a.at || 0))[0];
    historyEra = latest ? latest.ev.era : 1;
  }

  // Trak: 5 obdobij enake širine, pike po letnici znotraj obdobja
  const track = document.getElementById("history-track");
  track.innerHTML = SLOVENIAN_ERAS.map((er) => {
    const inEra = seenEvents.filter((s) => s.ev.era === er.id);
    const total = SLOVENIAN_EVENTS.filter((e) => e.era === er.id).length;
    const span = Math.max(1, er.maxYear - er.minYear);
    const dots = inEra
      .map((s) => {
        const x = 5 + ((s.ev.year - er.minYear) / span) * 90;
        return `<i class="ht-dot ${seenMark(s.d).cls}" style="left:${x.toFixed(2)}%"></i>`;
      })
      .join("");
    return `<button type="button" class="ht-era${er.id === historyEra ? " active" : ""}" data-era="${er.id}" style="--era:${er.color}" aria-pressed="${er.id === historyEra}">
        <span class="ht-bar">${dots}</span>
        <span class="ht-code">${er.code}</span>
        <span class="ht-range">${er.rangeText}</span>
        <span class="ht-num">${inEra.length}/${total}</span>
      </button>`;
  }).join("");
  track.querySelectorAll(".ht-era").forEach((b) => b.addEventListener("click", () => openHistory(Number(b.dataset.era))));

  const er = SLOVENIAN_ERAS.find((e) => e.id === historyEra);
  const list = seenEvents.filter((s) => s.ev.era === historyEra).sort((a, b) => a.ev.year - b.ev.year || a.ev.id.localeCompare(b.ev.id));
  const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  document.getElementById("history-list").innerHTML =
    `<h4 class="hl-head" style="--era:${er.color}">${er.code}. ${esc(er.name)}</h4>` +
    (list.length
      ? `<ol class="hl-items">${list
          .map((s) => {
            const m = seenMark(s.d);
            const res = s.d === null ? "potekel čas" : s.d === 0 ? "v nulo!" : `najbolje ±${s.d} ${formatYearsWord(s.d)}`;
            return `<li class="hl-item ${m.cls}">
              <span class="hl-year">${s.ev.year}</span>
              <span class="hl-body"><b>${esc(s.ev.title)}</b><small>${m.emoji} ${res}</small></span>
            </li>`;
          })
          .join("")}</ol>`
      : `<p class="hl-empty">Iz tega obdobja še nisi ugibal nobenega dogodka.</p>`);

  if (!document.getElementById("modal-history").classList.contains("visible")) openModal("modal-history");
}
