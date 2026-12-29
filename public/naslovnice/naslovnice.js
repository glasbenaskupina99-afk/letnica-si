// Naslovnice: dnevna naslovnica in prosta igra (ugibanje letnice v petih poskusih)
(() => {
  const N = globalThis.CasolovNaslovnice;
  const $ = (i) => document.getElementById(i);
  const { MAX, MIN_YEAR: A, MAX_YEAR: B } = N;
  const ROUNDS = 5;
  const KEY = "letnica-v1"; // prosta igra
  const MAIN = "letnica_si_state_v2"; // stanje glavne igre: tema in dnevni niz
  const ic = (n) => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
  const form = (n, a) => a[n % 100 === 1 ? 0 : n % 100 === 2 ? 1 : n % 100 === 3 || n % 100 === 4 ? 2 : 3];
  const pt = (n) => `${n} ${form(n, ["točka", "točki", "točke", "točk"])}`;
  const load = (k) => {
    try {
      return JSON.parse(localStorage.getItem(k));
    } catch {
      return null;
    }
  };
  const store = (k, v) => {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {
      /* zasebni način: igra deluje do osvežitve */
    }
  };

  let P = []; // naslovnice
  let S = null; // prosta igra
  let D = N.read(); // dnevne igre in zbirka
  let day = N.dateKey();
  let mode = "d"; // "d" = naslovnica dneva, "f" = prosta igra
  let playing = false; // false = začetni zaslon ali koledar
  let cal = false; // koledar preteklih naslovnic
  let pick = null; // datum pretekle naslovnice, odprte iz koledarja (null = današnja)
  let view = { id: null, n: 1, k: -1 }; // odprta stran časopisa in namig, označen na njej

  const today = () => D.days[day];
  const shown = () => pick || day; // datum odprte naslovnice dneva
  const that = () => D.days[shown()];
  const G = () => (mode === "d" ? that() : S); // trenutna igra: g = poskusi, h = namigi, v = izbrana letnica
  const page = (id) => P.find((p) => p.id === id);
  const cur = () => page(mode === "d" ? that().id : S.ids[S.r]);
  const over = (id, g) => g.includes(page(id).year) || g.length >= MAX;
  const won = () => G().g.includes(cur().year);
  const done = () => over(cur().id, G().g);
  const pts = () => N.points(cur().year, G().g, G().h);
  const lim = () => {
    const y = cur().year;
    return [Math.max(A, ...G().g.filter((g) => g < y).map((g) => g + 1)), Math.min(B, ...G().g.filter((g) => g > y).map((g) => g - 1))];
  };
  const save = () => {
    store(KEY, S);
    store(N.STORE, D);
  };

  // ------------------------------------------------------------ začetek igre
  function openDay() {
    day = N.dateKey();
    openKey(day);
  }
  function openKey(key) {
    if (!D.days[key] || !page(D.days[key].id)) D.days[key] = { id: N.dailyId(key), g: [], h: 0, v: null };
  }
  // Pravilo je enako kot v Časolovu: zamujeni dan je odprt le še naslednji dan, podpornikom vsi
  function supporter() {
    const p = load("casolov_player");
    try {
      return !!(p && p.id && p.token) && localStorage.getItem("casolov_supporter") === p.id;
    } catch {
      return false;
    }
  }
  const finishedDay = (key) => !!(D.days[key] && page(D.days[key].id) && over(D.days[key].id, D.days[key].g));
  const canPlay = (key) => key >= N.EPOCH && key <= day && (key >= N.shiftKey(day, -1) || supporter());
  // Prosta igra: ena na dan (šteje dan, ko je začeta), podpornikom neomejeno
  const freeDone = () => S.r === S.ids.length - 1 && over(S.ids[S.r], S.g);
  const freeLocked = () => freeDone() && S.d === N.dateKey() && !supporter();
  const startFree = () => mode === "f" && !S.d && (S.d = N.dateKey());
  function toMidnight() {
    const now = new Date(), min = Math.ceil((new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) - now) / 60000);
    return `${min >= 60 ? `${Math.floor(min / 60)} h ` : ""}${min % 60} min`;
  }
  let checkout = null; // povezava za nakup podpore; null = nakup ni na voljo
  const canBuy = () => !!checkout && !supporter();
  const dailyOpen = () => !over(today().id, today().g);

  function mix(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = (Math.random() * (i + 1)) | 0;
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  // Prosta igra ne pokaže današnje naslovnice, dokler dnevna igra ni končana
  function fresh(o) {
    o = o || {};
    const all = P.filter((p) => !dailyOpen() || p.id !== today().id);
    const old = o.seen || [];
    const unseen = all.filter((p) => !old.includes(p.id));
    const rest = all.filter((p) => old.includes(p.id) && !(o.ids || []).includes(p.id));
    const years = [];
    const ids = [...mix(unseen), ...mix(rest)] // najprej še nevidene
      .filter((p) => !years.includes(p.year) && years.push(p.year)) // v eni igri se letnica ne ponovi
      .slice(0, ROUNDS)
      .map((p) => p.id);
    const seen = unseen.every((p) => ids.includes(p.id)) ? [] : old; // vse videne: nov krog
    return { ids, seen: [...seen, ...ids], log: [], r: 0, g: [], h: 0, sum: 0, best: o.best || 0, v: null, d: null };
  }

  // ------------------------------------------------------------------- izris
  function setY(v) {
    v = Math.min(B, Math.max(A, Math.round(v) || A));
    $("y").value = $("sl").value = G().v = v;
  }

  function hintItem(h, i) {
    const li = document.createElement("li");
    li.innerHTML = `<button type="button" aria-label="Povečaj izrezek"><img alt="Izrezek iz časopisa, stran ${h.page}" width="${h.w}" height="${h.h}" /></button><p><b>Stran ${h.page}.</b> <span></span></p>`;
    li.querySelector("img").src = h.img;
    li.querySelector("span").textContent = h.text;
    li.querySelector("button").onclick = () => {
      turn(h.page, i);
      phone() ? hintCard(i) : zoomPage();
    };
    return li;
  }

  // ---------------------------------------------------------- listanje po številki
  // Odklenjeni so namigi, ki jih je igralec vzel; po koncu igre vsi
  const open = () => cur().hints.slice(0, done() ? N.HINTS : G().h);
  const leaf = () => cur().pages.find((p) => p.n === view.n);
  const marks = () =>
    open()
      .filter((h) => h.page === view.n)
      .map(({ box: [x, y, w, h] }) => `<div class="np-mark" style="left:${x}%;top:${y}%;width:${w}%;height:${h}%"></div>`)
      .join("");
  const setMarks = (sheet) => {
    sheet.querySelectorAll(".np-mark").forEach((m) => m.remove());
    sheet.insertAdjacentHTML("beforeend", marks());
  };

  // V oknu se vidi le del strani: premaknemo jo tako, da je označeno mesto na sredini
  function place() {
    const sheet = $("sheet"), h = view.k >= 0 && cur().hints[view.k];
    const room = $("win").clientHeight - parseFloat(getComputedStyle($("win")).paddingTop);
    const mid = h ? ((h.box[1] + h.box[3] / 2) / 100) * sheet.offsetHeight : 0;
    const y = Math.max(0, Math.min(mid - room / 2, sheet.offsetHeight - room));
    sheet.style.setProperty("--y", -y + "px");
    sheet.style.transform = `translateY(${-y}px)`;
  }

  function turn(n, k = -1) {
    const other = view.n !== n;
    view = { id: cur().id, n, k };
    if (other) {
      $("sheet").classList.remove("turn");
      void $("sheet").offsetWidth;
      $("sheet").classList.add("turn");
    }
    drawPaper();
  }

  function drawPaper() {
    const c = cur(), free = open();
    if (view.id !== c.id || (view.n !== 1 && !free.some((h) => h.page === view.n))) view = { id: c.id, n: 1, k: -1 };
    const src = view.n === 1 ? c.src : leaf().img;
    if ($("pic").getAttribute("src") !== src) $("pic").src = src;
    $("pic").alt = view.n === 1 ? "Naslovnica starega časopisa z zakritim datumom" : `Stran ${view.n} iste številke z označenim namigom`;
    setMarks($("sheet"));
    place();
    const leaves = [{ n: 1, mini: `naslovnice/strani/${c.id}-1-m.webp` }, ...c.pages];
    $("strip").innerHTML = leaves
      .map(({ n, mini }) => {
        const locked = n !== 1 && !free.some((h) => h.page === n);
        const name = n === 1 ? "Prva" : `Str. ${n}`;
        return `<button type="button" class="np-leaf${locked ? " locked" : ""}${n === view.n ? " active" : ""}" data-n="${n}" aria-pressed="${n === view.n}"${locked ? ` aria-label="Stran ${n}, zaklenjena"` : ""}><img src="${mini}" alt="" />${locked ? ic("lock") : ""}${name}</button>`;
      })
      .join("");
  }
  $("pic").onload = place;
  addEventListener("resize", () => P.length && place());
  $("strip").onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const n = +b.dataset.n;
    if (b.classList.contains("locked")) {
      say(`Stran ${n} odkleneš z namigom.`);
      $("hint").scrollIntoView({ block: "center", behavior: calm() ? "auto" : "smooth" });
      return $("hint").focus({ preventScroll: true });
    }
    const k = open().findLastIndex((h) => h.page === n);
    turn(n, k);
    if (phone() && k >= 0) return hintCard(k);
    $("strip").querySelector(`[data-n="${n}"]`).focus({ preventScroll: true });
  };

  function streak() {
    const m = load(MAIN) || {};
    return m.lastCompletedDate === day || m.lastCompletedDate === N.shiftKey(day, -1) ? m.streak || 0 : 0;
  }

  function draw() {
    const c = cur(), s = G(), d = done(), daily = mode === "d", [lo, hi] = lim();
    const pc = (v) => ((v - A) / (B - A)) * 100 + "%";
    for (const [id, on] of [["tab-d", daily && !pick], ["tab-f", !daily]]) {
      $(id).classList.toggle("active", on);
      $(id).setAttribute("aria-pressed", on);
    }

    $("dots").hidden = daily;
    $("back-t").textContent = daily && pick ? "Koledar" : "Začetni zaslon";
    if (daily) {
      const n = streak();
      $("stat").textContent = `Naslovnica #${N.dayNumber(shown())}` + (pick ? ` · ${dateText(pick)}` : n ? ` · niz ${n} ${form(n, ["dan", "dneva", "dnevi", "dni"])}` : "");
    } else {
      $("stat").textContent = pt(S.sum + (d ? pts() : 0)) + (S.best ? ` · rekord ${S.best}` : "");
      const log = [...S.log];
      if (d) log[S.r] = won();
      $("dots").innerHTML = S.ids.map((_, i) => `<div class="round-dot ${log[i] === true ? "ok" : log[i] === false ? "no" : ""} ${i === S.r ? "current" : ""}">${i + 1}</div>`).join("");
      $("dots").setAttribute("aria-label", `Naslovnica ${S.r + 1} od ${S.ids.length}`);
    }

    drawPaper();
    $("paper").textContent = c.paper;
    const n = MAX - s.g.length;
    $("left").textContent = d ? "" : `Katerega leta je izšel? Še ${n} ${form(n, ["poskus", "poskusa", "poskusi", "poskusov"])}.`;
    $("tries").innerHTML = Array.from({ length: MAX }, (_, i) => {
      const g = s.g[i];
      if (g == null) return d ? "" : `<li class="${i === s.g.length ? "next" : "no"}">${i + 1}. poskus</li>`;
      if (g === c.year) return `<li class="ok">${ic("check")}<b>${g}</b>Zadetek</li>`;
      const up = g < c.year;
      return `<li class="${up ? "up" : "down"}">${ic(up ? "up" : "down")}<b>${g}</b>Letnica je ${up ? "višja" : "nižja"}${Math.abs(g - c.year) <= 3 ? ", čisto blizu" : ""}</li>`;
    }).join("");

    $("f").hidden = d;
    $("end").hidden = $("facts").hidden = !d;
    $("lo").textContent = A;
    $("hi").textContent = B;
    $("mid").textContent = `Možno: ${lo}–${hi}`;
    $("span").style.left = pc(lo);
    $("span").style.width = ((hi - lo) / (B - A)) * 100 + "%";
    $("marks").innerHTML = s.g.map((g) => `<i style="left:${pc(g)}"></i>`).join("");

    // Po koncu se pokažejo vsi izrezki, tudi neuporabljeni
    const count = d ? N.HINTS : s.h;
    const box = $("hints");
    if (box.dataset.k !== c.id || box.children.length > count) {
      box.replaceChildren();
      box.dataset.k = c.id;
    }
    for (let i = box.children.length; i < count; i++) box.append(hintItem(c.hints[i], i));
    $("hints-t").hidden = !d;
    if (d) $("facts").append($("clips"));
    else $("hintbox").prepend($("clips"));
    $("hintbox").hidden = d;
    const k = N.HINTS - s.h;
    $("hint").hidden = d;
    $("hint").disabled = !k;
    $("hint").textContent = k ? `${s.h ? "Naslednji namig" : "Namig"} (−10 točk, še ${k})` : "Ni več namigov";

    setY(s.v == null ? (A + B) / 2 : s.v);
    if (d) drawEnd(c, s, daily);
    drawStart();
    drawCollection();
    if (cal) drawCalendar();
    save();
  }

  function drawStart() {
    $("start").hidden = playing || cal;
    $("cal").hidden = !cal;
    $("game").hidden = !playing;
    const t = today(), d = !dailyOpen(), won = d && t.g.includes(page(t.id).year), n = streak();
    const [y, m, dd] = day.split("-").map(Number);
    $("go-tag").textContent = `Naslovnica #${N.dayNumber(day)} · ${d ? `odigrano, ${won ? t.g.length : "X"}/${MAX}` : `${dd}. ${m}. ${y}`}`;
    $("go-title").textContent = d ? "Ugani letnico časopisa" : t.g.length || t.h ? "Nadaljuj z ugibanjem" : "Igraj naslovnico dneva";
    $("s-found").textContent = `${P.filter((p) => D.found[p.id]).length} od ${P.length}`;
    $("s-streak").textContent = `${n} ${form(n, ["dan", "dneva", "dnevi", "dni"])}`;
    $("s-best").textContent = pt(S.best);
    N.gameCards(!!((load(MAIN) || {}).dailyHistory || {})[N.dateKey()]);
    const going = !freeDone() && (S.r || S.g.length || S.h), locked = freeLocked();
    $("go-f").disabled = locked;
    document.querySelectorAll("[data-support]").forEach((e) => (e.hidden = !canBuy()));
    $("free-support").hidden = !(locked && canBuy());
    $("s-freebtn").textContent = locked ? `Nova igra čez ${toMidnight()}` : going ? "Nadaljuj prosto igro" : "Začni prosto igro";
    $("s-free").textContent = locked ? `Današnja prosta igra je odigrana: ${pt(S.sum + N.points(page(S.ids[S.r]).year, S.g, S.h))}.` : going ? `Si pri ${S.r + 1}. naslovnici od ${ROUNDS}.` : `${supporter() ? "⭐ Neomejeno" : "Ena igra na dan"}, največ ${100 * ROUNDS} točk. Današnja naslovnica se ne pojavi, dokler je ne odigraš.`;
  }

  function drawEnd(c, s, daily) {
    const w = won(), last = !daily && S.r === S.ids.length - 1, t = daily ? 0 : S.sum + pts();
    $("verdict").className = "verdict " + (w ? (s.g.length === 1 ? "v-gold" : "v-hot") : "v-timeout");
    $("tag").textContent = w ? `Zadetek v ${s.g.length}. poskusu` : "Tokrat ni šlo. Pravilna letnica je";
    $("ans").textContent = c.year;
    $("res").textContent = `${c.date} · ${pt(pts())}${!w && pts() ? " za bližino" : ""}`;
    $("total").textContent = last ? `Končni rezultat: ${t} od ${100 * S.ids.length}${S.rec ? ", nov rekord!" : ""}` : "";
    $("about").textContent = c.about;
    $("story").textContent = c.story;
    $("daily-end").hidden = !daily;
    // Po porabljeni prosti igri gumb ponudi podporo ali le pove, kdaj bo nova
    const locked = !(daily && pick) && (daily || last) && freeLocked();
    $("next").textContent = daily && pick ? "Nazaj na koledar" : locked ? (canBuy() ? "⭐ Neomejena prosta igra · 5 € enkratno" : `Nova prosta igra čez ${toMidnight()}`) : daily ? "Igraj prosto igro" : last ? "Nova igra" : "Naslednja naslovnica";
    $("next").disabled = locked && !canBuy();
    $("next").className = daily || locked ? "btn-secondary-action" : "btn-next-round";
    if (daily) {
      $("emo").textContent = N.emojis(c.year, s.g);
      $("timer").hidden = !!pick;
      $("rooms").hidden = !!pick && pick !== N.shiftKey(day, -1); // v sobah šteta danes in včeraj
      tick();
      drawRooms();
    }
  }

  function drawCollection() {
    const n = P.filter((p) => D.found[p.id]).length;
    $("coll-n").textContent = `${n} od ${P.length}`;
    const key = Object.keys(D.found).join();
    if ($("coll").dataset.k !== key) {
      $("coll").innerHTML = N.cards(P, D.found);
      $("coll").dataset.k = key;
    }
  }

  // -------------------------------------------------------- povezava s Časolovom
  function finished() {
    const c = cur();
    if (won()) D.found[c.id] = D.found[c.id] || N.dateKey();
    if (mode === "f" && freeDone()) {
      const t = S.sum + pts();
      S.rec = t > S.best;
      S.best = Math.max(S.best, t);
    }
    report("play", { mode: mode === "d" ? "daily" : "freeplay", date: mode === "d" ? shown() : undefined, page: c.id, guesses: G().g, hints: G().h });
    if (mode !== "d") return;
    Object.assign(that(), { p: pts(), w: won() });
    // Naslovnica dneva podaljša isti niz kot dnevni izziv; dan šteje le enkrat
    if (!pick && day === N.dateKey()) {
      const m = load(MAIN) || {};
      if (m.lastCompletedDate !== day) {
        m.streak = m.lastCompletedDate === N.shiftKey(day, -1) ? (m.streak || 0) + 1 : 1;
        m.lastCompletedDate = day;
        store(MAIN, m);
      }
    }
    save();
    sendResults();
  }

  // Anonimna statistika (samo na strežniku igre); napaka ne vpliva na igro
  function report(what, body) {
    if (!/^https?:$/.test(location.protocol) || window.claude) return;
    fetch(`/api/naslovnica/${what}`, { method: "POST", keepalive: true, ...(body && { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) }).catch(() => {});
  }

  let sending = false;
  async function sendResults() {
    const player = load("casolov_player");
    if (!player || !player.token || sending) return;
    sending = true;
    for (const key of [N.shiftKey(N.dateKey(), -1), N.dateKey()]) {
      const r = D.days[key];
      if (!r || r.sent || !page(r.id) || !over(r.id, r.g)) continue;
      try {
        const res = await fetch("/api/naslovnica", {
          method: "POST",
          headers: { "content-type": "application/json", "x-casolov-player": player.token },
          body: JSON.stringify({ date: key, guesses: r.g, hints: r.h })
        });
        if (res.ok && (await res.json()).result) {
          r.sent = true;
          store(N.STORE, D);
        }
      } catch {
        /* poskusimo ob naslednjem obisku */
      }
    }
    sending = false;
    if (mode === "d" && done()) drawRooms();
  }

  function drawRooms() {
    const player = load("casolov_player");
    const room = load("casolov_last_room");
    $("rooms").href = player && room ? `/#soba-${room}` : "/#sobe";
    $("rooms").textContent = that().sent ? "Rezultat je v tvojih sobah. Primerjaj se s prijatelji" : "Tekmuj s prijatelji v zasebni sobi";
  }

  function tick() {
    $("timer").textContent = `Nova naslovnica čez ${toMidnight()}`;
  }
  function dayCheck() {
    if (!P.length) return;
    if (N.dateKey() !== day && (mode === "f" || pick || done() || !today().g.length)) {
      openDay();
      if (S.ids.slice(S.r).includes(today().id) && dailyOpen()) S = fresh(S);
      if (!pick) say("");
      draw();
    } else if (!playing) drawStart();
    else if (done()) draw();
  }
  setInterval(dayCheck, 30000);
  document.addEventListener("visibilitychange", () => document.hidden || dayCheck());

  // ------------------------------------------------------------------ dejanja
  const say = (t) => ($("msg").textContent = t);
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  $("f").onsubmit = (e) => {
    e.preventDefault();
    if (done()) return;
    const v = +$("y").value, [lo, hi] = lim(), y = cur().year;
    if (!Number.isInteger(v) || v < A || v > B) return say(`Vpiši letnico med ${A} in ${B}.`);
    if (v < lo || v > hi) return say(`To je že izključeno. Letnica je med ${lo} in ${hi}.`);
    startFree();
    G().g.push(v);
    if (!done()) {
      const [a, b] = lim();
      setY(v < y ? Math.min(b, Math.max(a, v + 5)) : Math.max(a, Math.min(b, v - 5)));
      say(v < y ? "Višje. Časopis je novejši." : "Nižje. Časopis je starejši.");
    } else {
      say("");
      finished();
    }
    draw();
    if (done()) $("end").scrollIntoView({ block: innerWidth <= 760 ? "start" : "nearest", behavior: calm() ? "auto" : "smooth" });
  };
  $("hint").onclick = () => {
    if (G().h >= N.HINTS || done()) return;
    startFree();
    const k = G().h++;
    say("");
    turn(cur().hints[k].page, k);
    draw();
    // Na telefonu je časopis nad obrazcem, zato se izrezek in razlaga odpreta skupaj na kartici
    if (phone()) return hintCard(k);
    const behavior = calm() ? "auto" : "smooth";
    const last = $("hints").lastElementChild;
    // Na računalniku pokažemo izrezek, a le toliko, da označena stran ob njem ostane vidna
    const need = Math.max(0, last.getBoundingClientRect().bottom + 16 - innerHeight);
    scrollBy({ top: Math.min(need, $("win").getBoundingClientRect().top - 80), behavior });
  };
  // Kartica namiga (telefon): izrezek z razlago; »Cela stran« odpre stran z označenim mestom
  const phone = () => innerWidth <= 760;
  function hintCard(k) {
    const h = cur().hints[k];
    $("hc-t").textContent = `Namig ${k + 1} od ${N.HINTS}`;
    $("hc-p").textContent = `stran ${h.page}`;
    Object.assign($("hc-img"), { width: h.w, height: h.h, src: h.img, alt: `Izrezek iz časopisa, stran ${h.page}` });
    $("hc-text").textContent = h.text;
    $("hc-x").textContent = done() ? "Zapri" : "Nazaj k ugibanju";
    if (!$("hintcard").open) $("hintcard").showModal();
  }
  $("hc-page").onclick = () => zoomPage();
  $("hc-x").onclick = () => $("hintcard").close();
  $("hintcard").onclick = (e) => e.target === $("hintcard") && e.clientY < $("hintcard").getBoundingClientRect().top && $("hintcard").close();
  $("hintcard").onclose = () => done() || $("f").scrollIntoView({ block: "nearest", behavior: calm() ? "auto" : "smooth" });

  // Zaslon je zapisan v naslovu (#dnevna, #prosta), da delujeta gumb Nazaj in osvežitev
  // #koledar je seznam preteklih, #dnevna-2027-01-05 pa pretekla naslovnica
  const HASH = { "#dnevna": "d", "#prosta": "f", "#koledar": "k" };
  function fromHash() {
    const key = (/^#dnevna-(\d{4}-\d\d-\d\d)$/.exec(location.hash) || [])[1];
    if (!key) return [HASH[location.hash]];
    return key === day ? ["d"] : canPlay(key) || finishedDay(key) ? ["d", key] : ["k"];
  }
  function setScreen(m, key) {
    cal = m === "k";
    playing = !!m && !cal;
    if (playing) mode = m;
    pick = key || null;
    if (pick) openKey(pick);
  }
  function show(m, key) {
    if (m === "f" && freeDone() && !freeLocked()) S = fresh(S); // končana igra se umakne novi
    const was = playing;
    setScreen(m, key);
    try {
      const url = key ? `#dnevna-${key}` : m === "k" ? "#koledar" : m === "d" ? "#dnevna" : m === "f" ? "#prosta" : location.pathname + location.search;
      history[was && playing ? "replaceState" : "pushState"](null, "", url);
    } catch {
      /* okolje brez zgodovine */
    }
    say("");
    draw();
    scrollTo(0, 0);
    intro();
  }
  addEventListener("popstate", () => {
    if (!P.length) return;
    for (const i of ["dlg", "hintcard", "stats", "rules", "intro", "support"]) if ($(i).open) $(i).close();
    setScreen(...fromHash());
    say("");
    draw();
    scrollTo(0, 0);
  });
  $("tab-d").onclick = $("go-d").onclick = () => P.length && show("d");
  $("tab-f").onclick = $("go-f").onclick = () => P.length && show("f");
  $("go-k").onclick = () => P.length && show("k");
  $("cal-back").onclick = () => show(null);
  $("back").onclick = () => show(mode === "d" && pick ? "k" : null);
  $("next").onclick = () => {
    if (mode === "d" && pick) return show("k");
    if (freeLocked()) return openSupport();
    if (mode === "f" && !freeDone()) Object.assign(S, { log: [...S.log.slice(0, S.r), won()], sum: S.sum + pts(), r: S.r + 1, g: [], h: 0, v: null });
    show("f");
    $("win").focus({ preventScroll: true });
  };
  $("share").onclick = async () => {
    const s = that(), h = s.h;
    const text = `Časopisni Časolov #${N.dayNumber(shown())}\n${$("emo").textContent} ${won() ? s.g.length : "X"}/${MAX}${h ? ` · ${h} ${form(h, ["namig", "namiga", "namigi", "namigov"])}` : ""}\nhttps://casolov.si/naslovnice`;
    const label = $("share-t");
    if (navigator.share && matchMedia("(pointer: coarse)").matches) {
      try {
        return await navigator.share({ text });
      } catch (err) {
        if (err.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      label.textContent = "Skopirano, prilepi prijateljem";
    } catch {
      label.textContent = "Kopiranje ni uspelo";
    }
    setTimeout(() => (label.textContent = "Deli rezultat"), 2500);
  };
  $("sl").oninput = (e) => setY(e.target.value);
  $("y").oninput = (e) => {
    const v = +e.target.value;
    if (v >= A && v <= B) $("sl").value = G().v = v;
  };
  $("minus").onclick = () => setY(+$("y").value - 1);
  $("plus").onclick = () => setY(+$("y").value + 1);

  // ------------------------------------------------------------------- povečava
  let z = 1, drag = null;
  const pan = $("pan");
  function zoom(n) {
    n = Math.min(4, Math.max(0.6, n));
    const cx = (pan.scrollLeft + pan.clientWidth / 2) / pan.scrollWidth, cy = (pan.scrollTop + pan.clientHeight / 2) / pan.scrollHeight;
    z = n;
    $("bigsheet").style.width = Math.min(pan.clientWidth, 900) * z + "px";
    pan.scrollLeft = cx * pan.scrollWidth - pan.clientWidth / 2;
    pan.scrollTop = cy * pan.scrollHeight - pan.clientHeight / 2;
  }
  // Odpre trenutno stran; če je na njej označen namig, približa nanj
  async function zoomPage() {
    const big = $("big"), h = view.k >= 0 && cur().hints[view.k];
    big.src = $("pic").getAttribute("src");
    setMarks($("bigsheet"));
    if (!$("dlg").open) $("dlg").showModal();
    const base = Math.min(pan.clientWidth, 900);
    const fit = () => {
      zoom(h ? Math.max(1, Math.min(3, (0.92 * pan.clientWidth) / ((h.box[2] / 100) * base))) : innerWidth < 680 ? 2 : 1);
      const s = $("bigsheet");
      if (h) pan.scrollTo(s.offsetLeft + ((h.box[0] + h.box[2] / 2) / 100) * s.offsetWidth - pan.clientWidth / 2, ((h.box[1] + h.box[3] / 2) / 100) * s.offsetHeight - pan.clientHeight / 2);
      else pan.scrollTo(0, 0);
    };
    fit();
    try {
      await big.decode();
    } catch {
      /* slika se še nalaga ali je zamenjana */
    }
    fit();
  }
  $("win").onclick = () => P.length && zoomPage();
  $("zi").onclick = () => zoom(z * 1.4);
  $("zo").onclick = () => zoom(z / 1.4);
  $("zc").onclick = () => $("dlg").close();
  pan.onpointerdown = (e) => {
    if (e.pointerType !== "mouse") return;
    drag = [e.clientX + pan.scrollLeft, e.clientY + pan.scrollTop];
    pan.setPointerCapture(e.pointerId);
    e.preventDefault();
  };
  pan.onpointermove = (e) => drag && pan.scrollTo(drag[0] - e.clientX, drag[1] - e.clientY);
  pan.onpointerup = pan.onpointercancel = () => (drag = null);

  // Navodila: gumb v zgornji vrstici in kratka kartica pred prvo igro
  const SEEN = "casolov_naslovnice_navodila";
  function intro() {
    if (!playing || load(SEEN) || Object.keys(D.found).length || Object.values(D.days).some((x) => x.g && x.g.length) || S.r || S.g.length) return;
    if (!$("intro").open) $("intro").showModal();
  }
  $("intro").onclose = () => store(SEEN, 1);
  $("intro-go").onclick = () => $("intro").close();
  $("help").onclick = () => $("rules").showModal();
  $("rules-x").onclick = () => $("rules").close();
  $("rules").addEventListener("click", (e) => e.target === $("rules") && $("rules").close());

  // ---------------------------------------------------------------- koledar
  // Isti videz kot koledar izzivov v Časolovu; toplina zlate so točke
  const MONTHS = ["januar", "februar", "marec", "april", "maj", "junij", "julij", "avgust", "september", "oktober", "november", "december"];
  const dateText = (key) => key.split("-").reverse().map(Number).join(". ");
  function drawCalendar() {
    const [ey, em] = N.EPOCH.split("-").map(Number);
    let [y, m] = day.split("-").map(Number), html = "";
    for (; y > ey || (y === ey && m >= em); m === 1 ? ((m = 12), y--) : m--) {
      const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7, days = new Date(y, m, 0).getDate();
      let cells = '<span class="cal-cell empty" aria-hidden="true"></span>'.repeat(lead), played = 0;
      for (let d = 1; d <= days; d++) {
        const key = N.dateKey(new Date(y, m - 1, d)), now = key === day;
        if (key > day || key < N.EPOCH) {
          cells += `<span class="cal-cell off" aria-hidden="true"><b>${d}</b></span>`;
          continue;
        }
        const name = `Naslovnica #${N.dayNumber(key)} · ${dateText(key)}`, x = D.days[key];
        if (finishedDay(key)) {
          played++;
          const { year, paper } = page(x.id), p = N.points(year, x.g, x.h), t = `${name} · ${paper}, ${pt(p)}`;
          cells += `<button type="button" class="cal-cell played${p === 100 ? " perfect" : ""}${now ? " today" : ""}" data-key="${key}" style="--heat: ${18 + Math.round(p * 0.72)}%" data-tip="${t}" aria-label="${t}"><b>${d}</b><i>${p} tč</i></button>`;
        } else if (canPlay(key)) {
          const t = `${name} · ${x && x.g.length ? "začeta" : "še ni odigrana"}`;
          cells += `<button type="button" class="cal-cell open${now ? " today" : ""}" data-key="${key}" data-tip="${t}" aria-label="${t}"><b>${d}</b><i>${now ? "danes" : "▶"}</i></button>`;
        } else if (canBuy()) cells += `<button type="button" class="cal-cell locked np-buy" data-tip="${name} · zaklenjena" aria-label="${name}, zaklenjena. Odkleni s podporo"><b>${d}</b><i>🔒</i></button>`;
        else cells += `<span class="cal-cell locked" role="img" data-tip="${name} · zaklenjena" aria-label="${name}, zaklenjena"><b>${d}</b><i>🔒</i></span>`;
      }
      html += `<section class="cal-month"><header class="cal-head"><h3>${MONTHS[m - 1]} ${y}</h3><span>${played} odigranih</span></header><div class="cal-grid">${["Pon", "Tor", "Sre", "Čet", "Pet", "Sob", "Ned"].map((w) => `<span class="cal-wd">${w}</span>`).join("")}${cells}</div></section>`;
    }
    $("cal-rule").textContent = supporter() ? "Kot podpornik lahko odigraš vse." : "Zamujeno naslovnico lahko odigraš le še naslednji dan, starejše so zaklenjene 🔒.";
    $("cal-grid").innerHTML = `${html}<div class="cal-legend"><span><i class="lg-cell open"></i>Še ni odigrano</span>${supporter() ? "<span>⭐ Kot podpornik lahko odigraš vse pretekle naslovnice. Hvala!</span>" : '<span><i class="lg-cell locked">🔒</i>Zaklenjeno: zamujeno naslovnico lahko odigraš le še naslednji dan</span>'}<span class="lg-scale">Točke <em>0</em><i class="lg-ramp"></i><em>100</em></span></div>`;
  }
  $("cal-grid").onclick = (e) => {
    if (e.target.closest(".locked")) return openSupport();
    const b = e.target.closest("button[data-key]");
    if (!b) return;
    const key = b.dataset.key;
    if (key === day) show("d");
    else if (canPlay(key) || finishedDay(key)) show("d", key);
    else drawCalendar(); // medtem je minila polnoč
  };

  // ----------------------------------------------------------------- podpora
  // Enkratnih 5 € odklene obe igri; status je vezan na profil in skupen s Časolovom
  const player = () => {
    const p = load("casolov_player");
    return p && p.id && p.token ? p : null;
  };
  async function initSupport() {
    try {
      const res = await fetch("/api/support/config");
      if (res.ok) checkout = (await res.json()).checkoutUrl || null;
      const p = player();
      const me = p && (await fetch("/api/me", { headers: { "x-casolov-player": p.token } }));
      if (me && me.ok) {
        if ((await me.json()).supporter) localStorage.setItem("casolov_supporter", p.id);
        else if (localStorage.getItem("casolov_supporter") === p.id) localStorage.removeItem("casolov_supporter");
      }
    } catch {
      /* brez povezave: ostane shranjeno stanje */
    }
    draw();
  }
  function openSupport() {
    if (!canBuy()) return;
    const p = player();
    $("pay-new").hidden = !!p;
    $("pay-known").hidden = !p;
    $("pay-who").textContent = p ? p.name : "";
    $("pay-by").textContent = new URL(checkout).hostname === "buy.stripe.com" ? "Stripe" : "Lemon Squeezy";
    $("pay-err").hidden = true;
    $("pay").disabled = false;
    if (!$("support").open) $("support").showModal();
  }
  $("pay-form").onsubmit = async (e) => {
    e.preventDefault();
    $("pay-err").hidden = true;
    $("pay").disabled = true;
    try {
      let p = player();
      if (!p) {
        const name = $("pay-name").value.trim();
        if (name.length < 2) throw new Error("Vpiši vzdevek (vsaj 2 znaka).");
        const res = await fetch("/api/players", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name }) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Profila ni bilo mogoče ustvariti.");
        p = { id: data.player.id, name: data.player.name, token: data.token };
        localStorage.setItem("casolov_player", JSON.stringify(p));
      }
      const u = new URL(checkout);
      u.searchParams.set(u.hostname === "buy.stripe.com" ? "client_reference_id" : "checkout[custom][player_id]", p.id);
      location.href = u.toString();
    } catch (err) {
      $("pay-err").textContent = err.message;
      $("pay-err").hidden = false;
      $("pay").disabled = false;
    }
  };
  document.querySelectorAll("[data-support]").forEach((e) => (e.onclick = openSupport));
  $("support-x").onclick = () => $("support").close();
  $("support").addEventListener("click", (e) => e.target === $("support") && $("support").close());
  // Vrnitev s strani za plačilo z gumbom Nazaj ali nakup v drugem zavihku
  addEventListener("pageshow", (e) => e.persisted && P.length && initSupport());
  addEventListener("storage", (e) => e.key === "casolov_supporter" && P.length && draw());

  // -------------------------------------------------------------- statistika
  // Štejejo končane naslovnice dneva; dosežki se izračunajo iz shranjenih iger
  const PERIODS = [[1840, 1880], [1881, 1900], [1901, 1918], [1919, 1950]];
  function games() {
    return Object.entries(D.days)
      .filter(([, x]) => page(x.id) && Array.isArray(x.g) && over(x.id, x.g))
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([key, x]) => {
        const { year } = page(x.id);
        return { key, year, n: x.g.length, h: x.h, won: x.g.includes(year), p: N.points(year, x.g, x.h), off: Math.abs(x.g[0] - year) };
      });
  }
  function longestRun(list) {
    let best = 0, run = 0;
    list.forEach((x, i) => (best = Math.max(best, (run = i && N.shiftKey(x.key, -1) === list[i - 1].key ? run + 1 : 1))));
    return best;
  }
  function drawStats() {
    const L = games(), W = L.filter((x) => x.won), avg = (a, f) => a.reduce((s, x) => s + f(x), 0) / a.length;
    const found = P.filter((p) => D.found[p.id]).length, run = longestRun(L);
    $("st-top").innerHTML = [
      [L.length, "Odigranih"],
      [L.length ? `${Math.round((100 * W.length) / L.length)} %` : "–", "Uganjenih"],
      [W.length ? avg(W, (x) => x.n).toFixed(1).replace(".", ",") : "–", "Povp. poskusov"],
      [streak(), "Dnevni niz"]
    ].map(([v, l]) => `<div class="stat-mini"><div class="stat-mini-val">${v}</div><div class="stat-mini-lbl">${l}</div></div>`).join("");

    const last = L.slice(-14), top = Math.max(...last.map((x) => x.p));
    $("st-trend").innerHTML = last.length
      ? `<div class="trend-plot" role="list">${last
          .map((x) => {
            const [, m, d] = x.key.split("-").map(Number), t = `${d}. ${m}.: ${pt(x.p)}`;
            return `<div class="trend-col" role="listitem" data-tip="${t}" aria-label="${t}"><span class="trend-val">${x.p === top ? x.p : ""}</span><span class="trend-bar${x.p === 100 ? " perfect" : ""}" style="height:${Math.max(3, x.p)}%"></span><span class="trend-x">${d}.<span class="trend-mm"> ${m}.</span></span></div>`;
          })
          .join("")}</div><div class="trend-axis"><span>100</span><span>50</span><span>0</span></div>`
      : '<p class="chart-empty">Odigraj prvo naslovnico dneva, pa se bo tu izrisal tvoj napredek.</p>';

    const rows = [1, 2, 3, 4, 5].map((n) => [`${n}. poskus`, W.filter((x) => x.n === n).length]);
    rows.push(["Zgrešeno", L.length - W.length]);
    const max = Math.max(1, ...rows.map((x) => x[1]));
    $("st-dist").innerHTML = rows
      .map(([l, n]) => `<div class="dist-row"><div class="dist-label">${l}</div><div class="dist-bar-wrap"><div class="dist-bar" style="width:${n ? Math.max(6, (100 * n) / max) : 0}%"></div></div><div class="dist-count">${n}</div></div>`)
      .join("");

    $("st-eras").innerHTML = L.length
      ? PERIODS.map(([a, b]) => {
          const x = L.filter((g) => g.year >= a && g.year <= b), p = x.length ? Math.round(avg(x, (g) => g.p)) : 0;
          return `<div class="era-row"><span class="era-name">${a}–${b}</span><span class="era-track"><span class="era-fill" style="width:${x.length ? Math.max(2, p) : 0}%"></span></span><span class="era-val">${x.length ? `${p} tč · ±${Math.round(avg(x, (g) => g.off))}` : "ni podatkov"}</span></div>`;
        }).join("") + '<p class="era-note">± pove, za koliko let v povprečju zgrešiš s prvim poskusom.</p>'
      : '<p class="chart-empty">Tu se bo pokazalo, katero obdobje ti gre najbolje.</p>';

    const A8 = [
      ["🗞️", "Prvi časopis", "Odkrij prvi časopis.", found >= 1],
      ["🎯", "Na prvi pogled", "Ugani naslovnico dneva v prvem poskusu.", W.some((x) => x.n === 1)],
      ["🕵️", "Brez pomoči", "Ugani naslovnico dneva brez namiga.", W.some((x) => !x.h)],
      ["😅", "Zadnji hip", "Ugani naslovnico dneva v petem poskusu.", W.some((x) => x.n === MAX)],
      ["🔥", "Teden s časopisi", "Odigraj naslovnico dneva 7 dni zapored.", run >= 7],
      ["🔀", "Mojster proste igre", "V prosti igri zberi vsaj 350 točk.", S.best >= 350],
      ["📚", "Arhivar", "Odkrij 25 časopisov.", found >= 25],
      ["🏛️", "Cela zbirka", "Odkrij vse časopise.", found === P.length]
    ];
    $("st-ach-n").textContent = `${A8.filter((x) => x[3]).length} / ${A8.length}`;
    $("st-ach").innerHTML = A8.map(([i, n, d, ok]) => `<div class="ach${ok ? " done" : ""}"><span class="ach-icon" aria-hidden="true">${ok ? i : "🔒"}</span><span class="ach-text"><strong>${n}</strong><span>${d}</span></span></div>`).join("");
  }
  $("stats-open").onclick = () => {
    if (!P.length) return;
    drawStats();
    $("stats").showModal();
  };
  $("stats-x").onclick = () => $("stats").close();
  $("stats").addEventListener("click", (e) => e.target === $("stats") && $("stats").close());

  // Tema je skupna z glavno igro
  $("theme").onclick = () => {
    const root = document.documentElement, light = root.dataset.theme !== "light";
    if (light) root.dataset.theme = "light";
    else delete root.dataset.theme;
    store(MAIN, { ...(load(MAIN) || {}), theme: light ? "light" : "dark" });
  };

  async function start(kept) {
    try {
      P = await (await fetch("naslovnice/pages.json")).json();
    } catch {
      $("go-title").textContent = "Časopisov ni bilo mogoče naložiti. Osveži stran.";
      return;
    }
    for (const i of ["y", "sl"]) {
      $(i).min = A;
      $(i).max = B;
    }
    if (kept && kept.D) {
      D = kept.D;
      mode = kept.mode;
      playing = kept.playing;
      cal = !!kept.cal;
      pick = kept.pick || null;
    }
    openDay();
    if (!(kept && kept.D)) setScreen(...fromHash());
    S = (kept && kept.S) || load(KEY);
    if (!S || !Array.isArray(S.ids) || S.ids.length !== ROUNDS || !S.ids.every(page) || !S.log || (dailyOpen() && S.ids.slice(S.r).includes(today().id))) S = fresh(S);
    draw();
    sendResults();
    report("visit");
    initSupport();
    intro();
  }
  const hot = window.claude && window.claude.hot;
  if (hot && hot.snapshot) hot.snapshot(() => ({ S, D, mode, playing, cal, pick }));
  if (hot && hot.ready) hot.ready(start);
  else start(hot && hot.data);
})();
