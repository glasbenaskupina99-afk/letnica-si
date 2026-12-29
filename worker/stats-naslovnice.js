// ============================================================================
// ČASOPISNI ČASOLOV — anonimna statistika
//   POST /api/naslovnica/visit      ob odprtju strani /naslovnice
//   POST /api/naslovnica/play       ob koncu vsake naslovnice
//   GET  /statistika?igra=casopisni zasebna stran (ista prijava kot /statistika)
// ============================================================================
import "../public/naslovnice/jedro.js";
import NASLOVNICE from "../public/naslovnice/pages.json";
import { todayKeyLjubljana } from "./pages.js";
import { esc, shiftKey, visitorHash, rateLimit, STATS_CSS, statsTabs } from "./stats.js";

const N = globalThis.CasolovNaslovnice;
const BY_ID = new Map(NASLOVNICE.map((p) => [p.id, p]));

export async function recordCoverVisit(request, env, json) {
  const day = todayKeyLjubljana();
  await env.DB.prepare(
    `INSERT INTO naslovnice_visits (day, visitor, views, first_at) VALUES (?, ?, 1, ?)
     ON CONFLICT (day, visitor) DO UPDATE SET views = MIN(views + 1, 10000)`
  )
    .bind(day, await visitorHash(env, request, day), Date.now())
    .run();
  if (Math.random() < 0.01) await env.DB.prepare("DELETE FROM naslovnice_visits WHERE day < ?").bind(shiftKey(day, -400)).run();
  return json({ ok: true });
}

export async function recordCoverPlay(request, env, json, HttpError) {
  const body = await request.json().catch(() => null);
  const mode = body && (body.mode === "daily" || body.mode === "freeplay") ? body.mode : null;
  if (!mode) throw new HttpError(400, "Neveljaven zahtevek.");
  const day = todayKeyLjubljana();
  let date = null, page;
  if (mode === "daily") {
    date = String(body.date || "");
    const real = /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date)) && shiftKey(date, 0) === date;
    if (!real || date < N.EPOCH || date > shiftKey(day, 1)) throw new HttpError(400, "Neveljaven datum naslovnice.");
    page = BY_ID.get(N.dailyId(date));
  } else page = BY_ID.get(String(body.page));
  if (!page) throw new HttpError(400, "Neznana naslovnica.");
  const s = N.score(page.year, body.guesses, body.hints);
  if (!s) throw new HttpError(400, "Igra ni veljavno končana.");
  if (mode === "freeplay") await rateLimit(env, request, "naslovnice", HttpError);
  await env.DB.prepare(
    `INSERT OR IGNORE INTO naslovnice_plays (day, mode, challenge_date, page, visitor, guesses, tries, hints, won, points, first_diff, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(day, mode, date, page.id, await visitorHash(env, request, day), JSON.stringify(body.guesses), body.guesses.length, body.hints, s.won ? 1 : 0, s.points, Math.abs(body.guesses[0] - page.year), Date.now())
    .run();
  if (Math.random() < 0.01) await env.DB.prepare("DELETE FROM naslovnice_plays WHERE day < ?").bind(shiftKey(day, -400)).run();
  return json({ ok: true });
}

// ---------------------------------------------------------------- zasebna stran
const n = (v) => v ?? 0;
const dec = (v, unit = "") => (v == null ? "–" : v.toFixed(1).replace(".", ",") + unit);
const pct = (a, b) => (b ? Math.round((100 * a) / b) + " %" : "–");
const fmt = (k) => k.split("-").reverse().map(Number).join(". ");
const card = (v, l) => `<div class="card"><b>${v}</b><span>${l}</span></div>`;
// Zbirni stolpci, enaki za dan, naslovnico in skupaj
const SUMS = `COUNT(*) AS games, SUM(mode = 'daily') AS daily, SUM(mode = 'freeplay') AS free, SUM(won) AS won,
  AVG(CASE WHEN won THEN tries END) AS tries, AVG(hints) AS hints, AVG(points) AS points, AVG(first_diff) AS off`;

export async function coverStatsPage(env) {
  const today = todayKeyLjubljana();
  const from = shiftKey(today, -29);
  const q = (sql, ...a) => env.DB.prepare(sql).bind(...a);
  let r;
  try {
    r = await env.DB.batch([
      q(`SELECT day, COUNT(DISTINCT visitor) AS players, ${SUMS} FROM naslovnice_plays WHERE day >= ? GROUP BY day`, from),
      q("SELECT day, COUNT(*) AS visitors, SUM(views) AS views FROM naslovnice_visits WHERE day >= ? GROUP BY day", from),
      q("SELECT mode, challenge_date, tries, hints, won, points, first_diff, guesses, created_at FROM naslovnice_plays WHERE day = ?", today),
      q(`SELECT ${SUMS} FROM naslovnice_plays`),
      q("SELECT COUNT(*) AS visitors, SUM(views) AS views FROM naslovnice_visits"),
      q("SELECT COUNT(*) AS n FROM naslovnice_visits v WHERE v.day = ? AND EXISTS (SELECT 1 FROM naslovnice_plays p WHERE p.day = v.day AND p.visitor = v.visitor)", today),
      q("SELECT COUNT(*) AS n FROM naslovnice_visits v WHERE v.day = ? AND EXISTS (SELECT 1 FROM visits c WHERE c.day = v.day AND c.visitor = v.visitor)", today),
      q("SELECT COUNT(*) AS n FROM visits WHERE day = ?", today),
      q(`SELECT page, ${SUMS} FROM naslovnice_plays GROUP BY page`),
      q("SELECT date_key, COUNT(*) AS games FROM naslovnice_results WHERE date_key >= ? GROUP BY date_key", from),
      q(`SELECT p.name, COUNT(*) AS games, AVG(r.points) AS points, SUM(r.won) AS won, SUM(r.points = 100) AS perfect
           FROM naslovnice_results r JOIN players p ON p.id = r.player_id
          GROUP BY r.player_id HAVING COUNT(*) >= 5 ORDER BY points DESC LIMIT 20`)
    ]);
  } catch (err) {
    if (!/no such table/i.test(String(err && err.message) + String(err && err.cause))) throw err;
    return shell('<p>Tabele za statistiko Časopisnega še niso ustvarjene. Zaženi <code>npm run db:migrate</code> in osveži stran.</p>');
  }
  const [days, visits, todayRows, [totals], [visitTotals], [converted], [both], [mainVisits], pages, rooms, best] = r.map((x) => x.results);

  const playsBy = new Map(days.map((d) => [d.day, d]));
  const visitsBy = new Map(visits.map((d) => [d.day, d]));
  const roomsBy = new Map(rooms.map((d) => [d.date_key, d.games]));
  const t = playsBy.get(today) || {}, tv = visitsBy.get(today) || {};

  const hourFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Ljubljana", hour: "2-digit", hour12: false });
  const hours = Array(24).fill(0);
  for (const x of todayRows) hours[Number(hourFmt.format(new Date(x.created_at))) % 24]++;
  const maxHour = Math.max(1, ...hours);

  // Današnja naslovnica: v katerem poskusu, koliko namigov, prvi poskus
  const live = today >= N.EPOCH;
  const D = todayRows.filter((x) => x.mode === "daily" && x.challenge_date === today);
  const avg = (f) => (D.length ? D.reduce((s, x) => s + f(x), 0) / D.length : null);
  const cover = BY_ID.get(N.dailyId(today));
  const bars = (list) => {
    const max = Math.max(1, ...list.map((x) => x[1]));
    return `<div class="bars">${list.map(([l, c]) => `<span>${l}</span><div><i style="width:${c ? Math.max(2, (100 * c) / max) : 0}%"></i></div><b>${c}</b><em>${pct(c, D.length)}</em>`).join("")}</div>`;
  };
  const tries = [1, 2, 3, 4, 5].map((k) => [`${k}. poskus`, D.filter((x) => x.won && x.tries === k).length]);
  tries.push(["Zgrešeno", D.filter((x) => !x.won).length]);
  const hints = [0, 1, 2, 3].map((k) => [["Brez namiga", "1 namig", "2 namiga", "3 namigi"][k], D.filter((x) => x.hints === k).length]);

  const list = [];
  for (let k = today; k >= from && k >= N.EPOCH; k = shiftKey(k, -1)) list.push(k);

  // Težavnost: najprej povprečne točke, vsaj 5 iger na naslovnico
  const rated = pages.filter((x) => BY_ID.has(x.page) && x.games >= 5).sort((a, b) => a.points - b.points);
  const coverTable = (rows) =>
    rows.length
      ? `<div class="scroll"><table><thead><tr><th>Časopis</th><th>Izid</th><th class="r">Iger</th><th class="r">Uganjeno</th><th class="r">Povp. poskusov</th><th class="r">Povp. namigov</th><th class="r">Prvi poskus zgreši</th><th class="r">Povp. točk</th></tr></thead><tbody>${rows
          .map((x) => `<tr><td>${esc(BY_ID.get(x.page).paper)}</td><td>${esc(BY_ID.get(x.page).date)}</td><td class="r">${x.games}</td><td class="r">${pct(x.won, x.games)}</td><td class="r">${dec(x.tries)}</td><td class="r">${dec(x.hints)}</td><td class="r">${dec(x.off, " let")}</td><td class="r"><b>${Math.round(x.points)}</b></td></tr>`)
          .join("")}</tbody></table></div>`
      : '<p class="muted">Še premalo podatkov (vsaj 5 iger na naslovnico).</p>';
  const half = Math.min(10, Math.ceil(rated.length / 2));

  return shell(`
  <p class="muted">Danes je ${fmt(today)}. Šteje se enako kot pri Časolovu: »obiskovalci« so različni IP-naslovi na dan, »igralci« tisti, ki so končali vsaj eno naslovnico. IP-naslovi se ne shranjujejo. V prosti igri šteje vsaka naslovnica posebej. Obisk se tu šteje ločeno od Časolova.</p>
  <section class="today">
    <h2>Danes · ${fmt(today)}${live ? ` · naslovnica #${N.dayNumber(today)}` : ""}</h2>
    <div class="cards" style="margin-top:6px;grid-template-columns:repeat(auto-fit,minmax(125px,1fr))">
      ${card(n(tv.visitors), "različnih obiskovalcev")}${card(n(tv.views), "ogledov strani")}
      ${card(n(t.players), `različnih igralcev${tv.visitors ? ` (${pct(converted.n, tv.visitors)} obiskovalcev)` : ""}`)}
      ${card(both.n, `je odprlo tudi Časolov${mainVisits.n ? ` (${pct(both.n, mainVisits.n)} obiskovalcev Časolova)` : ""}`)}
      ${card(n(t.daily), "naslovnic dneva")}${card(n(t.free), "naslovnic v prosti igri")}
      ${card(pct(n(t.won), t.games), "uganjenih")}${card(t.points == null ? "–" : Math.round(t.points), "povprečno točk")}
    </div>
    <h3>Končane naslovnice po urah</h3>
    <div class="hours">${hours.map((c, h) => `<div class="${c ? "" : "zero"}" style="height:${c ? Math.max(6, (c / maxHour) * 100) : 2}%" title="${h}:00 — ${c}"></div>`).join("")}</div>
    <div class="hlabels">${hours.map((_, h) => `<span>${h % 3 === 0 ? h : ""}</span>`).join("")}</div>
    ${live ? `<h3>Današnja naslovnica: ${esc(cover.paper)}, ${esc(cover.date)} · odigrana ${D.length}-krat</h3>
    <div class="two"><div><p class="muted">V katerem poskusu</p>${bars(tries)}</div><div><p class="muted">Porabljeni namigi</p>${bars(hints)}</div></div>
    <p class="muted">Prvi poskus v povprečju zgreši za ${dec(avg((x) => x.first_diff), " let")}. Povprečno ${dec(avg((x) => x.points))} točk.</p>` : `<p class="muted">Prva naslovnica izide ${fmt(N.EPOCH)}.</p>`}
  </section>

  <h2>Skupaj</h2>
  <div class="cards">
    ${card(n(visitTotals.visitors), "obiskovalcev (vsota po dnevih)")}${card(n(visitTotals.views), "ogledov strani")}
    ${card(n(totals.daily), "naslovnic dneva")}${card(n(totals.free), "naslovnic v prosti igri")}
    ${card(pct(n(totals.won), totals.games), "uganjenih")}${card(dec(totals.tries), "povp. poskusov do zadetka")}
    ${card(dec(totals.hints), "povp. namigov na naslovnico")}${card(totals.points == null ? "–" : Math.round(totals.points), "povprečno točk")}
  </div>

  <h2>Zadnjih 30 dni</h2>
  <div class="scroll"><table>
    <thead><tr><th>Dan</th><th>Naslovnica dneva</th><th class="r">Obiskovalci</th><th class="r">Ogledi</th><th class="r">Igralci</th><th class="r">Dnevna</th><th class="r">Prosta</th><th class="r">Uganjeno</th><th class="r">Namigov</th><th class="r">Točk</th><th class="r">V sobah</th></tr></thead>
    <tbody>${list
      .map((k) => {
        const d = playsBy.get(k) || {}, v = visitsBy.get(k) || {}, c = BY_ID.get(N.dailyId(k));
        return `<tr><td style="white-space:nowrap">${fmt(k)}</td><td>${esc(c.paper)}, ${c.year}</td><td class="r"><b>${n(v.visitors)}</b></td><td class="r">${n(v.views)}</td><td class="r"><b>${n(d.players)}</b></td><td class="r">${n(d.daily)}</td><td class="r">${n(d.free)}</td><td class="r">${pct(n(d.won), d.games)}</td><td class="r">${dec(d.hints)}</td><td class="r">${d.points == null ? "–" : Math.round(d.points)}</td><td class="r">${n(roomsBy.get(k))}</td></tr>`;
      })
      .join("")}</tbody>
  </table></div>

  <h2>Najtežje naslovnice</h2>
  ${coverTable(rated.slice(0, half))}
  <h2>Najlažje naslovnice</h2>
  ${coverTable(rated.slice(half).reverse().slice(0, 10))}

  <h2>Najboljša povprečja igralcev (vsaj 5 naslovnic dneva)</h2>
  <p class="muted">Le igralci s profilom, ker so anonimne igre med dnevi nepovezljive.</p>
  ${best.length
    ? `<div class="scroll"><table><thead><tr><th>#</th><th>Igralec</th><th class="r">Naslovnic</th><th class="r">Povp. točk</th><th class="r">Uganjeno</th><th class="r">V prvem poskusu brez namiga</th></tr></thead><tbody>${best.map((b, i) => `<tr><td>${i + 1}</td><td>${esc(b.name)}</td><td class="r">${b.games}</td><td class="r"><b>${Math.round(b.points)}</b></td><td class="r">${pct(b.won, b.games)}</td><td class="r">${b.perfect}</td></tr>`).join("")}</tbody></table></div>`
    : '<p class="muted">Še ni igralca s profilom in vsaj 5 naslovnicami dneva.</p>'}`);
}

function shell(content) {
  return new Response(
    `<!DOCTYPE html>
<html lang="sl"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex, nofollow" /><title>Statistika — Časopisni Časolov</title>
<style>${STATS_CSS}
  h3 { font-size: 14px; margin: 22px 0 8px; color: #f5b942; }
  .two { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 8px 28px; }
  .two p { margin: 0 0 6px; font-size: 13px; }
  .bars { display: grid; grid-template-columns: auto 1fr auto auto; gap: 6px 10px; align-items: center; font-size: 14px; font-variant-numeric: tabular-nums; }
  .bars div { height: 14px; border-radius: 4px; background: rgba(160,174,200,.12); overflow: hidden; }
  .bars i { display: block; height: 100%; background: #f5b942; }
  .bars b, .bars em { text-align: right; } .bars em { font-style: normal; color: #8592a8; min-width: 42px; }
</style></head>
<body><main>
  <h1>Časopisni Časolov · <span>statistika iger</span> <a href="/statistika?odjava" style="float:right;font-size:13px;color:#8592a8;font-weight:500">Odjava</a></h1>
  ${statsTabs("casopisni")}
  ${content}
</main></body></html>`,
    { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } }
  );
}
