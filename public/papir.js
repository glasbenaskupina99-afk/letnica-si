// ============================================================================
// ČASOLOV — PAPIRNATI PRIZOR (razširi EralySceneRenderer iz scene.js)
// Vse je izrezano iz papirja: med poletom časoplov leti skozi plasti, ki se
// odpirajo proti gledalcu, leta pa tečejo v luni. scene.js skrbi za potek
// poleta, HUD in mejnike, ta datoteka samo riše.
// ============================================================================
{
  const P = EralySceneRenderer.prototype;
  const PAGE = [8, 11, 24];
  const SKY = [
    { year: 0, top: [44, 34, 92], mid: [214, 86, 92], bot: [255, 204, 128], sea: [30, 26, 74] },
    { year: 500, top: [18, 44, 88], mid: [52, 122, 160], bot: [206, 238, 214], sea: [14, 32, 66] },
    { year: 1450, top: [84, 22, 54], mid: [214, 68, 56], bot: [255, 192, 104], sea: [58, 14, 42] },
    { year: 1700, top: [14, 62, 66], mid: [66, 148, 112], bot: [250, 228, 146], sea: [10, 44, 50] },
    { year: 1945, top: [28, 34, 108], mid: [84, 120, 222], bot: [255, 212, 200], sea: [20, 24, 78] },
    { year: 2026, top: [104, 36, 44], mid: [240, 132, 54], bot: [255, 240, 178], sea: [72, 24, 36] }
  ];
  const INK = [14, 10, 44],
    CREAM = [255, 241, 224],
    RED = "#ee5d48",
    DK = "#1b1842";
  P.paperSky = function (y) {
    let a = SKY[0],
      b = SKY[5];
    for (let i = 0; i < 5; i++)
      if (y >= SKY[i].year && y <= SKY[i + 1].year) {
        a = SKY[i];
        b = SKY[i + 1];
        break;
      }
    const t = smoothstep(0, 1, (y - a.year) / Math.max(1, b.year - a.year)),
      o = {};
    for (const k of ["top", "mid", "bot", "sea"]) o[k] = mixRGB(a[k], b[k], t);
    if (this.goldenGlow > 0.001) {
      o.top = mixRGB(o.top, [206, 92, 40], this.goldenGlow * 0.3);
      o.mid = mixRGB(o.mid, [244, 168, 72], this.goldenGlow * 0.3);
      o.bot = mixRGB(o.bot, [255, 232, 160], this.goldenGlow * 0.6);
    }
    return o;
  };
  const hero = (s) => s.isPreview,
    wide = (s) => s.isPreview && s.W >= 760;
  const small = (s) => !s.isPreview && s.H < 175;
  Object.defineProperty(P, "groundY", {
    get() {
      return hero(this) ? (wide(this) ? this.H - 104 : Math.max(118, this.H * 0.25)) : this.H - 34;
    },
    configurable: true
  });
  Object.defineProperty(P, "shipScale", {
    get() {
      return hero(this) ? (wide(this) ? 1.55 : 0.98) : small(this) ? 0.68 : this.W < 520 ? 0.86 : 1.25;
    },
    configurable: true
  });
  Object.defineProperty(P, "shipBaseX", {
    get() {
      return hero(this) ? this.W * (wide(this) ? 0.765 : 0.6) : this.W * (this.W < 520 ? 0.24 : 0.3);
    },
    configurable: true
  });
  P.shipY = function (now) {
    const hv = Math.sin(now * 0.0016) * (hero(this) && wide(this) ? 6 : 3),
      base = hero(this) ? (wide(this) ? 0.35 : 0.125) : small(this) ? 0.44 : 0.47;
    return this.H * base + hv - this.speed * 10 + this.stallDip;
  };
  // list papirja: mehka senca + svetel rob
  function paper(ctx, p, col, d = 3, rule = "nonzero", edge = 0.22) {
    ctx.lineJoin = "round";
    if (d < 2) {
      ctx.translate(0, d);
      ctx.fillStyle = "rgba(12,6,40,.24)";
      ctx.fill(p, rule);
      ctx.translate(0, -d);
    } else
      for (let k = 3; k > 0; k--) {
        const o = k * d * 0.62;
        ctx.translate(0, o);
        ctx.strokeStyle = "rgba(12,6,40,.07)";
        ctx.lineWidth = k * d * 0.9;
        ctx.stroke(p);
        ctx.fillStyle = "rgba(12,6,40,.11)";
        ctx.fill(p, rule);
        ctx.translate(0, -o);
      }
    ctx.fillStyle = col;
    ctx.fill(p, rule);
    if (edge) {
      ctx.strokeStyle = `rgba(255,255,255,${edge})`;
      ctx.lineWidth = 1;
      ctx.stroke(p);
    }
  }
  // plast, ki se ne spreminja, se nariše enkrat in nato samo prekopira
  P.cached = function (name, key, draw) {
    const L = this.layers || (this.layers = {}),
      c = L[name] || (L[name] = { cv: document.createElement("canvas"), key: "" }),
      k = `${key}|${this.W}|${this.H}|${this.dpr}`;
    if (c.key !== k) {
      c.key = k;
      c.cv.width = Math.round(this.W * this.dpr);
      c.cv.height = Math.round(this.H * this.dpr);
      const x = c.cv.getContext("2d");
      x.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      draw(x);
    }
    this.ctx.drawImage(c.cv, 0, 0, this.W, this.H);
  };
  const poly = (...a) => {
    const p = new Path2D();
    a.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
    p.closePath();
    return p;
  };
  const thread = (ctx, x, y0, y1) => {
    ctx.strokeStyle = "rgba(255,241,224,.4)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y0);
    ctx.lineTo(x, y1);
    ctx.stroke();
  };
  const center = (s) => (hero(s) ? (wide(s) ? [0.775 * s.W, 0.37 * s.H] : [0.64 * s.W, 0.13 * s.H]) : [0.56 * s.W, 0.42 * s.H]);
  P.drawSun = function (ctx, now, sky) {
    // tunel casa: med poletom plasti potujejo iz sredisca proti gledalcu
    const W = this.W,
      H = this.H,
      h = hero(this),
      w = wide(this),
      [cx, cy] = center(this),
      fb = h ? 0 : this.flightBlend;
    const lit = mixRGB(sky.bot, [255, 250, 226], 0.45);
    let g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(W, H) * 0.5);
    g.addColorStop(0, rgba(lit));
    g.addColorStop(0.35, rgba(sky.bot));
    g.addColorStop(1, rgba(sky.mid));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    const RX = h ? (w ? [0.125, 0.165, 0.21, 0.26] : [0.2, 0.27, 0.35, 0.44]) : [0.24, 0.33, 0.43, 0.55],
      RY = h ? (w ? [0.29, 0.37, 0.46, 0.56] : [0.085, 0.115, 0.15, 0.19]) : [0.36, 0.47, 0.6, 0.76];
    const at = (A, u) =>
      u < 0
        ? A[0] * (1 + u * 0.55)
        : u < 3
          ? lerp(A[Math.floor(u)], A[Math.min(3, Math.floor(u) + 1)], u % 1)
          : A[3] * Math.pow(1.34, u - 3);
    const STEP = 52,
      pos = h ? 0 : this.displayYear / STEP,
      b = Math.floor(pos),
      fr = pos - b;
    for (let k = -1; k <= 6; k++) {
      const u = k + fr;
      if (h && (k < 0 || k > 3)) continue;
      if (!h && k > 3 && at(RX, u - 1) > 0.95 && at(RY, u - 1) > 1.1) break;
      const id = b - k,
        sk = h ? sky : this.paperSky(clamp(this.displayYear + (1.5 - u) * STEP * 0.8 * fb, 0, goalYear)),
        outer = h ? PAGE : sk.top,
        a = clamp(u + 1, 0, 1);
      const v = clamp(u, 0, 3),
        C = [mixRGB(sk.bot, sk.mid, 0.55), sk.mid, mixRGB(sk.mid, outer, 0.55), outer],
        col = mixRGB(C[Math.floor(v)], C[Math.min(3, Math.floor(v) + 1)], v % 1);
      const m = ((id % 7) + 7) % 7,
        n = 11 + (m % 4) * 2,
        ph = m * 1.7 + this.displayYear * 0.0022 * (id % 2 ? -1 : 1),
        rx = at(RX, u) * W,
        ry = at(RY, u) * H;
      const pt = (q) => [
        cx + Math.cos(q) * rx * (1 + 0.05 * Math.sin(3 * q + m)),
        cy + Math.sin(q) * ry * (1 + 0.05 * Math.sin(3 * q + m))
      ];
      const p = new Path2D();
      p.rect(-60, -60, W + 120, H + 120);
      let q = pt(ph);
      p.moveTo(q[0], q[1]);
      for (let z = 0; z < n; z++) {
        const e = pt(ph + ((z + 1) / n) * Math.PI * 2),
          c = pt(ph + ((z + 0.5) / n) * Math.PI * 2);
        p.quadraticCurveTo(cx + (c[0] - cx) * 1.2, cy + (c[1] - cy) * 1.2, e[0], e[1]);
      }
      p.closePath();
      ctx.globalAlpha = a * a;
      paper(ctx, p, rgba(col), (h ? 7 : 5) * (1 + fb * 0.35 * v), "evenodd", 0.16);
      ctx.globalAlpha = 1;
    }
    const mb = h ? 0 : this.moonK || 0;
    // luna je ura: med poletom zraste, dobi zobcke in v njej tecejo leta
    const mr = (h ? (w ? 58 : 33) : Math.min(42, H * 0.2)) * (1 + mb * 0.42),
      m = new Path2D();
    if (mb > 0.02) {
      const T = new Path2D(),
        R = mr + 9 * mb,
        N = 24,
        o = this.displayYear * 0.02;
      for (let i = 0; i < N; i++) {
        const a = o + (i / N) * Math.PI * 2,
          q = (Math.PI / N) * 0.55;
        for (const [r, d] of [
          [mr - 2, -q * 1.3],
          [R, -q],
          [R, q],
          [mr - 2, q * 1.3]
        ]) {
          const X = cx + Math.cos(a + d) * r,
            Y = cy + Math.sin(a + d) * r;
          i || r !== mr - 2 || d > 0 ? T.lineTo(X, Y) : T.moveTo(X, Y);
        }
      }
      T.closePath();
      paper(ctx, T, "#ffc46b", 3);
    }
    m.arc(cx, cy, mr, 0, 7);
    paper(ctx, m, "#fffaea", 4);
  };
  function star(ctx, x, y, r, col, rot) {
    const p = new Path2D();
    for (let i = 0; i < 10; i++) {
      const a = rot + (i * Math.PI) / 5 - Math.PI / 2,
        q = i % 2 ? r * 0.46 : r;
      p[i ? "lineTo" : "moveTo"](x + Math.cos(a) * q, y + Math.sin(a) * q);
    }
    p.closePath();
    paper(ctx, p, col, 2);
  }
  P.drawHanging = function (ctx, now) {
    const W = this.W,
      H = this.H,
      h = hero(this),
      w = wide(this);
    const L = h
      ? w
        ? [
            [0.5, 0.2, 9],
            [0.565, 0.095, 6],
            [0.9, 0.13, 10],
            [0.955, 0.27, 7],
            [0.475, 0.42, 6]
          ]
        : [
            [0.12, 0.07, 5],
            [0.26, 0.12, 4],
            [0.93, 0.09, 6]
          ]
      : W < 520
        ? [
            [0.06, 0.42, 5],
            [0.95, 0.5, 6]
          ]
        : [
            [0.05, 0.42, 7],
            [0.42, 0.3, 6],
            [0.93, 0.44, 7],
            [0.8, 0.3, 5]
          ];
    const sp = W + 160;
    L.forEach(([u, v, r], i) => {
      const a = Math.sin(now * 0.0009 + i * 2) * 0.05 + this.speed * 0.32,
        d = h ? 0 : this.displayYear * this.pxPerYear * (0.45 + 0.15 * (i % 3)),
        x0 = h ? u * W : ((((u * W - d) % sp) + sp) % sp) - 80,
        x = x0 + Math.sin(a) * v * H,
        y = v * H * Math.cos(a);
      ctx.strokeStyle = "rgba(255,241,224,.35)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x0, 0);
      ctx.lineTo(x, y);
      ctx.stroke();
      star(ctx, x, y, r, i % 2 ? "#fff1e0" : "#ffc46b", a * 4);
    });
  };
  P.drawClouds = function (ctx, now, worldPx, sky) {
    const W = this.W,
      span = W + 420,
      h = hero(this),
      k = h ? (wide(this) ? 0.8 : 0.5) : small(this) ? 0.42 : 0.62;
    this.clouds.forEach((cl, i) => {
      if (cl.depth > 0.7 || i % 3) return;
      const x = ((((cl.x * span - worldPx * cl.depth - now * cl.drift * cl.depth * 5) % span) + span) % span) - 200,
        y = h ? this.H * (wide(this) ? 0.6 + 0.05 * cl.y : 0.17 + 0.03 * cl.y) : this.groundY * (0.5 + 0.16 * cl.y),
        s = cl.scale * k;
      const p = new Path2D();
      p.moveTo(x, y);
      p.lineTo(x + 110 * s, y);
      p.arc(x + 98 * s, y - 12 * s, 15 * s, 0.9, -1.5, true);
      p.arc(x + 66 * s, y - 24 * s, 23 * s, -0.1, -2.7, true);
      p.arc(x + 30 * s, y - 15 * s, 18 * s, -1.1, -3.3, true);
      p.arc(x + 10 * s, y - 7 * s, 9 * s, -1.4, -4.6, true);
      p.closePath();
      const near = h ? 0 : clamp(1.6 - Math.abs(x + 55 * s - center(this)[0]) / 80, 0, 1) * (this.moonK || 0);
      if (near > 0.98) return;
      ctx.globalAlpha = 1 - near;
      paper(ctx, p, rgba(mixRGB(CREAM, sky.bot, 0.25)), 2.5 * Math.max(1, k));
      ctx.globalAlpha = 1;
    });
  };
  const mount = (x, b, w, h) =>
    poly(
      [x - w * 0.5, b],
      [x - w * 0.3, b - h * 0.4],
      [x - w * 0.22, b - h * 0.45],
      [x, b - h],
      [x + w * 0.13, b - h * 0.73],
      [x + w * 0.2, b - h * 0.77],
      [x + w * 0.36, b - h * 0.38],
      [x + w * 0.5, b]
    );
  function range(s, ctx, x0, x1, gY, sc, gap, hB, hV, wK, col, seed, d, fold) {
    for (let i = Math.floor((x0 + sc) / gap) - 2; i <= Math.ceil((x1 + sc) / gap) + 2; i++) {
      const r = hash1(i * seed),
        h = hB + hV * r,
        x = i * gap - sc + (hash1(i * 3.3 + seed) - 0.5) * gap * 0.4,
        w = h * wK,
        b = gY + 3;
      paper(ctx, mount(x, b, w, h), rgba(col), d);
      ctx.fillStyle = "rgba(16,8,50,.16)";
      ctx.fill(
        poly(
          [x, b - h],
          [x + w * 0.13, b - h * 0.73],
          [x + w * 0.2, b - h * 0.77],
          [x + w * 0.36, b - h * 0.38],
          [x + w * 0.5, b],
          [x + w * 0.08, b],
          [x + w * 0.05, b - h * 0.4],
          [x - w * 0.02, b - h * 0.7]
        )
      );
      paper(
        ctx,
        poly(
          [x, b - h - 0.5],
          [x + w * 0.13, b - h * 0.73],
          [x + w * 0.09, b - h * 0.66],
          [x + w * 0.05, b - h * 0.72],
          [x + w * 0.01, b - h * 0.6],
          [x - w * 0.04, b - h * 0.7],
          [x - w * 0.08, b - h * 0.62],
          [x - w * 0.105, b - h * 0.72]
        ),
        "#fff6ea",
        d * 0.6
      );
    }
  }
  const sheet = (ctx, x0, x1, b, sc, col, f, d) => {
    const p = new Path2D();
    p.moveTo(x0, b);
    for (let x = x0; x <= x1 + 6; x += 6) p.lineTo(x, f(x + sc));
    p.lineTo(x1 + 6, b);
    p.closePath();
    paper(ctx, p, rgba(col), d);
  };
  P.drawLand = function (ctx, sky, mL, mR, gY, wp, z, shipX, ppy) {
    const h = hero(this),
      dk = h ? PAGE : sky.sea;
    range(
      this,
      ctx,
      mL,
      mR,
      gY,
      wp * 0.1,
      120 * z,
      (h ? 34 : 36) * z,
      18 * z,
      2.2,
      mixRGB(sky.mid, sky.bot, 0.42),
      2.7,
      h ? 5 : 3
    );
    range(
      this,
      ctx,
      mL,
      mR,
      gY,
      wp * 0.2 + 60 * z,
      175 * z,
      (h ? 36 : 40) * z,
      26 * z,
      1.9,
      mixRGB(sky.mid, dk, 0.28),
      1.9,
      h ? 6 : 3
    );
    const s1 = wp * 0.4,
      s2 = wp * 0.62,
      f1 = (x) => gY - (20 + 8 * Math.sin((x * 0.011) / z + 1) + 4 * Math.sin((x * 0.027) / z)) * z * 0.9,
      f2 = (x) => gY - (8 + 5 * Math.sin((x * 0.0095) / z + 0.4) + 2.5 * Math.sin((x * 0.024) / z + 2.2)) * z;
    const c1 = mixRGB(sky.mid, dk, 0.52),
      c2 = mixRGB(sky.mid, dk, 0.76),
      gl = mixRGB(sky.bot, [255, 196, 96], 0.5);
    sheet(ctx, mL, mR, gY + 4, s1, c1, f1, h ? 6 : 3);
    // vasica s cerkvico in lučmi v oknih
    const G = 235 * z;
    for (let i = Math.floor((mL + s1) / G) - 1; i <= (mR + s1) / G + 1; i++) {
      const bx = i * G + (h ? (wide(this) ? 300 : 40) : 130 * z);
      [
        [-34, 15, 13, 0],
        [-15, 12, 10, 0],
        [2, 11, 17, 1],
        [17, 16, 12, 0],
        [36, 12, 10, 0]
      ].forEach(([dx, w, hh, ch], n) => {
        const wx = bx + dx * z * 0.9,
          x = wx - s1,
          b = f1(wx) + 3 * z,
          k = z * 0.82,
          W2 = (w * k) / 2;
        ctx.fillStyle = "rgba(12,6,40,.2)";
        ctx.fillRect(x - W2 + 2, b - hh * k + 3, w * k, hh * k);
        ctx.fillStyle = rgba(mixRGB(CREAM, sky.bot, n % 2 ? 0.5 : 0.15));
        ctx.fillRect(x - W2, b - hh * k, w * k, hh * k);
        paper(
          ctx,
          ch
            ? poly([x - W2 - 1, b - hh * k], [x, b - hh * k - 22 * k], [x + W2 + 1, b - hh * k])
            : poly([x - W2 - 3 * k, b - hh * k + 1], [x, b - hh * k - 8 * k], [x + W2 + 3 * k, b - hh * k + 1]),
          n % 2 ? rgba(mixRGB(sky.mid, dk, 0.35)) : RED,
          1.5
        );
        ctx.fillStyle = "#ffb648";
        if (ch) {
          ctx.beginPath();
          ctx.arc(x, b - hh * k + 5 * k, 2 * k, 0, 7);
          ctx.fill();
        } else {
          ctx.fillRect(x - W2 + 2.5 * k, b - hh * k + 4 * k, 2.6 * k, 3.4 * k);
          ctx.fillRect(x + W2 - 5 * k, b - hh * k + 4 * k, 2.6 * k, 3.4 * k);
        }
      });
    }
    ERA_GATES.forEach((q) => {
      const x = shipX + (q.year - this.displayYear) * ppy;
      if (x > mL - 80 && x < mR + 80) this.drawEraGate(ctx, x, gY, q);
    });
    sheet(ctx, mL, mR, gY + 4, s2, c2, f2, h ? 6 : 3);
    const sp = 19 * z ** 0.8;
    for (let i = Math.floor((mL + s2) / sp); i <= Math.ceil((mR + s2) / sp); i++) {
      const r = hash1(i * 1.731);
      if (r < 0.52) continue;
      const wx = i * sp + hash1(i * 9.1) * 8,
        x = wx - s2,
        b = f2(wx) + 5,
        H2 = (10 + r * 12) * z ** 0.8,
        w = H2 * 0.3;
      paper(
        ctx,
        poly(
          [x, b - H2],
          [x + w * 0.6, b - H2 * 0.55],
          [x + w * 0.35, b - H2 * 0.55],
          [x + w, b],
          [x - w, b],
          [x - w * 0.35, b - H2 * 0.55],
          [x - w * 0.6, b - H2 * 0.55]
        ),
        rgba(mixRGB(c2, r > 0.8 ? gl : dk, r > 0.8 ? 0.3 : 0.45)),
        1.5,
        "nonzero",
        0.14
      );
    }
  };
  P.drawFrame = function (now, dt) {
    const ctx = this.ctx,
      W = this.W,
      H = this.H,
      gY = this.groundY,
      ppy = this.pxPerYear,
      wp = this.displayYear * ppy,
      shipX = this.shipBaseX,
      sky = this.paperSky(hero(this) ? 0 : this.displayYear),
      z = hero(this) ? (wide(this) ? 1.75 : 0.95) : Math.min(1.35, gY / 150);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    // luna drži letnico, dokler je napis poleta viden
    const o = this.dom && this.dom.overlay,
      on = o && o.classList.contains("visible") ? 1 : 0;
    this.moonK = lerp(this.moonK || 0, on, 1 - Math.exp(-dt / 220));
    if (!on && this.moonK < 0.01) this.moonK = 0;
    const still = hero(this) || (!this.isFlying && this.flightBlend < 0.01 && !this.moonK && this.goldenGlow < 0.001);
    if (still) this.cached("nebo", hero(this) ? "meni" : this.displayYear, (x) => this.drawSun(x, now, sky));
    else this.drawSun(ctx, now, sky);
    this.drawHanging(ctx, now);
    ctx.save();
    const sh = PREFERS_REDUCED_MOTION ? 0 : this.shake * 4,
      zm = 1 - this.speed * 0.05;
    ctx.translate(shipX + (Math.random() - 0.5) * sh, H * 0.6);
    ctx.scale(zm, zm);
    ctx.translate(-shipX, -H * 0.6);
    const mL = -W * 0.12,
      mR = W * 1.12;
    this.drawClouds(ctx, now, wp, sky);
    if (still && !hero(this) && this.speed < 0.002 && this.shake < 0.01)
      this.cached("pokrajina", this.displayYear, (x) => this.drawLand(x, sky, mL, mR, gY, wp, z, shipX, ppy));
    else this.drawLand(ctx, sky, mL, mR, gY, wp, z, shipX, ppy);
    const lk = hero(this) ? (wide(this) ? 1.25 : 0.72) : small(this) ? 0.8 : 1.12;
    LANDMARKS.forEach((l) => {
      const x = shipX + (l.year - this.displayYear) * ppy;
      if (x > mL - 200 && x < mR + 200) {
        ctx.save();
        ctx.translate(x, gY);
        ctx.scale(lk, lk);
        ctx.shadowColor = "rgba(12,6,40,.26)";
        ctx.shadowOffsetY = 2.5 * this.dpr;
        this.drawLandmark(ctx, 0, 0, l, now, sky);
        ctx.restore();
        if (!hero(this) && Math.abs(x - shipX) > 70) {
          thread(ctx, x, gY - l.h * lk - 8, gY - l.h * lk);
          ctx.font = "700 11px Inter,sans-serif";
          ctx.textAlign = "center";
          const w = ctx.measureText(l.name).width + 16,
            y = Math.max(gY - l.h * lk - 28, small(this) ? 44 : 6),
            M = center(this);
          if ((this.moonK || 0) > 0.3 && Math.abs(x - M[0]) < w / 2 + (small(this) ? 44 : 62) && y < M[1] + 62) return;
          {
            const p = poly([x - w / 2, y], [x + w / 2, y], [x + w / 2, y + 20], [x - w / 2, y + 20]);
            paper(ctx, p, "#fff1e0", 2);
          }
          ctx.fillStyle = DK;
          ctx.fillText(l.name, x, y + 14);
        }
      }
    });
    this.drawGround(ctx, mL, mR, gY, ppy, shipX, sky);
    const y = this.shipY(now),
      x = shipX + this.shipDX;
    this.drawParticles(ctx, dt);
    this.drawTimeAirship(ctx, now, x, y);
    ctx.restore();
    if (this.flash > 0.01) {
      ctx.fillStyle = rgba(this.flashColor, this.flash * 0.16);
      ctx.fillRect(0, 0, W, H);
    }
    if (this.tension > 0.01 && !this.isFlying) {
      ctx.strokeStyle = `rgba(238,93,72,${this.tension * (0.5 + 0.4 * Math.sin(now * 0.012))})`;
      ctx.lineWidth = 14;
      ctx.strokeRect(0, 0, W, H);
    }
  };
  P.drawEraGate = function (ctx, x, gY, q) {
    if (hero(this)) return;
    const near = x - this.shipBaseX;
    if (near > -150 && near < 45) return;
    const t = q.name[0] + q.name.slice(1).toLowerCase();
    ctx.font = "700 12px Inter,sans-serif";
    const w = ctx.measureText(t).width + 24,
      y = gY - 62;
    ctx.fillStyle = "#fff1e0";
    ctx.fillRect(x - 1.5, y - 4, 3, 66);
    paper(ctx, poly([x, y], [x + w, y], [x + w - 7, y + 11], [x + w, y + 22], [x, y + 22]), RED, 2);
    ctx.fillStyle = "#2a0d1c";
    ctx.textAlign = "left";
    ctx.fillText(t, x + 8, y + 15);
  };
  P.drawGround = function (ctx, x0, x1, gY, ppy, shipX, sky) {
    const H = this.H,
      h = hero(this),
      off = this.displayYear * ppy * 0.9,
      now = performance.now();
    if (h) {
      const n = 4;
      for (let i = 0; i < n; i++) {
        const b = gY + (wide(this) ? (H - gY) * i * 0.2 : i * 9),
          A = wide(this) ? 8 : 5,
          L = wide(this) ? 40 : 26;
        const p = new Path2D(),
          o = (off * (1 + i * 0.15) + i * L * 0.5 + now * 0.006 * (i % 2 ? 1 : -1)) % L;
        p.moveTo(x0, H + 60);
        p.lineTo(x0, b + A);
        for (let x = x0 - o - L; x < x1 + L; x += L) p.quadraticCurveTo(x + L / 2, b - A, x + L, b + A);
        p.lineTo(x1 + L, H + 60);
        p.closePath();
        paper(ctx, p, rgba(mixRGB(mixRGB(sky.mid, [70, 90, 190], 0.55), PAGE, Math.min(1, 0.3 + i * 0.234))), 5, "nonzero", 0.16);
      }
      return;
    }
    const p = new Path2D();
    p.rect(x0, gY, x1 - x0, H - gY + 60);
    paper(ctx, p, "#fff1e0", 3);
    ctx.fillStyle = RED;
    const s = shipX - this.displayYear * ppy;
    ctx.fillRect(Math.max(x0, s), gY, Math.max(0, shipX - Math.max(x0, s)), 4);
    ctx.textAlign = "center";
    ctx.font = "700 12px Inter,sans-serif";
    for (
      let y = Math.max(0, Math.floor((this.displayYear - (shipX - x0) / ppy) / 10) * 10);
      y <= Math.min(2030, this.displayYear + (x1 - shipX) / ppy);
      y += 10
    ) {
      const x = shipX + (y - this.displayYear) * ppy,
        c = y % 100 === 0,
        f = y % 50 === 0;
      ctx.fillStyle = `rgba(27,24,66,${c ? 1 : f ? 0.8 : 0.4})`;
      ctx.fillRect(x - 0.5, gY + 4, c ? 2 : 1, c ? 9 : f ? 6 : 4);
      if (f) ctx.fillText(y, x, gY + 26);
    }
    ctx.fillStyle = RED;
    ctx.beginPath();
    ctx.moveTo(shipX, gY);
    ctx.lineTo(shipX - 6, gY + 10);
    ctx.lineTo(shipX + 6, gY + 10);
    ctx.fill();
  };
  // sličica v Zbirki mejnikov
  P.drawLandmarkThumb = function (ctx, w, h, lm, unlocked) {
    const sky = this.paperSky(lm.year),
      gY = h - 16,
      s = Math.min(1.25, (h - 34) / (lm.h + 10)),
      cx = w / 2,
      cy = h * 0.46;
    ctx.fillStyle = rgba(mixRGB(sky.bot, [255, 250, 226], 0.35));
    ctx.fillRect(0, 0, w, h);
    [
      [0.27, 0.4, 0.5],
      [0.4, 0.58, 1],
      [0.54, 0.8, 2]
    ].forEach(([rx, ry, c], i) => {
      const p = new Path2D();
      p.rect(-20, -20, w + 40, h + 40);
      const n = 11 + i * 2,
        at = (a, k) => [cx + Math.cos(a) * rx * w * k, cy + Math.sin(a) * ry * h * k];
      p.moveTo(...at(i, 1));
      for (let z = 0; z < n; z++)
        p.quadraticCurveTo(...at(i + ((z + 0.5) / n) * Math.PI * 2, 1.2), ...at(i + ((z + 1) / n) * Math.PI * 2, 1));
      p.closePath();
      paper(
        ctx,
        p,
        rgba(c < 1 ? mixRGB(sky.bot, sky.mid, 0.55) : c < 2 ? sky.mid : mixRGB(sky.mid, sky.top, 0.6)),
        3,
        "evenodd",
        0.16
      );
    });
    sheet(ctx, -4, w + 4, h + 4, lm.year, mixRGB(sky.mid, sky.sea, 0.5), (x) => gY - 9 - 6 * Math.sin(x * 0.03), 3);
    ctx.save();
    ctx.translate(cx, gY);
    ctx.scale(s, s);
    ctx.shadowColor = "rgba(12,6,40,.26)";
    ctx.shadowOffsetY = 5;
    this.drawLandmark(ctx, 0, 0, lm, 1000, sky);
    ctx.restore();
    ctx.fillStyle = rgba(mixRGB(sky.mid, sky.sea, 0.8));
    ctx.fillRect(0, gY, w, h - gY);
    if (!unlocked) {
      ctx.fillStyle = "rgba(8,11,24,.86)";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "rgba(255,241,224,.6)";
      ctx.font = "900 34px Fraunces, Georgia, serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("?", cx, h / 2);
    }
  };
  const HULL = new Path2D("M-53-8C-44-23-16-30 9-29C33-28 49-19 54-8C49 3 33 12 9 13C-16 14-44 7-53-8Z");
  const BITS = ["#fff1e0", "#ffc46b", "#ff7a5c", "#8fd9bd", "#a9c0ff"];
  P.spawnEffects = function (now, dt) {
    if (this.isPreview || PREFERS_REDUCED_MOTION) return;
    const s = this.shipScale,
      f = dt / 16.67,
      x = this.shipBaseX + this.shipDX - 30 * s,
      y = this.shipY(now) + 27 * s;
    if (this.isFlying && this.flightKind === "stall") {
      // motor pokašljuje: siv papir
      if (Math.random() < 0.2 * f)
        this.particles.push({
          x,
          y,
          vx: -0.6 - Math.random(),
          vy: -0.5 - Math.random() * 0.5,
          size: 2 + Math.random() * 2,
          life: 0.8,
          decay: 0.014,
          gravity: -0.004,
          col: Math.random() < 0.5 ? "#8d86a8" : "#5f5880",
          rot: Math.random() * 6
        });
      return;
    }
    if (this.speed < 0.05) return;
    const n = (0.55 + this.speed * 1.7) * f;
    for (let i = 0; i < Math.floor(n) + (Math.random() < n % 1 ? 1 : 0); i++)
      this.particles.push({
        x: x + (Math.random() - 0.5) * 4,
        y: y + (Math.random() - 0.5) * 5,
        vx: -(1.5 + this.speed * 9 + Math.random() * 2),
        vy: (Math.random() - 0.5) * 0.9,
        size: 1.8 + Math.random() * 2.2,
        life: 1,
        decay: 0.015 + Math.random() * 0.014,
        gravity: 0.025,
        col: BITS[Math.floor(Math.random() * 5)],
        rot: Math.random() * 6
      });
    if (this.particles.length > 220) this.particles.splice(0, this.particles.length - 220);
  };
  P.drawParticles = function (ctx, dt) {
    const f = dt / 16.67;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * f;
      p.y += p.vy * f;
      p.vy += (p.gravity || 0) * f;
      p.vx *= Math.pow(0.985, f);
      p.life -= p.decay * f;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.rot = (p.rot || i) + 0.16 * f;
      const col = p.col || (p.col = BITS[i % 3]),
        big = p.star;
      ctx.save();
      ctx.globalAlpha = Math.min(1, p.life * 2.5);
      if (big) star(ctx, p.x, p.y, p.size * 2.1, col, p.rot);
      else {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(1, 0.35 + 0.65 * Math.abs(Math.sin(p.rot * 1.7)));
        ctx.fillStyle = "rgba(12,6,40,.25)";
        ctx.fillRect(-p.size, -p.size * 0.6 + 1.5, p.size * 2.2, p.size * 1.5);
        ctx.fillStyle = col;
        ctx.fillRect(-p.size, -p.size * 0.7, p.size * 2.2, p.size * 1.5);
      }
      ctx.restore();
    }
  };
  P.drawTimeAirship = function (ctx, now, x, y) {
    const s = this.shipScale,
      st = this.isFlying && this.flightKind === "stall",
      h = hero(this);
    // sij lučke
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const R = 95 * s * (1 + 0.03 * Math.sin(now * 0.003)),
      g = ctx.createRadialGradient(x, y - 6 * s, 10, x, y - 6 * s, R);
    g.addColorStop(0, `rgba(255,150,60,${0.42 + this.goldenGlow * 0.3})`);
    g.addColorStop(1, "rgba(255,120,40,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - R, y - R, 2 * R, 2 * R);
    ctx.restore();
    // vrvici gledališča
    if (!h || wide(this)) {
      thread(ctx, x - 22 * s, 0, y - 26 * s);
      thread(ctx, x + 24 * s, 0, y - 26 * s);
    }
    ctx.save();
    ctx.translate(x + (st ? (Math.random() - 0.5) * 1.6 : 0), y);
    ctx.rotate(this.shipPitch + Math.sin(now * 0.0011) * 0.018);
    ctx.scale(s, s);
    const F = (c, d, k = 1.1) => paper(ctx, new Path2D(d), c, k, "nonzero", 0.25);
    F("#c43a35", "M-42-9L-70-9Q-66-4-66-1Q-66 3-70 7L-44-3Z");
    F(RED, "M-38-15L-66-33Q-62-18-57-9L-44-9Z");
    F("#a72c31", "M-38-1L-66 17Q-62 1-57-9L-44-9Z");
    ctx.strokeStyle = "#3b2c66";
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-20, 10);
    ctx.lineTo(-17, 23);
    ctx.moveTo(20, 10);
    ctx.lineTo(17, 23);
    ctx.stroke();
    paper(ctx, HULL, "#ff9d45", 1.5);
    ctx.save();
    ctx.clip(HULL);
    const q = ctx.createRadialGradient(4, -4, 2, 2, -8, 54);
    q.addColorStop(0, "#fffbe0");
    q.addColorStop(0.35, "#ffdf8c");
    q.addColorStop(0.8, "#ff9f47");
    q.addColorStop(1, "#ee6a3c");
    ctx.fillStyle = q;
    ctx.fillRect(-60, -35, 120, 55);
    // rebra lampijona: prepognjen papir
    for (let i = -5; i <= 5; i++) {
      const c = i * 9.5,
        b = c * 0.16;
      ctx.strokeStyle = "rgba(190,62,30,.42)";
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(c * 0.62, -32);
      ctx.quadraticCurveTo(c + b + 3 * Math.sign(i), -8, c * 0.62, 16);
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,235,.5)";
      ctx.beginPath();
      ctx.moveTo(c * 0.62 + 1.2, -32);
      ctx.quadraticCurveTo(c + b + 3 * Math.sign(i) + 1.2, -8, c * 0.62 + 1.2, 16);
      ctx.stroke();
    }
    ctx.restore();
    F("#a72c31", "M48-15Q56-14 58-8Q56-2 48-1Q51-8 48-15Z", 0.6);
    F("#1b1842", "M7 15.500h9v7h-9zM9 5.500h5v5.500H9zM6.500 9.800h10v1.500h-10z", 0.4);
    ctx.fillStyle = "#ffd9b0";
    ctx.beginPath();
    ctx.arc(11.5, 13.2, 3, 0, 7);
    ctx.fill();
    ctx.fillStyle = "#1b1842";
    ctx.fillRect(6.5, 9.8, 10, 1.5);
    const l = 8 + this.speed * 16;
    ctx.fillStyle = "#fff1e0";
    ctx.beginPath();
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      ctx.lineTo(10 - t * l, 15.3 + Math.sin(now * 0.009 + t * 5) * 1.4 * t + t * 2);
    }
    for (let i = 6; i >= 0; i--) {
      const t = i / 6;
      ctx.lineTo(10 - t * l, 17.6 + Math.sin(now * 0.009 + t * 5) * 1.4 * t + t * 2);
    }
    ctx.fill();
    F("#3b2c78", "M-25 21.500H26L22.500 32Q21.500 35 18 35H-16Q-20 35-21.500 32Z");
    F(
      "#fff1e0",
      "M-26 20.500H27V23.500l-3.300 2-3.300-2-3.300 2-3.300-2-3.300 2-3.300-2-3.300 2-3.300-2-3.300 2-3.300-2-3.300 2-3.300-2-3.300 2-3.300-2-3.300 2-3.300-2Z",
      0.5
    );
    ctx.fillStyle = "#ffc860";
    for (const u of [-14, -5, 4, 13]) {
      ctx.beginPath();
      ctx.arc(u, 29, 2, 0, 7);
      ctx.fill();
    }
    ctx.translate(-28, 27);
    const sp = Math.cos(this.propellerAngle);
    ctx.fillStyle = "#1b1842";
    ctx.fillRect(0, -1.5, 5, 3);
    ctx.strokeStyle = "#fff1e0";
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, -sp * 9.5);
    ctx.lineTo(0, sp * 9.5);
    ctx.stroke();
    ctx.restore();
  };
}
