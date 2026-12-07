// ============================================================================
// ČASOLOV — PODPORNIKI (enkratno plačilo prek Stripe Managed Payments ali Lemon Squeezy)
// Ponudnik je prodajalec (merchant of record): izda račun in obračuna DDV.
// Ob plačilu pošlje podpisano obvestilo (webhook):
//   Stripe:        /api/support/stripe   (client_reference_id = id igralca)
//   Lemon Squeezy: /api/support/webhook  (custom_data.player_id = id igralca)
// Igralcu odklenemo vse pretekle izzive in neomejeno prosto igro. Povezava za
// nakup in skrivnosti za podpis so v app_config (nastaviš jih na /statistika).
// ============================================================================

const enc = new TextEncoder();

function hex(buf) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function getConfig(env, key) {
  const row = await env.DB.prepare("SELECT value FROM app_config WHERE key = ?").bind(key).first();
  return row ? row.value : null;
}

async function setConfig(env, key, value) {
  await env.DB.prepare("INSERT INTO app_config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .bind(key, value)
    .run();
}

// Skrivnost za podpis obvestil: ustvari jo strežnik, lastnik jo prepiše v Lemon Squeezy
export async function webhookSecret(env) {
  let s = await getConfig(env, "ls_webhook_secret");
  if (!s) {
    const bytes = crypto.getRandomValues(new Uint8Array(24));
    s = hex(bytes);
    await env.DB.prepare("INSERT OR IGNORE INTO app_config (key, value) VALUES ('ls_webhook_secret', ?)").bind(s).run();
    s = await getConfig(env, "ls_webhook_secret");
  }
  return s;
}

export async function checkoutUrl(env) {
  return getConfig(env, "ls_checkout_url");
}

export async function setCheckoutUrl(env, raw) {
  const v = String(raw || "").trim();
  if (!v) {
    await env.DB.prepare("DELETE FROM app_config WHERE key = 'ls_checkout_url'").run();
    return null;
  }
  let u;
  try {
    u = new URL(v);
  } catch {
    throw new Error("Povezava ni veljavna.");
  }
  if (u.protocol !== "https:" || !(/(^|\.)lemonsqueezy\.com$/.test(u.hostname) || u.hostname === "buy.stripe.com")) {
    throw new Error("Povezava mora biti https://buy.stripe.com/… ali https://…lemonsqueezy.com/…");
  }
  await setConfig(env, "ls_checkout_url", u.toString());
  return u.toString();
}

export async function stripeSecret(env) {
  return getConfig(env, "stripe_webhook_secret");
}

export async function setStripeSecret(env, raw) {
  const v = String(raw || "").trim();
  if (!v) return;
  if (!/^whsec_[A-Za-z0-9]{16,}$/.test(v)) throw new Error("Skrivnost mora biti oblike whsec_…");
  await setConfig(env, "stripe_webhook_secret", v);
}

export async function isSupporter(env, playerId) {
  if (!playerId) return false;
  const row = await env.DB.prepare("SELECT 1 FROM supporters WHERE player_id = ?").bind(playerId).first();
  return !!row;
}

export async function supporterStats(env) {
  const row = await env.DB.prepare("SELECT COUNT(*) AS n, SUM(CASE WHEN test_mode = 0 THEN 1 ELSE 0 END) AS live FROM supporters").first();
  return { total: row?.n || 0, live: row?.live || 0 };
}

function timingSafeEqualHex(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function handleWebhook(request, env, json, HttpError) {
  const raw = await request.text();
  if (raw.length > 200000) throw new HttpError(413, "Prevelik zahtevek.");
  const secret = await webhookSecret(env);
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const expected = hex(await crypto.subtle.sign("HMAC", key, enc.encode(raw)));
  const got = (request.headers.get("x-signature") || "").toLowerCase();
  if (!timingSafeEqualHex(expected, got)) throw new HttpError(401, "Neveljaven podpis.");

  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    throw new HttpError(400, "Neveljaven JSON.");
  }
  const event = body?.meta?.event_name;
  const custom = body?.meta?.custom_data || {};
  const attrs = body?.data?.attributes || {};
  const orderId = String(body?.data?.id || "");
  const testMode = body?.meta?.test_mode || attrs.test_mode ? 1 : 0;

  if (event === "order_created") {
    const playerId = String(custom.player_id || "");
    if (attrs.status !== "paid" || !/^[0-9a-f-]{36}$/i.test(playerId)) return json({ ok: true, ignored: true });
    const player = await env.DB.prepare("SELECT id FROM players WHERE id = ?").bind(playerId).first();
    if (!player) return json({ ok: true, ignored: "no-player" });
    await env.DB.prepare(
      "INSERT INTO supporters (player_id, order_id, test_mode, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(player_id) DO UPDATE SET order_id = excluded.order_id"
    )
      .bind(playerId, orderId, testMode, Date.now())
      .run();
    return json({ ok: true });
  }
  if (event === "order_refunded" && orderId) {
    await env.DB.prepare("DELETE FROM supporters WHERE order_id = ?").bind(orderId).run();
    return json({ ok: true });
  }
  return json({ ok: true, ignored: true });
}

async function addSupporter(env, playerId, orderId, testMode) {
  if (!/^[0-9a-f-]{36}$/i.test(playerId || "")) return "bad-player";
  const player = await env.DB.prepare("SELECT id FROM players WHERE id = ?").bind(playerId).first();
  if (!player) return "no-player";
  await env.DB.prepare(
    "INSERT INTO supporters (player_id, order_id, test_mode, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(player_id) DO UPDATE SET order_id = excluded.order_id"
  )
    .bind(playerId, orderId, testMode ? 1 : 0, Date.now())
    .run();
  return "ok";
}

// Stripe: glava Stripe-Signature = "t=<čas>,v1=<hmac>"; podpisano je "<čas>.<telo>"
async function handleStripe(request, env, json, HttpError) {
  const raw = await request.text();
  if (raw.length > 500000) throw new HttpError(413, "Prevelik zahtevek.");
  const secret = await stripeSecret(env);
  if (!secret) throw new HttpError(503, "Stripe ni nastavljen.");
  const parts = {};
  for (const kv of (request.headers.get("stripe-signature") || "").split(",")) {
    const i = kv.indexOf("=");
    if (i > 0) (parts[kv.slice(0, i)] ||= []).push(kv.slice(i + 1));
  }
  const t = Number(parts.t?.[0]);
  if (!t || Math.abs(Date.now() / 1000 - t) > 600) throw new HttpError(401, "Neveljaven podpis.");
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const expected = hex(await crypto.subtle.sign("HMAC", key, enc.encode(`${t}.${raw}`)));
  if (!(parts.v1 || []).some((sig) => timingSafeEqualHex(expected, sig.toLowerCase()))) throw new HttpError(401, "Neveljaven podpis.");

  let evt;
  try {
    evt = JSON.parse(raw);
  } catch {
    throw new HttpError(400, "Neveljaven JSON.");
  }
  const obj = evt?.data?.object || {};
  const test = evt.livemode === false;
  if (evt.type === "checkout.session.completed" || evt.type === "checkout.session.async_payment_succeeded") {
    if (obj.payment_status !== "paid") return json({ ok: true, ignored: "unpaid" });
    const orderId = String(obj.payment_intent || obj.id || "");
    return json({ ok: true, result: await addSupporter(env, String(obj.client_reference_id || ""), orderId, test) });
  }
  if (evt.type === "charge.refunded" && obj.refunded && obj.payment_intent) {
    await env.DB.prepare("DELETE FROM supporters WHERE order_id = ?").bind(String(obj.payment_intent)).run();
    return json({ ok: true });
  }
  return json({ ok: true, ignored: true });
}

export async function supportRoute(request, env, path, method, json, HttpError, isOwner) {
  if (path === "/api/support/stripe" && method === "POST") return handleStripe(request, env, json, HttpError);
  if (path === "/api/support/config" && method === "GET") {
    let url = await checkoutUrl(env);
    // Testna povezava (Stripe test_…): gumb vidi le lastnik, prijavljen v /statistika
    const test = !!url && /\/test_/.test(new URL(url).pathname);
    if (test && !(isOwner && (await isOwner(request, env)))) url = null;
    return json({ checkoutUrl: url, test, price: "5 €" });
  }
  if (path === "/api/support/webhook" && method === "POST") return handleWebhook(request, env, json, HttpError);
  throw new HttpError(404, "Ni najdeno.");
}
