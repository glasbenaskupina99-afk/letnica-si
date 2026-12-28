// ============================================================================
// ČASOLOV — strani, ki jih izriše strežnik (berljive tudi za iskalnike)
//   /arhiv        seznam preteklih dnevnih izzivov
//   /arhiv/N      izziv št. N (brez letnic, da ga lahko odigraš znova)
//   /dogodki      kazalo vseh dogodkov po obdobjih
//   /dogodki/X    stran posameznega dogodka (vprašanje, namig, skrita letnica)
//   /sitemap.xml  zemljevid strani z vsemi arhivskimi dnevi in dogodki
// Arhiv pokaže le dneve PRED današnjim (po slovenskem času), zato nikoli ne
// razkrije današnjega ali prihodnjih izzivov.
// ============================================================================

const SITE = "https://casolov.si";
const ERAS = globalThis.SLOVENIAN_ERAS;

const EVENTS = globalThis.SLOVENIAN_EVENTS;

const STATIC_PAGES = ["", "naslovnice", "o-igri", "obdobja", "dogodki", "arhiv", "zasebnost", "stik"];

// Berljiv in stalen URL za vsak dogodek (iz naslova; ob podvojitvi doda številko)
function slugify(text) {
  return String(text)
    .toLowerCase()
    .replace(/[čć]/g, "c").replace(/š/g, "s").replace(/ž/g, "z").replace(/đ/g, "d")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}
const EVENT_SLUGS = new Map();
const EVENT_BY_SLUG = new Map();
for (const e of EVENTS) {
  let slug = slugify(e.title) || e.id;
  if (EVENT_BY_SLUG.has(slug)) slug = `${slug}-${e.id.replace(/\D/g, "")}`;
  EVENT_SLUGS.set(e.id, slug);
  EVENT_BY_SLUG.set(slug, e);
}
export function eventPath(e) {
  return `/dogodki/${EVENT_SLUGS.get(e.id)}`;
}

function esc(text) {
  return String(text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

// Današnji dan po slovenskem času (izziv se zamenja ob polnoči v Sloveniji)
export function todayKeyLjubljana(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Ljubljana", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

function shiftKey(key, days) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function prettyDate(key) {
  const [y, m, d] = key.split("-").map(Number);
  const months = ["januarja", "februarja", "marca", "aprila", "maja", "junija", "julija", "avgusta", "septembra", "oktobra", "novembra", "decembra"];
  return `${d}. ${months[m - 1]} ${y}`;
}

function footer(current) {
  const links = [
    ["/", "Igra"],
    ["/naslovnice", "Naslovnice"],
    ["/o-igri", "O igri"],
    ["/obdobja", "Obdobja"],
    ["/dogodki", "Dogodki"],
    ["/arhiv", "Arhiv"],
    ["/zasebnost", "Zasebnost"],
    ["/stik", "Stik"]
  ];
  return `<footer class="site-footer">
    <span>© 2026 Časolov</span>
    <nav aria-label="Informacije">
      ${links.map(([href, label]) => `<a href="${href}"${href === current ? ' aria-current="page"' : ""}>${label}</a>`).join("\n      ")}
    </nav>
  </footer>`;
}

function layout({ title, description, path, body, current, noindex = false, jsonLd = null }) {
  return `<!DOCTYPE html>
<html lang="sl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="theme-color" content="#070b16" />
  <title>${esc(title)} — Časolov</title>
  <meta name="description" content="${esc(description)}" />
  <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
  <link rel="icon" href="/favicon-32.png" sizes="32x32" type="image/png" />
  <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
  <link rel="manifest" href="/site.webmanifest" />
  <link rel="canonical" href="${SITE}${path}" />
  ${noindex ? '<meta name="robots" content="noindex" />' : ""}
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="Časolov" />
  <meta property="og:locale" content="sl_SI" />
  <meta property="og:url" content="${SITE}${path}" />
  <meta property="og:title" content="${esc(title)} — Časolov" />
  <meta property="og:description" content="${esc(description)}" />
  <meta property="og:image" content="${SITE}/og-image.jpg" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" />
  ${jsonLd ? `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, "\\u003c")}</script>` : ""}
  <script>
    try {
      var s = JSON.parse(localStorage.getItem("letnica_si_state_v2") || "{}");
      if (s.theme === "light") document.documentElement.setAttribute("data-theme", "light");
    } catch (e) {}
  </script>
  <link rel="preload" href="/fonts/inter-latin.woff2" as="font" type="font/woff2" crossorigin />
  <link rel="preload" href="/fonts/fraunces-latin.woff2" as="font" type="font/woff2" crossorigin />
  <link rel="stylesheet" href="/style.css" />
</head>
<body data-era="0">
  <div class="bg-aurora" aria-hidden="true"></div>
  <div class="bg-grain" aria-hidden="true"></div>

  <header class="topbar">
    <div class="topbar-inner">
      <a class="brand" href="/" aria-label="Časolov — na igro" style="color: inherit; text-decoration: none;">
        <div class="brand-logo" aria-hidden="true">
          <svg viewBox="0 0 32 32"><path d="M9 6h14M9 26h14M11 6c0 6 10 6 10 10s-10 4-10 10M21 6c0 6-10 6-10 10s10 4 10 10" /></svg>
        </div>
        <div class="brand-title">
          <p class="brand-name">Časo<span>lov</span></p>
          <span class="brand-subtitle">Polet skozi slovensko zgodovino</span>
        </div>
      </a>
      <nav class="nav-actions">
        <a class="icon-btn" href="/" style="text-decoration: none;">Na igro →</a>
      </nav>
    </div>
  </header>

  <main class="doc-main">
    <article class="doc-card">
${body}
    </article>
  </main>

  ${footer(current)}
</body>
</html>
`;
}

function html(body, status = 200) {
  return new Response(body, {
    status,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300" }
  });
}

// Zadnji arhivirani dan (včeraj po slovenskem času); null, če ga še ni
function lastArchivedDay(Core) {
  const epochKey = Core.formatDateKey(Core.EPOCH_START);
  const yesterday = shiftKey(todayKeyLjubljana(), -1);
  if (yesterday < epochKey) return null;
  return { key: yesterday, number: Core.getDayNumberFromDateKey(yesterday), epochKey };
}

function keyForNumber(Core, n) {
  return shiftKey(Core.formatDateKey(Core.EPOCH_START), n - 1);
}

export function archiveIndex(Core) {
  const last = lastArchivedDay(Core);
  let list;
  if (!last) {
    list = `<p>Arhiv je še prazen. Današnji izziv se vanj preseli jutri ob polnoči — <a href="/">odigraj ga, dokler je še skrivnost</a>.</p>`;
  } else {
    const items = [];
    for (let n = last.number; n >= 1; n--) {
      const key = keyForNumber(Core, n);
      const events = Core.getDailyEventsForDateKey(key);
      items.push(`<li class="archive-item">
          <a href="/arhiv/${n}">
            <span class="archive-num">#${n}</span>
            <span class="archive-text"><strong>${esc(prettyDate(key))} <span class="archive-diff" title="Zahtevnost ${Core.challengeDifficulty(events).level}/5">zahtevnost ${Core.difficultyStars(Core.challengeDifficulty(events).level)}</span></strong><span>${events.map((e) => esc(e.title)).join(" · ")}</span></span>
            <span class="archive-arrow" aria-hidden="true">→</span>
          </a>
        </li>`);
    }
    list = `<ol class="archive-list">${items.join("\n")}</ol>`;
  }

  const body = `      <p class="doc-eyebrow">Arhiv</p>
      <h1>Pretekli dnevni izzivi</h1>
      <p class="doc-lead">Vsak dan opolnoči se dnevni izziv preseli sem — s petimi dogodki iz petih obdobij slovenske zgodovine.</p>
      <p>Letnic arhiv ne razkriva, zato ga lahko brez skrbi pregleduješ tudi pred igranjem. Včerajšnji izziv lahko še odigraš s klikom na <strong>Odigraj ta izziv</strong> ali v igri pod <strong>Koledar izzivov</strong>, starejši so zaklenjeni.</p>
      ${list}`;
  return html(
    layout({
      title: "Arhiv dnevnih izzivov",
      description: "Pretekli dnevni izzivi Časolova: dogodki iz slovenske zgodovine po dnevih.",
      path: "/arhiv",
      body,
      current: "/arhiv"
    })
  );
}

export function archiveDay(Core, n) {
  const last = lastArchivedDay(Core);
  if (!last || !Number.isInteger(n) || n < 1 || n > last.number) {
    const body = `      <p class="doc-eyebrow">Arhiv</p>
      <h1>Tega izziva še ni v arhivu</h1>
      <p class="doc-lead">Izziv se v arhiv preseli šele dan po tem, ko je bil dnevni izziv.</p>
      <a class="doc-cta" href="/arhiv">Na arhiv →</a>`;
    return html(layout({ title: "Izziva ni v arhivu", description: "Ta izziv še ni v arhivu.", path: `/arhiv/${n}`, body, current: "/arhiv", noindex: true }), 404);
  }

  const key = keyForNumber(Core, n);
  const events = Core.getDailyEventsForDateKey(key);
  const playable = Core.isDailyPlayable(key, todayKeyLjubljana());
  const cards = events
    .map((e) => {
      const era = ERAS.find((x) => x.id === e.era);
      return `      <section class="archive-event" style="--ev-era: ${esc(era?.color || "#f5b942")}">
        <div class="archive-event-head">
          <span class="archive-era">${esc(era ? `${era.code}. ${era.name}` : "")}</span>
          <span class="archive-range">${esc(era ? era.rangeText : "")}</span>
        </div>
        <h2>${esc(e.title)}</h2>
        <p>${esc(e.prompt)}</p>
        <p class="archive-meta">${esc(e.category)} · ${esc(e.region)}</p>
      </section>`;
    })
    .join("\n");

  const prev = n > 1 ? `<a href="/arhiv/${n - 1}">← Izziv #${n - 1}</a>` : "<span></span>";
  const next = n < last.number ? `<a href="/arhiv/${n + 1}">Izziv #${n + 1} →</a>` : `<a href="/">Današnji izziv →</a>`;

  const body = `      <p class="doc-eyebrow"><a href="/arhiv" style="text-decoration:none">Arhiv</a> · izziv #${n}</p>
      <h1>Dnevni izziv #${n}</h1>
      <p class="doc-lead">${esc(prettyDate(key))} — pet dogodkov iz petih obdobij slovenske zgodovine. Znaš umestiti vse v pravo leto?</p>
      <p class="archive-diff-line">Zahtevnost: <span class="archive-diff">${Core.difficultyStars(Core.challengeDifficulty(events).level)}</span> ${esc(Core.challengeDifficulty(events).label)}</p>
      ${playable ? `<p><a href="/?izziv=${n}">Odigraj ta izziv v igri →</a></p>` : `<p>🔒 Ta izziv je zaklenjen — zamujen izziv lahko odigraš le še naslednji dan.</p>`}
${cards}
      ${playable ? `<a class="doc-cta" href="/?izziv=${n}">Odigraj izziv #${n} →</a>` : `<a class="doc-cta" href="/">Igraj današnji izziv →</a>`}
      <nav class="archive-pager" aria-label="Arhiv">${prev}${next}</nav>`;
  return html(
    layout({
      title: `Izziv #${n} (${prettyDate(key)})`,
      description: `Dnevni izziv #${n}: ${events.map((e) => e.title).join("; ")}. Znaš ugotoviti letnice?`.slice(0, 300),
      path: `/arhiv/${n}`,
      body,
      current: "/arhiv"
    })
  );
}

export function sitemap(Core) {
  const urls = STATIC_PAGES.map((p) => `${SITE}/${p}`);
  const last = lastArchivedDay(Core);
  if (last) for (let n = 1; n <= last.number; n++) urls.push(`${SITE}/arhiv/${n}`);
  for (const e of EVENTS) urls.push(`${SITE}${eventPath(e)}`);
  const body =
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.map((u) => `  <url><loc>${u}</loc></url>`).join("\n") +
    "\n</urlset>\n";
  return new Response(body, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } });
}

// ----------------------------------------------------------------------------
// Dogodki: kazalo in strani posameznih dogodkov
// Letnica je skrita pod »Pokaži letnico«, da stran ne pokvari igre.
// Dogodki iz današnjega in jutrišnjega izziva letnice sploh ne razkrijejo.
// ----------------------------------------------------------------------------
function hiddenToday(Core) {
  const today = todayKeyLjubljana();
  const ids = new Set();
  for (const key of [today, shiftKey(today, 1)]) for (const e of Core.getDailyEventsForDateKey(key)) ids.add(e.id);
  return ids;
}

export function eventsIndex() {
  const sections = ERAS.map((era) => {
    const list = EVENTS.filter((e) => e.era === era.id)
      .slice()
      .sort((a, b) => a.year - b.year)
      .map((e) => `<li><a href="${eventPath(e)}">${esc(e.title)}</a></li>`)
      .join("\n          ");
    const count = EVENTS.filter((e) => e.era === era.id).length;
    return `      <section class="event-era" id="obdobje-${era.id}" style="--ev-era: ${esc(era.color)}">
        <h2>${esc(`${era.code}. ${era.name}`)} <span class="event-era-range">${esc(era.rangeText)} · ${count} dogodkov</span></h2>
        <ol class="event-index">
          ${list}
        </ol>
      </section>`;
  }).join("\n");
  const body = `      <p class="doc-eyebrow">Dogodki</p>
      <h1>${EVENTS.length} dogodkov slovenske zgodovine</h1>
      <p class="doc-lead">Vsi dogodki, ki se pojavljajo v Časolovu, od rimske Emone do danes, razvrščeni po petih obdobjih in v časovnem zaporedju.</p>
      <p>Na strani vsakega dogodka je opis in namig, letnica pa je skrita, da lahko najprej ugibaš. <a href="/">Preizkusi se v igri →</a></p>
      <nav class="event-era-nav" aria-label="Obdobja">${ERAS.map((e) => `<a href="#obdobje-${e.id}">${esc(e.code)}. ${esc(e.rangeText)}</a>`).join("")}</nav>
${sections}
      <a class="doc-cta" href="/">Igraj današnji izziv →</a>`;
  return html(
    layout({
      title: "Dogodki slovenske zgodovine",
      description: `Kazalo ${EVENTS.length} dogodkov slovenske zgodovine od antike do danes, z opisi, namigi in letnicami.`,
      path: "/dogodki",
      body,
      current: "/dogodki"
    })
  );
}

export function eventPage(Core, slug) {
  const e = EVENT_BY_SLUG.get(slug);
  if (!e) {
    const body = `      <p class="doc-eyebrow"><a href="/dogodki" style="text-decoration:none">Dogodki</a></p>
      <h1>Tega dogodka ni</h1>
      <p class="doc-lead">Morda je naslov napačno zapisan.</p>
      <a class="doc-cta" href="/dogodki">Na vse dogodke →</a>`;
    return html(layout({ title: "Dogodka ni", description: "Tega dogodka ni.", path: `/dogodki/${slug}`, body, current: "/dogodki", noindex: true }), 404);
  }
  const era = ERAS.find((x) => x.id === e.era);
  const path = eventPath(e);
  const hidden = hiddenToday(Core).has(e.id);

  const sameEra = EVENTS.filter((x) => x.era === e.era).slice().sort((a, b) => a.year - b.year);
  const i = sameEra.indexOf(e);
  const prev = sameEra[i - 1];
  const next = sameEra[i + 1];
  const related = [];
  for (let k = 1; related.length < 6 && k < sameEra.length; k++) {
    for (const x of [sameEra[i - k], sameEra[i + k]]) if (x && related.length < 6) related.push(x);
  }

  const answer = hidden
    ? `<div class="event-answer event-answer-locked"><p>🔒 Ta dogodek je v današnjem ali jutrišnjem dnevnem izzivu, zato letnice tu še ne razkrijemo. <a href="/">Odigraj izziv →</a></p></div>`
    : `<details class="event-answer">
          <summary>Pokaži letnico</summary>
          <p class="event-year"><span class="archive-year">${e.year}</span></p>
          <p class="archive-expl">${esc(e.explanation)}</p>
        </details>`;

  const body = `      <p class="doc-eyebrow"><a href="/dogodki" style="text-decoration:none">Dogodki</a> · <a href="/dogodki#obdobje-${era.id}" style="text-decoration:none">${esc(era.name)}</a></p>
      <h1>${esc(e.title)}</h1>
      <p class="doc-lead">Kdaj se je to zgodilo? Poskusi uganiti, preden odpreš odgovor.</p>
      <section class="archive-event" style="--ev-era: ${esc(era.color)}">
        <div class="archive-event-head">
          <span class="archive-era">${esc(`${era.code}. ${era.name}`)}</span>
          <span class="archive-range">${esc(era.rangeText)}</span>
        </div>
        <p>${esc(e.prompt)}</p>
        <p class="archive-meta">${esc(e.category)} · ${esc(e.region)}</p>
        <p class="event-hint"><strong>Namig:</strong> ${esc(e.hint)}</p>
        ${answer}
      </section>
      <a class="doc-cta" href="/">Preizkusi se: ugani 5 letnic v Časolovu →</a>
      <h2>Sorodni dogodki iz tega obdobja</h2>
      <ul class="event-related">
        ${related.sort((a, b) => a.year - b.year).map((x) => `<li><a href="${eventPath(x)}">${esc(x.title)}</a></li>`).join("\n        ")}
      </ul>
      <nav class="archive-pager" aria-label="Dogodki">${prev ? `<a href="${eventPath(prev)}">← Prejšnji dogodek</a>` : "<span></span>"}${next ? `<a href="${eventPath(next)}">Naslednji dogodek →</a>` : `<a href="/dogodki">Vsi dogodki →</a>`}</nav>`;

  const jsonLd = hidden
    ? null
    : {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: [
          {
            "@type": "Question",
            name: `Kdaj: ${e.title}?`,
            acceptedAnswer: { "@type": "Answer", text: `Leta ${e.year}. ${e.explanation}` }
          }
        ]
      };

  return html(
    layout({
      title: `${e.title} – kdaj se je zgodilo?`,
      description: `${e.prompt}`.slice(0, 155),
      path,
      body,
      current: "/dogodki",
      jsonLd
    })
  );
}
