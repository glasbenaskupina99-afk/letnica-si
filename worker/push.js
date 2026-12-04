// ============================================================================
// ČASOLOV — opomniki (spletna push obvestila)
// ----------------------------------------------------------------------------
// - ključ VAPID ustvari strežnik sam ob prvi uporabi in ga hrani v D1
// - naročnine: push_subs (le naslov push storitve in ključa brskalnika)
// - pošiljanje: cron vsakih 5 minut, ob izbrani uri, le tistim, ki tisti dan
//   še niso odigrali dnevnega izziva
// - vsebina sporočila je šifrirana po RFC 8291 (aes128gcm)
// ============================================================================
import { todayKeyLjubljana } from "./pages.js";

const enc = new TextEncoder();
const SUBJECT = "mailto:kontakt@casolov.si";
const PER_RUN = 30; // omejitev podzahtevkov na izvajanje (brezplačni paket)
const ALLOWED_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^android\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /^push\.services\.mozilla\.com$/,
  /^([a-z0-9-]+\.)*push\.apple\.com$/,
  /^([a-z0-9-]+\.)*notify\.windows\.com$/
];

// ---------------------------------------------------------------- pomožne
function b64u(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64u(str) {
  const s = String(str).replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(s + "=".repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function concat(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

function shiftKey(key, days) {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function ljubljanaHour(now = new Date()) {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Ljubljana", hour: "2-digit", hour12: false }).format(now)) % 24;
}

// ---------------------------------------------------------------- ključ VAPID
let cachedKeys = null;

async function vapidKeys(env) {
  if (cachedKeys) return cachedKeys;
  let row = await env.DB.prepare("SELECT value FROM app_config WHERE key = 'vapid'").first();
  if (!row) {
    const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    const jwk = await crypto.subtle.exportKey("jwk", kp.privateKey);
    const pub = b64u(await crypto.subtle.exportKey("raw", kp.publicKey));
    await env.DB.prepare("INSERT OR IGNORE INTO app_config (key, value) VALUES ('vapid', ?)").bind(JSON.stringify({ jwk, pub })).run();
    row = await env.DB.prepare("SELECT value FROM app_config WHERE key = 'vapid'").first();
  }
  const v = JSON.parse(row.value);
  const priv = await crypto.subtle.importKey("jwk", v.jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  cachedKeys = { pub: v.pub, priv };
  return cachedKeys;
}

async function vapidHeader(env, endpoint) {
  const keys = await vapidKeys(env);
  const part = (o) => b64u(enc.encode(JSON.stringify(o)));
  const unsigned = `${part({ typ: "JWT", alg: "ES256" })}.${part({
    aud: new URL(endpoint).origin,
    exp: Math.floor(Date.now() / 1000) + 12 * 3600,
    sub: SUBJECT
  })}`;
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, keys.priv, enc.encode(unsigned));
  return `vapid t=${unsigned}.${b64u(sig)}, k=${keys.pub}`;
}

// ---------------------------------------------------------------- šifriranje (RFC 8291)
async function hkdf(salt, ikm, info, bits) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, bits));
}

export async function encryptPayload(p256dh, authSecret, plaintext, salt = crypto.getRandomValues(new Uint8Array(16))) {
  const uaPublic = fromB64u(p256dh);
  const auth = fromB64u(authSecret);
  const uaKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const as = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey("raw", as.publicKey));
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, as.privateKey, 256));

  const ikm = await hkdf(auth, ecdh, concat(enc.encode("WebPush: info\0"), uaPublic, asPublic), 256);
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 128);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 96);

  const padded = concat(enc.encode(plaintext), new Uint8Array([2]));
  const aes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aes, padded));

  const rs = new Uint8Array(4);
  new DataView(rs.buffer).setUint32(0, 4096);
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, cipher);
}

async function sendPush(env, sub, payload) {
  const body = await encryptPayload(sub.p256dh, sub.auth, JSON.stringify(payload));
  return fetch(sub.endpoint, {
    method: "POST",
    headers: {
      Authorization: await vapidHeader(env, sub.endpoint),
      TTL: String(10 * 3600),
      Urgency: "normal",
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream"
    },
    body
  });
}

// ---------------------------------------------------------------- API
function cleanSubscription(raw, HttpError) {
  const endpoint = String((raw && raw.endpoint) || "");
  const keys = (raw && raw.keys) || {};
  let url;
  try {
    url = new URL(endpoint);
  } catch {
    throw new HttpError(400, "Neveljavna naročnina.");
  }
  if (url.protocol !== "https:" || endpoint.length > 1000 || !ALLOWED_HOSTS.some((re) => re.test(url.hostname))) {
    throw new HttpError(400, "Ta brskalnik ni podprt.");
  }
  const p256dh = String(keys.p256dh || "");
  const auth = String(keys.auth || "");
  if (!/^[A-Za-z0-9_-]{80,100}$/.test(p256dh) || !/^[A-Za-z0-9_-]{16,32}$/.test(auth)) {
    throw new HttpError(400, "Neveljavna naročnina.");
  }
  return { endpoint, p256dh, auth };
}

function cleanHour(h) {
  const n = Number(h);
  return Number.isInteger(n) && n >= 6 && n <= 22 ? n : 8;
}

function cleanStreak(s) {
  const n = Number(s);
  return Number.isInteger(n) && n >= 0 && n < 100000 ? n : 0;
}

export async function pushRoute(request, env, path, method, json, readJson, HttpError, rateLimit) {
  if (path === "/api/push/key" && method === "GET") {
    return json({ key: (await vapidKeys(env)).pub });
  }

  if (path === "/api/push/subscribe" && method === "POST") {
    await rateLimit(env, request, "push", HttpError);
    const body = await readJson(request);
    const sub = cleanSubscription(body.subscription, HttpError);
    const today = todayKeyLjubljana();
    const lastPlayed = body.playedToday ? today : body.playedYesterday ? shiftKey(today, -1) : null;
    await env.DB.prepare(
      `INSERT INTO push_subs (endpoint, p256dh, auth, hour, streak, last_played, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, hour = excluded.hour,
         streak = excluded.streak, last_played = COALESCE(excluded.last_played, push_subs.last_played), fails = 0`
    )
      .bind(sub.endpoint, sub.p256dh, sub.auth, cleanHour(body.hour), cleanStreak(body.streak), lastPlayed, Date.now())
      .run();
    return json({ ok: true, hour: cleanHour(body.hour) });
  }

  if (path === "/api/push/unsubscribe" && method === "POST") {
    const body = await readJson(request);
    await env.DB.prepare("DELETE FROM push_subs WHERE endpoint = ?").bind(String(body.endpoint || "")).run();
    return json({ ok: true });
  }

  if (path === "/api/push/played" && method === "POST") {
    const body = await readJson(request);
    const today = todayKeyLjubljana();
    if (body.date !== today) return json({ ok: true });
    await env.DB.prepare("UPDATE push_subs SET last_played = ?, streak = ? WHERE endpoint = ?")
      .bind(today, cleanStreak(body.streak), String(body.endpoint || ""))
      .run();
    return json({ ok: true });
  }

  throw new HttpError(404, "Ta pot ne obstaja.");
}

// ---------------------------------------------------------------- cron
export async function sendReminders(env, Core) {
  const today = todayKeyLjubljana();
  const yesterday = shiftKey(today, -1);
  const hour = ljubljanaHour();
  const due = (
    await env.DB.prepare(
      `SELECT endpoint, p256dh, auth, streak, last_played FROM push_subs
        WHERE hour <= ? AND (last_sent IS NULL OR last_sent < ?) AND (last_played IS NULL OR last_played < ?)
        LIMIT ?`
    )
      .bind(hour, today, today, PER_RUN)
      .all()
  ).results;
  if (!due.length) return { sent: 0 };

  const dayNum = Core.getDayNumberFromDateKey(today);
  const sent = [];
  const gone = [];
  const failed = [];
  for (const sub of due) {
    const keepStreak = sub.last_played === yesterday && sub.streak > 0;
    const payload = {
      title: keepStreak ? `🔥 Tvoj niz: ${sub.streak} — ne izgubi ga!` : "Nov izziv te čaka",
      body: keepStreak ? `Izziv #${dayNum} je pripravljen. Odigraj ga in podaljšaj niz.` : `Izziv #${dayNum} je pripravljen. Kam boš danes priletel s časoplovom?`,
      url: "/?utm_source=opomnik",
      tag: "casolov-daily"
    };
    try {
      const res = await sendPush(env, sub, payload);
      if (res.status === 404 || res.status === 410) gone.push(sub.endpoint);
      else if (res.ok) sent.push(sub.endpoint);
      else {
        console.warn("push", res.status, new URL(sub.endpoint).hostname, await res.text());
        failed.push(sub.endpoint);
      }
    } catch (err) {
      console.warn("push napaka", err && err.message);
      failed.push(sub.endpoint);
    }
  }

  const stmts = [];
  for (const e of sent) stmts.push(env.DB.prepare("UPDATE push_subs SET last_sent = ?, fails = 0 WHERE endpoint = ?").bind(today, e));
  for (const e of gone) stmts.push(env.DB.prepare("DELETE FROM push_subs WHERE endpoint = ?").bind(e));
  // ob napaki ta dan ne poskušamo več; po 5 zaporednih napakah naročnino odstranimo
  for (const e of failed) stmts.push(env.DB.prepare("UPDATE push_subs SET last_sent = ?, fails = fails + 1 WHERE endpoint = ?").bind(today, e));
  stmts.push(env.DB.prepare("DELETE FROM push_subs WHERE fails >= 5"));
  await env.DB.batch(stmts);
  return { sent: sent.length, gone: gone.length, failed: failed.length };
}
