// Naslovnice: skupna pravila za stran /naslovnice, glavno igro in strežnik (worker)
(() => {
  // Dan, ko izide naslovnica #1
  const EPOCH = "2026-12-29";
  // Vrstni red dnevnih naslovnic. Nove dodaj NA KONEC: pridejo na vrsto takoj, ko
  // se obstoječe iztečejo; ko zmanjka novih, se seznam začne znova.
  const ORDER = [
    "stajerc", "brencelj", "kmetski", "narod89a", "naprej03b", "novice82", "dolenjske00", "ptujski21",
    "edinost27", "novadoba", "soca88", "amer41", "list29", "poned35", "skrat", "ilustr26b",
    "narod", "dom", "naprej10", "novice98", "dolenjske", "edinost", "slovenka99b", "ptujski",
    "soca75", "kmetski36", "novadoba07", "amer27", "skrat84", "murska", "narod89b", "naprej",
    "novice", "domovina21", "dolenjske14", "edinost25", "slovenka", "list30", "soca", "slovenec-a",
    "ptujski19", "gospodar", "skrat85", "kmetski27", "narod39", "naprej03a", "novice55", "novadoba08",
    "dolenjske17", "edinost10", "slovenka99a", "ilustr26a", "soca09", "domovina20", "poned38"
  ];
  const MAX = 5; // poskusov
  const HINTS = 3;
  const MIN_YEAR = 1840;
  const MAX_YEAR = 1950;
  const STORE = "casolov_naslovnice"; // { days: { datum: { id, g, h, p, w, sent } }, found: { id: datum } }

  const utc = (key) => {
    const [y, m, d] = key.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  const dateKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const shiftKey = (key, days) => new Date(utc(key) + days * 86400000).toISOString().slice(0, 10);
  const dayNumber = (key) => Math.round((utc(key) - utc(EPOCH)) / 86400000) + 1;
  const dailyId = (key) => {
    const n = dayNumber(key) - 1;
    return ORDER[((n % ORDER.length) + ORDER.length) % ORDER.length];
  };

  // Zadetek prinese vsaj 10 točk; brez zadetka šteje najbližji poskus (leto mimo 9 … deset let ali več 0)
  const points = (year, guesses, hints) =>
    guesses.includes(year)
      ? Math.max(10, 120 - 20 * guesses.length - 10 * hints)
      : guesses.length ? Math.max(0, 10 - Math.min(...guesses.map((g) => Math.abs(g - year)))) : 0;
  const emojis = (year, guesses) => guesses.map((g) => (g === year ? "✅" : g < year ? "⬆️" : "⬇️")).join("") + (guesses.includes(year) ? "" : "❌");

  // Preveri in točkuje končano igro; ob neveljavnih podatkih vrne null
  function score(year, guesses, hints) {
    if (!Array.isArray(guesses) || guesses.length < 1 || guesses.length > MAX) return null;
    if (!Number.isInteger(hints) || hints < 0 || hints > HINTS) return null;
    if (guesses.some((g) => !Number.isInteger(g) || g < MIN_YEAR || g > MAX_YEAR)) return null;
    const hit = guesses.indexOf(year);
    if (hit === -1 ? guesses.length !== MAX : hit !== guesses.length - 1) return null;
    const won = hit !== -1;
    return { won, points: points(year, guesses, hints), emojis: emojis(year, guesses) };
  }

  function read() {
    let o = null;
    try {
      o = JSON.parse(localStorage.getItem(STORE));
    } catch {
      /* zasebni način */
    }
    return { days: (o && o.days) || {}, found: (o && o.found) || {} };
  }

  // Kartici za izbiro igre na telefonu: stanje današnjih iger in oznaka »Novo«
  function gameCards(mainPlayed) {
    const { days, found } = read(), key = dateKey(), t = days[key];
    const played = !!(t && Object.hasOwn(t, "p"));
    const set = (k, f) => document.querySelectorAll(`[data-game="${k}"]`).forEach(f);
    set("casolov", (e) => (e.textContent = mainPlayed ? "Danes odigrano ✓" : "Dnevni izziv"));
    set("casopisni", (e) => (e.textContent = played ? "Danes odigrano ✓" : `Naslovnica #${dayNumber(key)}`));
    set("novo", (e) => (e.hidden = !!(Object.keys(days).length || Object.keys(found).length)));
    return played;
  }

  // Kartice zbirke (stran Naslovnice in okno Zbirka v glavni igri)
  // Neodkritih ne naštejemo, ker bi mesto med letnicami izdajalo odgovor
  function cards(pages, found) {
    const have = pages.filter((p) => found[p.id]).sort((a, b) => a.year - b.year);
    const left = pages.length - have.length;
    const word = left % 100 === 1 ? "neodkrit časopis" : left % 100 === 2 ? "neodkrita časopisa" : left % 100 === 3 || left % 100 === 4 ? "neodkriti časopisi" : "neodkritih časopisov";
    return (
      have
        .map((p) => `<article class="coll-card"><img class="coll-thumb coll-photo" src="/${p.mini}" alt="" loading="lazy" /><div class="coll-body"><div class="coll-year">${p.year}</div><div class="coll-name">${p.paper}</div></div></article>`)
        .join("") +
      (left ? `<article class="coll-card locked"><div class="coll-thumb coll-photo" aria-hidden="true">?</div><div class="coll-body"><div class="coll-year">še ${left}</div><div class="coll-name">${word}</div></div></article>` : "")
    );
  }

  globalThis.CasolovNaslovnice = { EPOCH, ORDER, MAX, HINTS, MIN_YEAR, MAX_YEAR, STORE, dateKey, shiftKey, dayNumber, dailyId, points, emojis, score, read, cards, gameCards };
})();
