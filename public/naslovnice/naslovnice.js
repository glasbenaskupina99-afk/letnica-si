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
  let playing = false; // false = začetni zaslon
  let view = { id: null, n: 1, k: -1 }; // odprta stran časopisa in namig, označen na njej

  const today = () => D.days[day];
  const G = () => (mode === "d" ? today() : S); // trenutna igra: g = poskusi, h = namigi, v = izbrana letnica
  const page = (id) => P.find((p) => p.id === id);
  const cur = () => page(mode === "d" ? today().id : S.ids[S.r]);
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
    if (!D.days[day] || !page(D.days[day].id)) D.days[day] = { id: N.dailyId(day), g: [], h: 0, v: null };
  }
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
    return { ids, seen: [...seen, ...ids], log: [], r: 0, g: [], h: 0, sum: 0, best: o.best || 0, v: null };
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
      zoomPage();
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
    turn(n, open().findLastIndex((h) => h.page === n));
    $("strip").querySelector(`[data-n="${n}"]`).focus({ preventScroll: true });
  };

  function streak() {
    const m = load(MAIN) || {};
    return m.lastCompletedDate === day || m.lastCompletedDate === N.shiftKey(day, -1) ? m.streak || 0 : 0;
  }

  function draw() {
    const c = cur(), s = G(), d = done(), daily = mode === "d", [lo, hi] = lim();
    const pc = (v) => ((v - A) / (B - A)) * 100 + "%";
    for (const [id, on] of [["tab-d", daily], ["tab-f", !daily]]) {
      $(id).classList.toggle("active", on);
      $(id).setAttribute("aria-pressed", on);
    }

    $("dots").hidden = daily;
    if (daily) {
      const n = streak();
      $("stat").textContent = `Naslovnica #${N.dayNumber(day)}` + (n ? ` · niz ${n} ${form(n, ["dan", "dneva", "dnevi", "dni"])}` : "");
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
    const shown = d ? N.HINTS : s.h;
    const box = $("hints");
    if (box.dataset.k !== c.id || box.children.length > shown) {
      box.replaceChildren();
      box.dataset.k = c.id;
    }
    for (let i = box.children.length; i < shown; i++) box.append(hintItem(c.hints[i], i));
    $("hints-t").hidden = !d;
    if (d) $("facts").append($("clips"));
    else $("hintbox").prepend($("clips"));
    $("hintbox").hidden = d;
    const k = N.HINTS - s.h;
    $("hint").hidden = d;
    $("hint").disabled = !k;
    const known = k && c.hints.slice(0, s.h).some((h) => h.page === c.hints[s.h].page);
    $("hint").textContent = k ? `${known ? "Označi novo mesto na strani" : "Odkleni stran"} ${c.hints[s.h].page} (−10 točk, še ${k})` : "Ni več namigov";

    setY(s.v == null ? (A + B) / 2 : s.v);
    if (d) drawEnd(c, s, daily);
    drawStart();
    drawCollection();
    save();
  }

  function drawStart() {
    $("start").hidden = playing;
    $("game").hidden = !playing;
    const t = today(), d = !dailyOpen(), won = d && t.g.includes(page(t.id).year), n = streak();
    const [y, m, dd] = day.split("-").map(Number);
    $("go-tag").textContent = `Naslovnica #${N.dayNumber(day)} · ${d ? `odigrano, ${won ? t.g.length : "X"}/${MAX}` : `${dd}. ${m}. ${y}`}`;
    $("go-title").textContent = d ? "Ugani letnico časopisa" : t.g.length || t.h ? "Nadaljuj z ugibanjem" : "Igraj naslovnico dneva";
    $("s-found").textContent = `${P.filter((p) => D.found[p.id]).length} od ${P.length}`;
    $("s-streak").textContent = `${n} ${form(n, ["dan", "dneva", "dnevi", "dni"])}`;
    $("s-best").textContent = pt(S.best);
    const going = S.r || S.g.length || S.h;
    $("s-freebtn").textContent = going ? "Nadaljuj prosto igro" : "Začni prosto igro";
    $("s-free").textContent = going ? `Si pri ${S.r + 1}. naslovnici od ${ROUNDS}.` : `Največ ${100 * ROUNDS} točk. Današnja naslovnica se ne pojavi, dokler je ne odigraš.`;
  }

  function drawEnd(c, s, daily) {
    const w = won(), last = !daily && S.r === S.ids.length - 1, t = daily ? 0 : S.sum + pts();
    $("verdict").className = "verdict " + (w ? (s.g.length === 1 ? "v-gold" : "v-hot") : "v-timeout");
    $("tag").textContent = w ? `Zadetek v ${s.g.length}. poskusu` : "Tokrat ni šlo. Pravilna letnica je";
    $("ans").textContent = c.year;
    $("res").textContent = `${c.date} · ${pt(pts())}${!w && pts() ? " za bližino" : ""}`;
    $("total").textContent = last ? `Končni rezultat: ${t} od ${100 * S.ids.length}${t > S.best ? ", nov rekord!" : ""}` : "";
    $("about").textContent = c.about;
    $("story").textContent = c.story;
    $("daily-end").hidden = !daily;
    $("next").textContent = daily ? "Igraj prosto igro" : last ? "Nova igra" : "Naslednja naslovnica";
    $("next").className = daily ? "btn-secondary-action" : "btn-next-round";
    if (daily) {
      $("emo").textContent = N.emojis(c.year, s.g);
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
    if (mode !== "d") return;
    Object.assign(today(), { p: pts(), w: won() });
    // Naslovnica dneva podaljša isti niz kot dnevni izziv; dan šteje le enkrat
    if (day === N.dateKey()) {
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
    $("rooms").textContent = today().sent ? "Rezultat je v tvojih sobah. Primerjaj se s prijatelji" : "Tekmuj s prijatelji v zasebni sobi";
  }

  function tick() {
    const now = new Date();
    const min = Math.ceil((new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) - now) / 60000);
    $("timer").textContent = `Nova naslovnica čez ${min >= 60 ? `${Math.floor(min / 60)} h ` : ""}${min % 60} min`;
  }
  function dayCheck() {
    if (!P.length) return;
    if (N.dateKey() !== day && (mode === "f" || done() || !today().g.length)) {
      openDay();
      if (S.ids.slice(S.r).includes(today().id) && dailyOpen()) S = fresh(S);
      say("");
      draw();
    } else if (mode === "d" && done()) tick();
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
    const k = G().h++;
    say("");
    turn(cur().hints[k].page, k);
    draw();
    // Na telefonu je časopis nad obrazcem, zato stran odpremo čez cel zaslon
    if (innerWidth <= 760) zoomPage();
    const behavior = calm() ? "auto" : "smooth";
    const last = $("hints").lastElementChild;
    if (innerWidth <= 760) return last.scrollIntoView({ block: "nearest", behavior });
    // Na računalniku pokažemo izrezek, a le toliko, da označena stran ob njem ostane vidna
    const need = Math.max(0, last.getBoundingClientRect().bottom + 16 - innerHeight);
    scrollBy({ top: Math.min(need, $("win").getBoundingClientRect().top - 80), behavior });
  };
  // Zaslon je zapisan v naslovu (#dnevna, #prosta), da delujeta gumb Nazaj in osvežitev
  const HASH = { "#dnevna": "d", "#prosta": "f" };
  function setScreen(m) {
    playing = !!m;
    mode = m || mode;
  }
  function show(m) {
    const was = playing;
    setScreen(m);
    try {
      const url = m === "d" ? "#dnevna" : m === "f" ? "#prosta" : location.pathname + location.search;
      history[was && m ? "replaceState" : "pushState"](null, "", url);
    } catch {
      /* okolje brez zgodovine */
    }
    say("");
    draw();
    scrollTo(0, 0);
    intro();
  }
  addEventListener("popstate", () => {
    if (!P.length || $("dlg").open) return;
    for (const i of ["rules", "intro"]) if ($(i).open) $(i).close();
    setScreen(HASH[location.hash]);
    draw();
    scrollTo(0, 0);
  });
  $("tab-d").onclick = $("go-d").onclick = () => P.length && show("d");
  $("tab-f").onclick = $("go-f").onclick = () => P.length && show("f");
  $("back").onclick = () => show(null);
  $("next").onclick = () => {
    if (mode === "f") {
      const t = S.sum + pts();
      if (S.r === S.ids.length - 1) {
        S.best = Math.max(S.best, t);
        S = fresh(S);
      } else Object.assign(S, { log: [...S.log.slice(0, S.r), won()], sum: t, r: S.r + 1, g: [], h: 0, v: null });
    }
    show("f");
    $("win").focus({ preventScroll: true });
  };
  $("share").onclick = async () => {
    const s = today(), h = s.h;
    const text = `Časopisni Časolov #${N.dayNumber(day)}\n${$("emo").textContent} ${won() ? s.g.length : "X"}/${MAX}${h ? ` · ${h} ${form(h, ["namig", "namiga", "namigi", "namigov"])}` : ""}\nhttps://casolov.si/naslovnice`;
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
  $("rules").onclick = (e) => e.target === $("rules") && $("rules").close();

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
    } else setScreen(HASH[location.hash]);
    openDay();
    S = (kept && kept.S) || load(KEY);
    if (!S || !Array.isArray(S.ids) || S.ids.length !== ROUNDS || !S.ids.every(page) || !S.log || (dailyOpen() && S.ids.slice(S.r).includes(today().id))) S = fresh(S);
    draw();
    sendResults();
    intro();
  }
  const hot = window.claude && window.claude.hot;
  if (hot && hot.snapshot) hot.snapshot(() => ({ S, D, mode, playing }));
  if (hot && hot.ready) hot.ready(start);
  else start(hot && hot.data);
})();
