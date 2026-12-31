// ============================================================================
// ČASOLOV — KINEMATOGRAFSKI 60FPS POLET SKOZI ČAS (Canvas renderer)
// Potek poleta, HUD, odometer in mejniki. Prizor nariše papir.js.
// ============================================================================

const PREFERS_REDUCED_MOTION =
  typeof window !== "undefined" &&
  window.matchMedia &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Cilj poleta; app.js ga nastavi za vsako igro (setGoalYear)
let goalYear = goalYearFor(formatDateKey(new Date()));

const LANDMARKS = [
  { year: 14, name: "Rimska Emona", type: "emona", desc: "Rimska kolonija na mestu današnje Ljubljane z mogočnim obzidjem in vrati.", h: 50 },
  { year: 394, name: "Bitka pri Mrzli reki", type: "claustra", desc: "Pri Mrzli reki v Vipavski dolini Teodozij premaga uzurpatorja Evgenija.", h: 34 },
  { year: 623, name: "Karantanija · Knežji kamen", type: "karantanija", desc: "Na Knežjem kamnu so ustoličevali karantanske kneze in koroške vojvode.", h: 38 },
  { year: 973, name: "Brižinski spomeniki", type: "brizinski", desc: "Najstarejši zapis v slovenskem jeziku in v latinici sploh med Slovani.", h: 40 },
  { year: 1165, name: "Blejski otok", type: "bled", desc: "Cerkev na edinem slovenskem otoku je stoletja romarski cilj.", h: 58 },
  { year: 1436, name: "Celjski grofje", type: "celje", desc: "Rodbina s tremi zlatimi zvezdami se povzpne med državne kneze cesarstva.", h: 78 },
  { year: 1550, name: "Trubarjev Katekizem", type: "trubar", desc: "Katekizem in Abecednik — prvi slovenski tiskani knjigi.", h: 46 },
  { year: 1689, name: "Valvasorjeva Slava", type: "valvasor", desc: "Slava vojvodine Kranjske: Valvasor jo je pripravil na Bogenšperku, natisnjena je bila v Nürnbergu.", h: 56 },
  { year: 1846, name: "Južna železnica", type: "train", desc: "Južna železnica poveže Dunaj s Trstom čez slovenske dežele.", h: 48 },
  { year: 1895, name: "Aljažev stolp", type: "aljaz", desc: "Župnik Jakob Aljaž na vrh Triglava postavi kovinski stolp.", h: 82 },
  { year: 1932, name: "Plečnikovo Tromostovje", type: "plecnik", desc: "Plečnik je stari most v letih 1929–1932 razširil v Tromostovje.", h: 40 },
  { year: 1991, name: "Samostojna Slovenija", type: "slovenija91", desc: "Razglasitev samostojne Republike Slovenije.", h: 76 },
  { get year() { return goalYear; }, name: "CILJ · SEDANJOST", type: "portal2026", desc: "Sedanjost — dosežeš jo le s petimi zadetki v nulo.", h: 92 }
];

const ERA_GATES = [
  { year: 500, code: "II", name: "SREDNJI VEK" },
  { year: 1450, code: "III", name: "RENESANSA & REFORMACIJA" },
  { year: 1700, code: "IV", name: "INDUSTRIJSKA DOBA" },
  { year: 1945, code: "V", name: "SODOBNA DOBA" }
];

const SKY_PALETTES = [
  { year: 0, top: [22, 12, 42], mid: [104, 44, 74], bot: [238, 142, 76] }, // Antika — rimski zaton
  { year: 500, top: [8, 16, 44], mid: [34, 56, 112], bot: [124, 146, 196] }, // Srednji vek — mesečina
  { year: 1450, top: [32, 20, 64], mid: [118, 56, 104], bot: [242, 154, 94] }, // Renesansa — škrlatni sij
  { year: 1700, top: [18, 30, 44], mid: [62, 90, 104], bot: [206, 142, 92] }, // Industrija — dimna jantarna
  { year: 1945, top: [8, 26, 58], mid: [24, 94, 150], bot: [122, 200, 214] }, // Sodobnost — jasno modro
  { year: 2026, top: [18, 28, 74], mid: [70, 78, 172], bot: [255, 192, 112] } // 2026 — zlata ura
];
const GOLD_SKY = { top: [64, 30, 6], mid: [196, 112, 18], bot: [255, 218, 96] };

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const mixRGB = (c1, c2, t) => [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];
const rgba = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
const hash1 = (n) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const ridge = (t) => {
  const v = 1 - Math.abs(Math.sin(t));
  return v * v;
};

const sfx = (name, ...args) => {
  const a = typeof window !== "undefined" && window.LetnicaAudio;
  if (a && typeof a[name] === "function") a[name](...args);
};

// Asimetrična krivulja poleta: kratek silovit pospešek, daljši mehak pristanek
function easeFlight(p) {
  const q = Math.pow(p, 0.82);
  return q < 0.5 ? 8 * q * q * q * q : 1 - Math.pow(-2 * q + 2, 4) / 2;
}

function eraNameForYear(y) {
  if (y < 500) return "I. Antika & Emona";
  if (y < 1450) return "II. Srednji vek & Karantanija";
  if (y < 1700) return "III. Reformacija & Barok";
  if (y < 1945) return "IV. Industrijska doba & Prebujanje";
  return "V. Sodobna Slovenija";
}

// ============================================================================
// ODOMETER (vrteče se številke letnice v kinematografskem napisu)
// ============================================================================
function buildOdometer(el, digits = 4) {
  if (!el) return;
  el.innerHTML = "";
  el.classList.add("odometer");
  el._cols = [];
  for (let i = 0; i < digits; i++) {
    const col = document.createElement("span");
    col.className = "odo-col";
    const strip = document.createElement("span");
    strip.className = "odo-strip";
    for (let d = 0; d <= 10; d++) {
      const cell = document.createElement("span");
      cell.textContent = d % 10;
      strip.appendChild(cell);
    }
    col.appendChild(strip);
    el.appendChild(col);
    el._cols.push({ col, strip });
  }
}

function setOdometer(el, value, speed = 0) {
  if (!el || !el._cols) return;
  const n = el._cols.length;
  const y = Math.max(0, value);
  for (let i = 0; i < n; i++) {
    const k = n - 1 - i; // k = 0 je enica (skrajno desno)
    const pow = Math.pow(10, k);
    let pos;
    if (k === 0) {
      pos = y % 10;
    } else {
      const d = Math.floor(y / pow) % 10;
      const r = y % pow;
      pos = d + Math.max(0, r - (pow - 1));
    }
    const { col, strip } = el._cols[i];
    strip.style.transform = `translateY(${-pos}em)`;
    // Vertikalni »motion blur« s sencami (brez CSS filtra, ki ustvari svetel okvir)
    const smear = k === 0 ? speed * 7 : k === 1 ? speed * 3.5 : 0;
    strip.style.textShadow =
      smear > 0.4
        ? `0 ${smear.toFixed(1)}px ${(smear * 0.9).toFixed(1)}px rgba(27,24,66,0.28), 0 ${(-smear).toFixed(1)}px ${(smear * 0.9).toFixed(1)}px rgba(27,24,66,0.28)`
        : "";
    strip.style.opacity = k <= 1 ? `${1 - speed * (k === 0 ? 0.35 : 0.15)}` : "";
    col.classList.toggle("lead", y < pow && k > 0);
  }
}

// ============================================================================
// RENDERER
// ============================================================================
class EralySceneRenderer {
  constructor(canvasId, isPreview = false) {
    this.canvas = typeof canvasId === "string" ? document.getElementById(canvasId) : canvasId;
    this.ctx = this.canvas ? this.canvas.getContext("2d") : null;
    this.isPreview = isPreview;

    this.W = 0;
    this.H = 0;
    this.dpr = 1;
    this.sizeDirty = true;
    if (this.canvas && "ResizeObserver" in window) {
      new ResizeObserver(() => {
        this.sizeDirty = true;
      }).observe(this.canvas);
    }
    window.addEventListener("resize", () => {
      this.sizeDirty = true;
    });

    this.displayYear = isPreview ? 140 : 0;
    this.fromYear = 0;
    this.targetYear = 0;
    this.flightStart = 0;
    this.flightDuration = 2400;
    this.isFlying = false;
    this.flightKind = "normal"; // "normal" | "golden" | "stall"
    this.onArrive = null;
    this.suppressEvents = false;

    this.goldenGlow = 0;
    this.goldenTarget = 0;
    this.speed = 0; // 0..1 zglajena hitrost
    this.rawSpeed = 0;
    this.flightBlend = 0; // letterbox 0..1
    this.shipDX = 0;
    this.shipPitch = 0;
    this.stallDip = 0;
    this.shake = 0;
    this.flash = 0;
    this.flashColor = [255, 255, 255];
    this.tension = 0; // 0..1 napetost zadnjih sekund odštevalnika
    this.propellerAngle = 0;

    this.particles = [];
    this.clouds = [];
    this.lastNow = performance.now();
    this.lastEraName = "";

    this.dom = isPreview
      ? null
      : {
          year: document.getElementById("journey-current-year"),
          fill: document.getElementById("journey-track-fill"),
          eraPill: document.getElementById("stage-era-pill"),
          odo: document.getElementById("fco-year-counter"),
          gain: document.getElementById("fco-gain"),
          stage: document.getElementById("eraly-stage-card"),
          viewport: document.getElementById("eraly-canvas-viewport"),
          overlay: document.getElementById("flight-cinematic-overlay"),
          badge: document.getElementById("fco-badge")
        };
    if (this.dom && this.dom.odo) buildOdometer(this.dom.odo, 4);

    this.initAtmosphere();
  }

  // --------------------------------------------------------------------------
  // INICIALIZACIJA
  // --------------------------------------------------------------------------
  initAtmosphere() {
    for (let i = 0; i < 16; i++) {
      const depth = i < 11 ? 0.08 + Math.random() * 0.3 : 0.75 + Math.random() * 0.4;
      this.clouds.push({
        x: Math.random(),
        y: depth > 0.7 ? 0.05 + Math.random() * 0.25 : 0.06 + Math.random() * 0.42,
        scale: depth > 0.7 ? 0.9 + Math.random() * 0.6 : 0.35 + depth * 0.9 + Math.random() * 0.25,
        depth,
        drift: 0.004 + Math.random() * 0.006
      });
    }
    this.clouds.sort((a, b) => a.depth - b.depth);
  }

  resize() {
    if (!this.canvas) return false;
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.round(rect.width);
    const h = Math.round(rect.height);
    if (w < 10 || h < 10) return false;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (w !== this.W || h !== this.H || dpr !== this.dpr) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      this.W = w;
      this.H = h;
      this.dpr = dpr;
    }
    this.sizeDirty = false;
    return true;
  }

  get pxPerYear() {
    return clamp(this.W / 300, 2.0, 3.2);
  }
  // --------------------------------------------------------------------------
  // JAVNI API
  // --------------------------------------------------------------------------
  setInstantYear(yearVal, isGolden = false) {
    this.displayYear = yearVal;
    this.fromYear = yearVal;
    this.targetYear = yearVal;
    this.isFlying = false;
    this.onArrive = null;
    this.flightKind = "normal";
    this.goldenGlow = isGolden ? 1 : 0;
    this.goldenTarget = isGolden ? 1 : 0;
    this.particles.length = 0;
    this.speed = 0;
    this.flightBlend = 0;
    this.flash = 0;
    if (this.dom) {
      this.dom.viewport && this.dom.viewport.classList.remove("is-flying");
      this.dom.overlay && this.dom.overlay.classList.remove("visible", "landed");
      this.dom.stage && this.dom.stage.classList.remove("golden-flight", "stall-flight");
    }
    this.updateDomCounters(yearVal, 0);
  }

  triggerFlight(fromYear, toYear, { isExact = false, isTimeout = false, duration = null, silentBadge = false } = {}, onArrive = null) {
    const gain = Math.max(0, toYear - fromYear);
    this.fromYear = fromYear;
    this.targetYear = toYear;
    this.displayYear = fromYear;
    this.flightStart = performance.now();
    this.isFlying = true;
    this.onArrive = onArrive;
    this.suppressEvents = false;
    this.flightKind = isTimeout || gain <= 0 ? "stall" : isExact ? "golden" : "normal";

    this.tension = 0;
    if (PREFERS_REDUCED_MOTION) {
      this.flightDuration = 650;
    } else if (duration) {
      this.flightDuration = duration;
    } else if (this.flightKind === "stall") {
      this.flightDuration = 1500;
    } else {
      this.flightDuration = 1900 + 1500 * clamp(gain / 700, 0, 1);
    }

    if (this.flightKind === "golden") {
      this.goldenTarget = 1;
      this.flash = 0.7;
      this.flashColor = [255, 236, 170];
      this.shake = 0.6;
    } else {
      this.goldenTarget = 0;
    }
    if (this.flightKind === "stall") {
      this.flash = 0.35;
      this.flashColor = [239, 68, 68];
      this.shake = 0.8;
    }

    if (!this.isPreview) sfx("launch", this.flightKind);

    const d = this.dom;
    if (!d || !d.overlay || silentBadge) return;
    d.stage.classList.toggle("golden-flight", this.flightKind === "golden");
    d.stage.classList.toggle("stall-flight", this.flightKind === "stall");
    d.viewport.classList.add("is-flying");
    d.overlay.classList.remove("landed", "kind-golden", "kind-stall", "kind-normal");
    d.overlay.classList.add("visible", `kind-${this.flightKind}`);

    if (isTimeout) {
      d.badge.textContent = "⏰ Čas je potekel · motor je ugasnil";
    } else if (this.flightKind === "stall") {
      d.badge.textContent = "💨 Preveliko odstopanje · časoplov obstane";
    } else if (this.flightKind === "golden") {
      d.badge.textContent = "⚡ Zlati polet · zadetek v nulo";
    } else {
      d.badge.textContent = "🛸 Polet skozi zgodovino";
    }
    this.updateDomCounters(fromYear, 0);
  }

  skipFlight() {
    if (!this.isFlying) return false;
    this.suppressEvents = true;
    this.flightStart = performance.now() - this.flightDuration;
    return true;
  }

  // --------------------------------------------------------------------------
  // DOM ŠTEVCI (HUD, ravnilo, odometer)
  // --------------------------------------------------------------------------
  updateDomCounters(yearVal, speed = 0) {
    const d = this.dom;
    if (!d) return;
    const rounded = Math.round(yearVal);
    if (d.year) d.year.textContent = `${rounded}`;
    if (d.fill) d.fill.style.width = `${clamp((yearVal / goalYear) * 100, 0, 100)}%`;
    if (d.eraPill) {
      const name = `${eraNameForYear(rounded)} · Leto ${rounded}`;
      if (name !== this.lastEraName) {
        d.eraPill.textContent = name;
        this.lastEraName = name;
      }
    }
    if (d.odo) setOdometer(d.odo, this.isFlying ? yearVal : rounded, speed);
    if (d.gain) {
      if (this.flightKind === "stall") {
        d.gain.textContent = "+0 let";
      } else {
        const g = Math.max(0, Math.round(yearVal - this.fromYear));
        d.gain.textContent = `+${g} ${typeof formatYearsWord === "function" ? formatYearsWord(g) : "let"}`;
      }
    }
  }

  // --------------------------------------------------------------------------
  // GLAVNA ZANKA
  // --------------------------------------------------------------------------
  step(now) {
    if (!this.ctx) return;
    if (this.sizeDirty && !this.resize()) return;

    const dt = clamp(now - this.lastNow, 1, 50);
    this.lastNow = now;
    const prevYear = this.displayYear;
    let raw = 0;

    if (this.isPreview) {
      this.displayYear = (this.displayYear + dt * 0.065) % goalYear;
      raw = 0.42;
      if (this.displayYear > prevYear) this.detectCrossings(prevYear, this.displayYear, now);
    } else if (this.isFlying) {
      const p = clamp((now - this.flightStart) / this.flightDuration, 0, 1);
      if (this.flightKind !== "stall") {
        this.displayYear = lerp(this.fromYear, this.targetYear, easeFlight(p));
        const pxPerMs = ((this.displayYear - prevYear) * this.pxPerYear) / dt;
        raw = clamp(pxPerMs / 1.5, 0, 1);
        if (!this.suppressEvents) this.detectCrossings(prevYear, this.displayYear, now);
      } else {
        // Motor ugaša: pokašljevanje, padec in ponovna stabilizacija
        this.stallDip = Math.sin(p * Math.PI) * 18;
        if (Math.random() < 0.08) this.shake = Math.max(this.shake, 0.35);
      }
      if (p >= 1) this.land(now);
    }

    const k = 1 - Math.exp(-dt / 140);
    const accel = raw - this.speed;
    this.speed = lerp(this.speed, raw, k);
    this.rawSpeed = raw;

    const flyingVisual = this.isFlying && this.flightKind !== "stall";
    this.flightBlend = lerp(this.flightBlend, flyingVisual ? 1 : 0, 1 - Math.exp(-dt / 260));
    this.shipDX = lerp(this.shipDX, this.speed * 38 * this.shipScale, 1 - Math.exp(-dt / 220));
    const pitchTarget = this.flightKind === "stall" && this.isFlying
      ? 0.12 * Math.sin((now - this.flightStart) * 0.012)
      : clamp(accel * 0.9, -0.16, 0.16) + this.speed * 0.03;
    this.shipPitch = lerp(this.shipPitch, pitchTarget, 1 - Math.exp(-dt / 120));
    if (!this.isFlying) this.stallDip = lerp(this.stallDip, 0, 1 - Math.exp(-dt / 200));

    const gTarget = this.goldenTarget > 0 ? 1 : isLanding(this.displayYear) && !this.isPreview ? 1 : 0;
    if (this.goldenGlow < gTarget) this.goldenGlow = Math.min(1, this.goldenGlow + dt / 380);
    else if (this.goldenGlow > gTarget) this.goldenGlow = Math.max(0, this.goldenGlow - dt / 2600);

    this.flash *= Math.exp(-dt / 230);
    this.shake *= Math.exp(-dt / 210);
    this.propellerAngle += dt * (this.isFlying && this.flightKind === "stall" ? 0.008 : 0.02 + this.speed * 0.06);

    if (this.isFlying && !this.isPreview) {
      this.updateDomCounters(this.displayYear, this.speed);
      sfx("speed", this.flightKind === "stall" ? 0.15 : this.speed);
    }

    this.spawnEffects(now, dt);
    this.drawFrame(now, dt);
  }

  detectCrossings(fromY, toY, now) {
    LANDMARKS.forEach((lm) => {
      if (fromY < lm.year && toY >= lm.year) {
        if (!this.isPreview) sfx("landmark");
      }
    });
    if (this.isPreview) return;
    ERA_GATES.forEach((g) => {
      if (fromY < g.year && toY >= g.year) {
        sfx("eraGate");
        this.flash = Math.max(this.flash, 0.45);
        this.flashColor = this.flightKind === "golden" ? [255, 230, 160] : [190, 230, 255];
        this.shake = Math.max(this.shake, 0.5);
      }
    });
  }

  land(now) {
    this.isFlying = false;
    this.displayYear = this.targetYear;
    const kind = this.flightKind;
    this.goldenTarget = 0;
    if (!this.isPreview) sfx("land", kind);

    const sx = this.shipBaseX + this.shipDX;
    const sy = this.shipY(now);
    if (kind === "golden") {
      this.flash = 0.85;
      this.flashColor = [255, 226, 140];
      this.shake = 0.9;
      for (let i = 0; i < 46; i++) {
        const a = (i / 46) * Math.PI * 2;
        const v = 1.6 + Math.random() * 3.2;
        this.particles.push({
          x: sx, y: sy, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
          size: 1.5 + Math.random() * 2.5, life: 1, decay: 0.012 + Math.random() * 0.012,
          col: Math.random() > 0.4 ? "#ffc46b" : "#fff1e0", star: true, gravity: 0.03
        });
      }
    } else if (kind === "normal") {
      this.shake = Math.max(this.shake, 0.3);
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        this.particles.push({
          x: sx, y: sy + 10, vx: Math.cos(a) * 1.6, vy: Math.sin(a) * 0.8,
          size: 2 + Math.random() * 2, life: 0.8, decay: 0.02,
          col: "#fff1e0", gravity: 0
        });
      }
    }

    if (this.dom) {
      this.updateDomCounters(this.targetYear, 0);
      if (this.dom.overlay) this.dom.overlay.classList.add("landed");
      setTimeout(() => {
        if (this.isFlying) return;
        this.dom.viewport && this.dom.viewport.classList.remove("is-flying");
        this.dom.overlay && this.dom.overlay.classList.remove("visible");
      }, 1100);
    }

    const cb = this.onArrive;
    this.onArrive = null;
    if (cb) setTimeout(cb, PREFERS_REDUCED_MOTION ? 0 : 160);
  }

  // --------------------------------------------------------------------------
  // NEBO
  // --------------------------------------------------------------------------
  getSky(y) {
    let p1 = SKY_PALETTES[0];
    let p2 = SKY_PALETTES[SKY_PALETTES.length - 1];
    for (let i = 0; i < SKY_PALETTES.length - 1; i++) {
      if (y >= SKY_PALETTES[i].year && y <= SKY_PALETTES[i + 1].year) {
        p1 = SKY_PALETTES[i];
        p2 = SKY_PALETTES[i + 1];
        break;
      }
    }
    const t = smoothstep(0, 1, (y - p1.year) / Math.max(1, p2.year - p1.year));
    let top = mixRGB(p1.top, p2.top, t);
    let mid = mixRGB(p1.mid, p2.mid, t);
    let bot = mixRGB(p1.bot, p2.bot, t);
    const g = this.goldenGlow;
    if (g > 0.001) {
      top = mixRGB(top, GOLD_SKY.top, g);
      mid = mixRGB(mid, GOLD_SKY.mid, g);
      bot = mixRGB(bot, GOLD_SKY.bot, g);
    }
    // Svetla tema: dnevno, pastelno nebo istega obdobja
    return { top, mid, bot };
  }

  drawLandmark(ctx, x, gY, lm, now, sky) {
    const body = "#fff1e0";
    const rim = "#d9b5a6";
    const win = "#5a3f86";
    const stone = "#f08a6c";

    ctx.save();
    ctx.translate(x, gY);
    ctx.fillStyle = body;
    ctx.strokeStyle = rim;
    ctx.lineWidth = 1;
    const fillStroke = () => {
      ctx.fill();
      ctx.stroke();
    };

    switch (lm.type) {
      case "emona": {
        ctx.beginPath();
        ctx.moveTo(-30, 0);
        ctx.lineTo(-30, -38);
        ctx.lineTo(30, -38);
        ctx.lineTo(30, 0);
        ctx.lineTo(11, 0);
        ctx.lineTo(11, -18);
        ctx.arc(0, -18, 11, 0, Math.PI, true);
        ctx.lineTo(-11, 0);
        ctx.closePath();
        fillStroke();
        ctx.fillStyle = stone;
        ctx.fillRect(-34, -46, 68, 8);
        ctx.strokeRect(-34, -46, 68, 8);
        for (const cx of [-24, 24]) {
          ctx.fillRect(cx - 2.5, -38, 5, 38);
        }
        break;
      }
      case "claustra": {
        ctx.beginPath();
        ctx.moveTo(-44, 0);
        ctx.lineTo(-44, -24);
        for (let i = -44; i < 44; i += 11) {
          ctx.lineTo(i, -30);
          ctx.lineTo(i + 5.5, -30);
          ctx.lineTo(i + 5.5, -24);
          ctx.lineTo(i + 11, -24);
        }
        ctx.lineTo(44, 0);
        ctx.closePath();
        fillStroke();
        ctx.fillRect(-10, -36, 20, 36);
        ctx.strokeRect(-10, -36, 20, 36);
        break;
      }
      case "karantanija": {
        ctx.fillStyle = stone;
        ctx.beginPath();
        ctx.roundRect(-22, -10, 44, 10, 2);
        fillStroke();
        ctx.fillStyle = body;
        ctx.beginPath();
        ctx.moveTo(-9, -10);
        ctx.lineTo(-7, -28);
        ctx.lineTo(7, -28);
        ctx.lineTo(9, -10);
        ctx.closePath();
        fillStroke();
        ctx.beginPath();
        ctx.moveTo(-16, -28);
        ctx.quadraticCurveTo(-18, -38, -10, -36);
        ctx.lineTo(10, -36);
        ctx.quadraticCurveTo(18, -38, 16, -28);
        ctx.closePath();
        fillStroke();
        break;
      }
      case "brizinski": {
        ctx.fillStyle = stone;
        ctx.fillRect(-3, -18, 6, 18);
        ctx.beginPath();
        ctx.moveTo(-26, -18);
        ctx.quadraticCurveTo(-13, -26, 0, -20);
        ctx.quadraticCurveTo(13, -26, 26, -18);
        ctx.lineTo(24, -38);
        ctx.quadraticCurveTo(12, -44, 0, -38);
        ctx.quadraticCurveTo(-12, -44, -24, -38);
        ctx.closePath();
        ctx.fillStyle = "rgba(245,230,200,0.92)";
        fillStroke();
        ctx.strokeStyle = "rgba(90,60,30,0.6)";
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          ctx.moveTo(-20, -34 + i * 4);
          ctx.lineTo(-5, -34 + i * 4);
          ctx.moveTo(5, -34 + i * 4);
          ctx.lineTo(20, -34 + i * 4);
          ctx.stroke();
        }
        break;
      }
      case "bled": {
        const water = ctx.createLinearGradient(0, -6, 0, 2);
        water.addColorStop(0, rgba(mixRGB(sky.bot, [40, 120, 160], 0.5), 0.75));
        water.addColorStop(1, "rgba(10,30,50,0.9)");
        ctx.fillStyle = water;
        ctx.beginPath();
        ctx.ellipse(0, -1, 54, 6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = body;
        ctx.beginPath();
        ctx.ellipse(0, -4, 30, 10, 0, Math.PI, 0);
        fillStroke();
        ctx.fillRect(-14, -24, 20, 14);
        ctx.strokeRect(-14, -24, 20, 14);
        ctx.beginPath();
        ctx.moveTo(-16, -24);
        ctx.lineTo(-4, -32);
        ctx.lineTo(8, -24);
        ctx.closePath();
        fillStroke();
        ctx.fillRect(8, -44, 7, 34);
        ctx.strokeRect(8, -44, 7, 34);
        ctx.beginPath();
        ctx.moveTo(7, -44);
        ctx.lineTo(11.5, -58);
        ctx.lineTo(16, -44);
        ctx.closePath();
        fillStroke();
        ctx.fillStyle = win;
        ctx.fillRect(-8, -19, 3, 4);
        ctx.fillRect(10.5, -38, 2, 3);
        break;
      }
      case "celje": {
        ctx.beginPath();
        ctx.moveTo(-36, 0);
        ctx.lineTo(-30, -14);
        ctx.lineTo(30, -14);
        ctx.lineTo(36, 0);
        ctx.closePath();
        ctx.fillStyle = stone;
        fillStroke();
        ctx.fillStyle = body;
        ctx.fillRect(-26, -36, 52, 22);
        ctx.strokeRect(-26, -36, 52, 22);
        ctx.fillRect(-30, -60, 16, 46);
        ctx.strokeRect(-30, -60, 16, 46);
        ctx.fillRect(14, -52, 14, 38);
        ctx.strokeRect(14, -52, 14, 38);
        for (const [tx, ty, tw] of [[-30, -60, 16], [14, -52, 14], [-26, -36, 52]]) {
          for (let i = 0; i < tw; i += 5) ctx.fillRect(tx + i, ty - 4, 3, 4);
        }
        ctx.fillStyle = win;
        ctx.fillRect(-24, -50, 3, 5);
        ctx.fillRect(19, -42, 3, 5);
        ctx.fillRect(-6, -30, 3, 4);
        ctx.fillRect(4, -30, 3, 4);
        // Tri zlate zvezde Celjskih
        ctx.fillStyle = "#fbbf24";
        ctx.shadowColor = "rgba(251,191,36,0.9)";
        ctx.shadowBlur = 8;
        for (const [sx, sy] of [[-8, -70], [8, -70], [0, -80]]) this.starPath(ctx, sx, sy, 4, 1.8);
        ctx.shadowBlur = 0;
        break;
      }
      case "trubar": {
        // Tiskarska stiskalnica + odprta knjiga
        ctx.fillRect(-22, -40, 5, 40);
        ctx.fillRect(17, -40, 5, 40);
        ctx.fillRect(-24, -44, 48, 6);
        ctx.strokeRect(-24, -44, 48, 6);
        ctx.fillRect(-2, -38, 4, 14);
        ctx.fillRect(-14, -24, 28, 5);
        ctx.fillStyle = stone;
        ctx.fillRect(-20, -12, 40, 12);
        ctx.strokeRect(-20, -12, 40, 12);
        ctx.fillStyle = "rgba(245,230,200,0.92)";
        ctx.fillRect(-12, -17, 24, 5);
        break;
      }
      case "valvasor": {
        ctx.fillRect(-28, -40, 56, 40);
        ctx.strokeRect(-28, -40, 56, 40);
        for (const cx of [-28, 28]) {
          ctx.beginPath();
          ctx.ellipse(cx, -22, 8, 26, 0, Math.PI, 0);
          ctx.fillRect(cx - 8, -22, 16, 22);
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(cx - 9, -46);
          ctx.lineTo(cx, -58);
          ctx.lineTo(cx + 9, -46);
          ctx.closePath();
          fillStroke();
        }
        ctx.beginPath();
        ctx.moveTo(-22, -40);
        ctx.lineTo(0, -52);
        ctx.lineTo(22, -40);
        ctx.closePath();
        fillStroke();
        ctx.fillStyle = win;
        for (let i = -16; i <= 12; i += 9) {
          ctx.fillRect(i, -32, 3, 5);
          ctx.fillRect(i, -20, 3, 5);
        }
        break;
      }
      case "train": {
        // Viadukt + parna lokomotiva z dimom
        ctx.fillStyle = stone;
        ctx.beginPath();
        ctx.moveTo(-50, 0);
        ctx.lineTo(-50, -22);
        ctx.lineTo(50, -22);
        ctx.lineTo(50, 0);
        for (let ax = 30; ax >= -30; ax -= 30) {
          ctx.lineTo(ax + 10, 0);
          ctx.arc(ax, 0, 10, 0, Math.PI, true);
        }
        ctx.lineTo(-50, 0);
        ctx.closePath();
        fillStroke();
        ctx.fillStyle = body;
        ctx.fillRect(-20, -38, 30, 14);
        ctx.strokeRect(-20, -38, 30, 14);
        ctx.fillRect(10, -44, 14, 20);
        ctx.strokeRect(10, -44, 14, 20);
        ctx.fillRect(-16, -46, 5, 8);
        ctx.fillStyle = win;
        ctx.fillRect(14, -40, 6, 5);
        ctx.fillStyle = "#94a3b8";
        for (const wx of [-14, -2, 16]) {
          ctx.beginPath();
          ctx.arc(wx, -24, 3.5, 0, Math.PI * 2);
          ctx.fill();
        }
        for (let i = 0; i < 4; i++) {
          const t = ((now * 0.0006 + i * 0.25) % 1);
          ctx.fillStyle = `rgba(203,213,225,${0.45 * (1 - t)})`;
          ctx.beginPath();
          ctx.arc(-13.5 - t * 26, -50 - t * 22, 3 + t * 7, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case "aljaz": {
        // Triglav s snežno kapo in Aljaževim stolpom
        ctx.beginPath();
        ctx.moveTo(-58, 0);
        ctx.lineTo(-34, -38);
        ctx.lineTo(-24, -32);
        ctx.lineTo(0, -72);
        ctx.lineTo(20, -44);
        ctx.lineTo(30, -50);
        ctx.lineTo(58, 0);
        ctx.closePath();
        fillStroke();
        ctx.fillStyle = "rgba(241,245,249,0.92)";
        ctx.beginPath();
        ctx.moveTo(0, -72);
        ctx.lineTo(-12, -52);
        ctx.lineTo(-5, -55);
        ctx.lineTo(0, -50);
        ctx.lineTo(6, -56);
        ctx.lineTo(12, -54);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#cbd5e1";
        ctx.fillRect(-3, -82, 6, 10);
        ctx.beginPath();
        ctx.moveTo(-5, -82);
        ctx.lineTo(0, -88);
        ctx.lineTo(5, -82);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#ef4444";
        ctx.fillRect(0, -95, 7, 4);
        ctx.fillRect(0, -95, 1, 8);
        break;
      }
      case "plecnik": {
        // Tromostovje z balustrado in svetilkami
        ctx.fillStyle = stone;
        ctx.beginPath();
        ctx.moveTo(-54, 0);
        ctx.lineTo(-54, -16);
        ctx.lineTo(54, -16);
        ctx.lineTo(54, 0);
        ctx.lineTo(26, 0);
        ctx.quadraticCurveTo(0, -12, -26, 0);
        ctx.closePath();
        fillStroke();
        ctx.fillStyle = body;
        for (let bx = -50; bx <= 50; bx += 6) ctx.fillRect(bx, -24, 2.5, 8);
        ctx.fillRect(-54, -26, 108, 3);
        for (const lx of [-40, 0, 40]) {
          ctx.fillRect(lx - 1, -40, 2, 14);
          ctx.fillStyle = "#ffb648";
          ctx.beginPath();
          ctx.arc(lx, -42, 3, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = body;
        }
        break;
      }
      case "slovenija91": {
        ctx.fillStyle = "#cbd5e1";
        ctx.fillRect(-1.5, -76, 3, 76);
        const wave = (t) => Math.sin(now * 0.006 + t * 5) * 3;
        const fw = 40;
        const fh = 24;
        const bands = [[255, 255, 255], [0, 82, 180], [237, 28, 36]];
        bands.forEach((c, bi) => {
          ctx.fillStyle = rgba(c);
          ctx.beginPath();
          const yA = -74 + (bi * fh) / 3;
          const yB = yA + fh / 3;
          ctx.moveTo(1.5, yA);
          for (let i = 0; i <= 10; i++) ctx.lineTo(1.5 + (fw * i) / 10, yA + wave(i / 10) * (i / 10));
          for (let i = 10; i >= 0; i--) ctx.lineTo(1.5 + (fw * i) / 10, yB + wave(i / 10) * (i / 10));
          ctx.closePath();
          ctx.fill();
        });
        // Grb (poenostavljen ščit s Triglavom)
        ctx.fillStyle = "#0052b4";
        ctx.strokeStyle = "#ef4444";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(6, -72);
        ctx.lineTo(16, -72);
        ctx.lineTo(16, -64);
        ctx.quadraticCurveTo(11, -59, 6, -64);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.moveTo(7, -64);
        ctx.lineTo(11, -69);
        ctx.lineTo(15, -64);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = stone;
        ctx.fillRect(-10, -4, 20, 4);
        break;
      }
      case "portal2026": {
        const cy = -46;
        const halo = ctx.createRadialGradient(0, cy, 10, 0, cy, 70);
        halo.addColorStop(0, "rgba(251,191,36,0.45)");
        halo.addColorStop(1, "rgba(251,191,36,0)");
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(0, cy, 70, 0, Math.PI * 2);
        ctx.fill();
        for (let i = 0; i < 3; i++) {
          ctx.strokeStyle = ["#ee5d48", "#ffb648", "#fff1e0"][i];
          ctx.lineWidth = 6 - i;
          ctx.beginPath();
          const r = 32 + i * 5;
          const a0 = now * 0.002 * (i % 2 ? -1 : 1) + i;
          ctx.ellipse(0, cy, r * 0.75, r, 0, a0, a0 + Math.PI * 1.6);
          ctx.stroke();
        }
        for (let i = 0; i < 10; i++) {
          const a = now * 0.003 + (i / 10) * Math.PI * 2;
          ctx.fillStyle = "#ee5d48";
          ctx.beginPath();
          ctx.arc(Math.cos(a) * 22, cy + Math.sin(a) * 30, 1.6, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      default: {
        ctx.fillRect(-14, -40, 28, 40);
      }
    }
    ctx.restore();

  }

  starPath(ctx, x, y, R, r) {
    ctx.beginPath();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
      const rad = i % 2 === 0 ? R : r;
      ctx.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fill();
  }

}
