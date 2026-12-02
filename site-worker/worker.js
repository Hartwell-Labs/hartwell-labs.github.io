/**
 * hartwell-site — cienki proxy przed GitHub Pages.
 *
 * Ten plik robi dwie rzeczy: serwuje pliki z raw.githubusercontent.com i —
 * co wazniejsze — dowozi naglowki bezpieczenstwa na kazda odpowiedz.
 * Przed zmiana strona firmy bezpieczenstwa nie miala zadnego CSP, HSTS ani
 * nosniff, co na domenie takiej jak ta jest pierwsza rzecz, na ktora patrzy
 * kazdy analityk i kazdy skaner reputacyjny.
 *
 * CSP jest celowo restrykcyjny: skrypt tylko z wlasnej domeny, zadne ramki,
 * zadna zawosc osadzana. Jedyne wyjatki to Google Fonts i Cloudflare
 * Insights, bo bez nich strona wyglada inaczej niz powinna.
 */
const RAW_BASE = "https://raw.githubusercontent.com/Hartwell-Labs/hartwell-labs.github.io/main";
const APEX = "hartwell-labs.pl";

/* ---------------------------------------------------------------- meets
   Private meeting links. /meets/ is a permanently available gate; each
   meeting page has its own expiry. The access key is not stored here: only
   its SHA-256 hash lives in the Worker secret MEETS_KEY_HASH. Sessions are
   signed with MEETS_SESSION_SECRET and are invalidated when the key hash
   changes (weekly rotation). */
const MEETS = {
  testarmy: {
    slug: "TestArmy",
    title: "TestArmy",
    when: "Wednesday, 2 December 2026 · 09:30–10:00 CET",
    expiresAt: "2026-12-03T23:59:59+01:00",
    meetUrl: "https://meet.google.com/bdg-sbge-pds",
    calendarUrl: "https://calendar.app.google/SW41492QK8tw6PuC7",
  },
};
const MEET_BY_PATH = new Map(Object.values(MEETS).map((m) => [`/meets/${m.slug}`, m]));
const MEET_BY_SLUG = new Map(Object.values(MEETS).map((m) => [m.slug.toLowerCase(), m]));
const MEETS_COOKIE = "hl_meets";
const MEETS_SESSION_TTL = 12 * 60 * 60; // 12 hours

const MEETS_V2_COOKIE = "hl_meets_v2";
const MEETS_V2_PATH = "/meets/v2";
const MEETS_V2_SESSION_TTL = 12 * 60 * 60; // 12 hours
const MEETS_V2_ID = /^[a-z0-9][a-z0-9-]{1,31}$/;
const MEETS_V2_SLUG = /^[a-z0-9][a-z0-9-]{1,40}$/;

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".json": "application/json",
  ".md": "text/markdown; charset=utf-8",
  ".markdown": "text/markdown; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".pdf": "application/pdf",
};

function extOf(p) {
  const last = p.split("/").pop();
  const i = last.lastIndexOf(".");
  return i >= 0 ? last.slice(i).toLowerCase() : "";
}

function typeFor(p) {
  return TYPES[extOf(p)] || "application/octet-stream";
}

/* ------------------------------------------------------------ naglowki
   Budujemy je raz i doklejamy do kazdej odpowiedzi — takze 404 i
   przekierowania. Pominieta odpowiedz to odpowiedz bez ochrony, a 404
   na domenie firmy bezpieczenstwa to najgorszy mozliwy komunikat. */
const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "script-src-attr 'none'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: https:",
  "connect-src 'self' https://static.cloudflareinsights.com",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
].join("; ");

const CSP_REPLACE = (scriptSrc) =>
  CSP.replace("script-src 'self'", "script-src " + scriptSrc).replace(
    "connect-src 'self' https://static.cloudflareinsights.com",
    "connect-src 'self' https://static.cloudflareinsights.com " + CONNECT_EXTRA,
  );

const SECURITY_HEADERS = {
  "content-security-policy": CSP,
  "strict-transport-security": "max-age=63072000; includeSubDomains; preload",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=(), interest-cohort=()",
  "cross-origin-opener-policy": "same-origin",
  "x-frame-options": "DENY",
};

// Strony sprzedazowe maja wlasne skrypty inline, podpisane hashem w meta CSP.
// Naglowek z tego pliku nadpisywal ich liste, wiec przegladarka blokowala
// obsluge przycisku kupna: klikniecie nie robilo nic, a Stripe wygladal na
// zepsuty. Hashe bierzemy z tresci strony, wiec zmiana skryptu nie wymaga
// deployu workera. Licencje i partnerski checkout to jedyne hosty, do ktorych
// strona woli wolac z JS.
const CONNECT_EXTRA = "https://lic.hartwell-labs.pl https://partners.hartwell-labs.pl";

// Meta CSP w stronach zostaje po dawnych skryptach: hash deklarowany w HTML
// nie odpowiada juz zadnemu skryptowi, wiec przegladarka blokuje to, co strona
// ma uruchomic (m.in. obsluge przycisku kupna). Zamiast ufac meta, liczymy
// hashe z realnych tresci skryptow, a nieaktualny meta usuwamy — inaczej obie
// polityki sie przecinaja i wygrywa ta przestarzala.
async function cspForHtml(html) {
  const hashes = [];
  const re = /<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) {
    const attrs = m[1] || "";
    const code = m[2] || "";
    if (!code.trim()) continue;
    // Dane strukturalne (ld+json) nie sa wykonywane, wiec CSP ich nie dotyczy.
    if (/application\/(ld\+json|json)/i.test(attrs)) continue;
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
    const b64 = btoa(String.fromCharCode(...new Uint8Array(digest)));
    hashes.push(`'sha256-${b64}'`);
  }
  const scriptSrc = ["'self'", ...new Set(hashes)].join(" ");
  return CSP_REPLACE(scriptSrc);
}

function stripMetaCsp(html) {
  return html.replace(/<meta[^>]+http-equiv=["']Content-Security-Policy["'][^>]*>/gi, "");
}

function secure(res) {
  const h = new Headers(res.headers);
  // Naglowki bezpieczenstwa dokladamy zawsze; CSP tylko wtedy, gdy odpowiedz
  // go nie ma (HTML dostaje wlasny, policzony z tresci).
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) if (!h.has(k)) h.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

function notFound() {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>404 &middot; Hartwell Labs</title>
<meta name="theme-color" content="#0a0e14">
<link rel="icon" type="image/svg+xml" href="/assets/favicon.svg" />
<link rel="icon" type="image/png" sizes="32x32" href="/assets/favicon-32.png" />
<link rel="icon" type="image/png" sizes="16x16" href="/assets/favicon-16.png" />
<link rel="icon" type="image/png" sizes="192x192" href="/assets/icon-192.png" />
<link rel="apple-touch-icon" sizes="180x180" href="/assets/apple-touch-icon.png" />
<link rel="manifest" href="/assets/site.webmanifest">
<style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;
 background:#0b0d12;color:#d7dce5;font:16px/1.6 ui-sans-serif,system-ui,sans-serif}
main{text-align:center;padding:40px}
h1{font-size:64px;margin:0;color:#7aa2f7}
p{color:#8b93a7}
a{color:#7aa2f7}
</style>
</head>
<body>
<main>
<h1>404</h1>
<p>The page you requested does not exist.</p>
<p><a href="/">Back to hartwell-labs.pl</a></p>
</main>
</body>
</html>`;
  return new Response(html, {
    status: 404,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=120" },
  });
}

/* ---------------------------------------------------------------- meets UI */

const MEET_NO_STORE = {
  "cache-control": "no-store",
  "referrer-policy": "no-referrer",
  "x-robots-tag": "noindex, nofollow",
};

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[ch]);
}

function meetHeaders(extra = {}) {
  return { "content-type": "text/html; charset=utf-8", ...MEET_NO_STORE, ...extra };
}

function meetPage(request, body, status = 200) {
  return new Response(request.method === "HEAD" ? null : body, {
    status,
    headers: meetHeaders(),
  });
}

function meetRedirect(request, location, status = 303, extra = {}) {
  return new Response(request.method === "HEAD" ? null : "", {
    status,
    headers: { ...MEET_NO_STORE, location, ...extra },
  });
}

function meetShell(title, body, headExtra = "") {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#0a0e14">
<title>${escapeHtml(title)} &middot; Hartwell Labs</title>
${headExtra}
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;600&display=swap" rel="stylesheet">
<link rel="icon" type="image/svg+xml" href="/assets/favicon.svg">
<link rel="stylesheet" href="/assets/site.css">
<style>
body{display:flex;flex-direction:column;min-height:100vh}
main{flex:1 0 auto}
.meet-top{border-bottom:1px solid var(--border);background:var(--bg)}
.meet-top-in{display:flex;align-items:center;justify-content:space-between;gap:16px;height:64px}
.meet-tag{font-size:11.5px;font-weight:600;letter-spacing:.09em;text-transform:uppercase;color:var(--txt-3)}
.meet-footer{border-top:1px solid var(--border);background:var(--bg-subtle);padding:22px 0}
.meet-footer-in{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;
 font-size:12.5px;color:var(--txt-3)}
.meet-footer-in a{color:var(--txt-2);text-decoration:none}
.meet-footer-in a:hover{color:var(--txt)}
.meet-form{max-width:620px;padding:26px;border:1px solid var(--border);border-radius:12px;background:var(--bg)}
.meet-form label{display:block;margin-bottom:8px;font-size:13px;font-weight:600;color:var(--txt-2)}
.meet-form input[type=password]{width:100%;height:46px;padding:0 14px;border:1px solid var(--border-strong);
 border-radius:8px;background:var(--bg);color:var(--txt);
 font:16px/1 "JetBrains Mono",ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.04em}
.meet-form input[type=password]:focus{outline:2px solid var(--accent);outline-offset:1px;border-color:var(--accent)}
.meet-form .btn{margin-top:16px;border:0;cursor:pointer;font-family:inherit}
.meet-error{margin:14px 0 0;padding:10px 12px;border-left:3px solid var(--red);border-radius:0 7px 7px 0;
 background:var(--red-soft);color:var(--red);font-size:14px}
.meet-note{margin-top:16px;max-width:620px;color:var(--txt-3);font-size:13.5px}
.meet-note a{color:var(--accent);text-decoration:none;font-weight:600}
.meet-note a:hover{text-decoration:underline}
.meet-next{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;
 max-width:620px;margin-bottom:24px;padding:16px 18px;border:1px solid var(--border);
 border-radius:10px;background:var(--bg-subtle)}
.meet-next span{font-size:11.5px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--txt-3)}
.meet-next strong{font-size:15px;font-weight:600;color:var(--txt)}
</style>
</head>
<body>
<div class="meet-top">
  <div class="container meet-top-in">
    <a class="logo" href="/">
      <svg width="22" height="22" viewBox="0 0 46 46" aria-hidden="true">
        <path d="M23,2 L42,13 L42,33 L23,44 L4,33 L4,13 Z" fill="none" stroke="#4f46e5" stroke-width="3.4" stroke-linejoin="round"/>
        <polyline points="13,26 19,26 22,17 26,29 29,24 33,24" fill="none" stroke="#4f46e5" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
      Hartwell Labs
    </a>
    <span class="meet-tag">Private meeting access</span>
  </div>
</div>
<main>
${body}
</main>
<div class="meet-footer">
  <div class="container meet-footer-in">
    <span>© 2026 Hartwell Labs</span>
    <span>Need help? <a href="mailto:contact@hartwell-labs.pl">contact@hartwell-labs.pl</a></span>
  </div>
</div>
</body>
</html>`;
}

function meetLoginPage(request, next, error = "") {
  const body = `<div class="container hero" style="padding-bottom:32px">
  <div class="eyebrow">Private meetings</div>
  <h1>Meetings, <span class="dim">by invitation.</span></h1>
  <p class="lede">Enter the 29-character access key from your invitation to open the private meeting area.</p>
</div>
<section style="padding-top:0;padding-bottom:88px">
  <div class="container">
    <form class="meet-form" method="post" action="/meets/auth">
      <input type="hidden" name="next" value="${escapeHtml(next)}">
      <label for="key">Access key</label>
      <input id="key" name="key" type="password" inputmode="text" autocomplete="off"
             autocapitalize="off" spellcheck="false" minlength="29" maxlength="29"
             placeholder="29 characters" required autofocus>
      <button class="btn btn-primary" type="submit">Unlock meeting area</button>
      ${error ? `<p class="meet-error" role="alert">${escapeHtml(error)}</p>` : ""}
    </form>
    <p class="meet-note">Keys rotate weekly. If your key stopped working, request the current one from your contact at Hartwell Labs.</p>
  </div>
</section>`;
  return meetPage(request, meetShell("Private meetings", body), error ? 403 : 200);
}

function meetIndexPage(request) {
  const now = Date.now();
  const cards = Object.values(MEETS)
    .map((m) => {
      const live = now <= Date.parse(m.expiresAt);
      const inner = `<div class="row">
  <h4>${escapeHtml(m.title)}</h4>
  <span class="badge ${live ? "ok" : "crit"}">${live ? "Available" : "Expired"}</span>
</div>
<p>${escapeHtml(m.when)}</p>
${live ? `<div class="prod-links"><span class="src">Open ${escapeHtml(m.title)} →</span></div>` : `<p class="meet-note" style="margin-top:10px">This meeting link expired on 3 December 2026 at 23:59 CET.</p>`}`;
      return live
        ? `<a class="prod" href="/meets/${escapeHtml(m.slug)}">${inner}</a>`
        : `<div class="prod">${inner}</div>`;
    })
    .join("\n");

  const body = `<div class="container hero" style="padding-bottom:32px">
  <div class="eyebrow">Private meetings</div>
  <h1>Meetings</h1>
  <p class="lede">Private links for scheduled calls. Every meeting still requires the current access key.</p>
</div>
<section style="padding-top:0;padding-bottom:88px">
  <div class="container">
    <div class="prod-grid" style="max-width:760px">
${cards}
    </div>
    <p class="meet-note">The <code>/meets/</code> area does not expire. Individual meeting links do.</p>
  </div>
</section>`;
  return meetPage(request, meetShell("Meetings", body));
}

function meetAccessPage(request, meeting) {
  const body = `<div class="container hero" style="padding-bottom:88px">
  <div class="eyebrow">Access granted</div>
  <h1>Opening <span class="dim">${escapeHtml(meeting.title)}.</span></h1>
  <p class="lede">Your key is valid. Google Meet will open in a moment.</p>
  <div class="hero-actions">
    <a class="btn btn-primary" href="${escapeHtml(meeting.meetUrl)}" rel="noopener noreferrer">Open Google Meet now</a>
    <a class="btn btn-secondary" href="/meets/">All meetings</a>
  </div>
  <p class="meet-note">If the meeting does not open automatically, use the button above. Calendar: <a href="${escapeHtml(meeting.calendarUrl)}" rel="noopener noreferrer">add to calendar</a>.</p>
</div>`;
  return meetPage(
    request,
    meetShell(
      `Opening ${meeting.title}`,
      body,
      `<meta http-equiv="refresh" content="2;url=${escapeHtml(meeting.meetUrl)}">`,
    ),
    200,
  );
}

function meetExpiredPage(request, meeting) {
  const body = `<div class="container hero" style="padding-bottom:88px">
  <div class="eyebrow">Link expired</div>
  <h1>This meeting link has expired.</h1>
  <p class="lede">${escapeHtml(meeting.title)} was available until 3 December 2026, 23:59 CET. The meeting area itself is still online.</p>
  <div class="hero-actions">
    <a class="btn btn-primary" href="/meets/">Back to meetings</a>
  </div>
  <p class="meet-note">If you need access again, request a fresh link from your contact at Hartwell Labs.</p>
</div>`;
  return meetPage(request, meetShell("Link expired", body), 410);
}

function meetNotFoundPage(request) {
  const body = `<div class="container hero" style="padding-bottom:88px">
  <div class="eyebrow">404</div>
  <h1>Meeting not found.</h1>
  <p class="lede">That meeting does not exist or its address has changed.</p>
  <div class="hero-actions">
    <a class="btn btn-primary" href="/meets/">Back to meetings</a>
  </div>
</div>`;
  return meetPage(request, meetShell("Meeting not found", body), 404);
}

function b64urlEncode(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlDecode(value) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (value.length % 4)) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
}

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function constantTimeEqual(left, right) {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
}

async function hmacKey(secret, usages) {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    usages,
  );
}

async function issueMeetSession(keyHash, secret) {
  const payload = b64urlEncode(
    new TextEncoder().encode(
      JSON.stringify({
        v: keyHash.slice(0, 12),
        exp: Math.floor(Date.now() / 1000) + MEETS_SESSION_TTL,
      }),
    ),
  );
  const signature = b64urlEncode(
    new Uint8Array(
      await crypto.subtle.sign("HMAC", await hmacKey(secret, ["sign"]), new TextEncoder().encode(payload)),
    ),
  );
  return `${MEETS_COOKIE}=${payload}.${signature}; Path=/meets; HttpOnly; Secure; SameSite=Lax; Max-Age=${MEETS_SESSION_TTL}`;
}

function meetCookie(request, cookieName = MEETS_COOKIE) {
  const raw = request.headers.get("cookie") || "";
  for (const part of raw.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === cookieName) return rest.join("=");
  }
  return null;
}

async function hasMeetSession(request, keyHash, secret) {
  const cookie = meetCookie(request);
  if (!cookie) return false;
  const dot = cookie.lastIndexOf(".");
  if (dot <= 0) return false;
  const payload = cookie.slice(0, dot);
  const signature = cookie.slice(dot + 1);
  try {
    const valid = await crypto.subtle.verify(
      "HMAC",
      await hmacKey(secret, ["verify"]),
      b64urlDecode(signature),
      new TextEncoder().encode(payload),
    );
    if (!valid) return false;
    const data = JSON.parse(new TextDecoder().decode(b64urlDecode(payload)));
    return data.v === keyHash.slice(0, 12) && Number(data.exp) > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

async function handleMeetAuth(request, env) {
  if (request.method !== "POST") return meetRedirect(request, "/meets/", 303);
  let form;
  try {
    form = new URLSearchParams(await request.text());
  } catch {
    return meetLoginPage(request, "/meets/", "Invalid request.");
  }
  const nextRaw = form.get("next") || "/meets/";
  const next = nextRaw === "/meets/" || MEET_BY_PATH.has(nextRaw) ? nextRaw : "/meets/";
  const key = (form.get("key") || "").trim();
  if (key.length !== 29) return meetLoginPage(request, next, "Invalid access key.");
  const hash = await sha256Hex(key);
  if (!constantTimeEqual(hash, env.MEETS_KEY_HASH)) return meetLoginPage(request, next, "Invalid access key.");
  const cookie = await issueMeetSession(env.MEETS_KEY_HASH, env.MEETS_SESSION_SECRET);
  return meetRedirect(request, next, 303, { "set-cookie": cookie });
}

async function handleMeets(request, env, url) {
  const path = url.pathname;
  if (path !== "/meets" && !path.startsWith("/meets/")) return null;

  if (path === MEETS_V2_PATH || path.startsWith(`${MEETS_V2_PATH}/`)) {
    return handleMeetsV2(request, env, url);
  }

  if (!env.MEETS_KEY_HASH || !env.MEETS_SESSION_SECRET) {
    return meetPage(request, meetShell("Meetings unavailable", `<p class="eyebrow">Configuration</p><h1>Meetings are not configured.</h1><p class="lede">The access gate has no key set. Ask Hartwell Labs to finish the setup.</p>`), 503);
  }

  if (path === "/meets") return meetRedirect(request, "/meets/", 301);

  if (path === "/meets/") {
    if (request.method !== "GET" && request.method !== "HEAD") return meetRedirect(request, "/meets/", 303);
    if (!(await hasMeetSession(request, env.MEETS_KEY_HASH, env.MEETS_SESSION_SECRET))) {
      return meetLoginPage(request, "/meets/");
    }
    return meetIndexPage(request);
  }

  if (path === "/meets/auth") return handleMeetAuth(request, env);

  if (path.endsWith("/")) return meetRedirect(request, path.slice(0, -1), 301);

  const meeting = MEET_BY_SLUG.get(path.slice("/meets/".length).toLowerCase());
  if (!meeting) return meetNotFoundPage(request);

  if (Date.now() > Date.parse(meeting.expiresAt)) return meetExpiredPage(request, meeting);

  if (!(await hasMeetSession(request, env.MEETS_KEY_HASH, env.MEETS_SESSION_SECRET))) {
    return meetLoginPage(request, `/meets/${meeting.slug}`);
  }

  return meetAccessPage(request, meeting);
}

/* -------------------------------------------------------------- meets v2
   Partner portal. Each partner has one 29-character key and sees only the
   meetings assigned to that partner. The plaintext keys never reach the
   Worker: MEETS_V2_PARTNERS contains SHA-256 hashes, and the session cookie
   is signed separately from the v1 cookie. */
function meetV2Config(env) {
  if (!env.MEETS_V2_PARTNERS) return null;
  let parsed;
  try {
    parsed = JSON.parse(env.MEETS_V2_PARTNERS);
  } catch {
    return null;
  }
  const list = Array.isArray(parsed) ? parsed : parsed?.partners;
  if (!Array.isArray(list)) return null;

  const ids = new Set();
  const partners = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const id = String(item.id || "").trim().toLowerCase();
    const name = String(item.name || "").trim();
    const keyHash = String(item.keyHash || "").trim().toLowerCase();
    if (!MEETS_V2_ID.test(id) || ids.has(id) || !name || name.length > 80) continue;
    if (!/^[a-f0-9]{64}$/.test(keyHash)) continue;

    const slugs = new Set();
    const meetings = [];
    for (const meeting of Array.isArray(item.meetings) ? item.meetings : []) {
      if (!meeting || typeof meeting !== "object") continue;
      const slug = String(meeting.slug || "").trim().toLowerCase();
      const title = String(meeting.title || "").trim();
      const when = String(meeting.when || "").trim();
      const expiresAt = String(meeting.expiresAt || "").trim();
      const meetUrl = String(meeting.meetUrl || "").trim();
      const calendarUrl = String(meeting.calendarUrl || "").trim();
      if (!MEETS_V2_SLUG.test(slug) || slugs.has(slug) || !title || !when) continue;
      if (!Number.isFinite(Date.parse(expiresAt))) continue;
      if (!meetUrl.startsWith("https://meet.google.com/")) continue;
      if (calendarUrl && !calendarUrl.startsWith("https://calendar.app.google/")) continue;
      slugs.add(slug);
      meetings.push({ slug, title, when, expiresAt, meetUrl, calendarUrl });
    }

    ids.add(id);
    partners.push({
      id,
      name,
      keyHash,
      nextAvailable: String(item.nextAvailable || "To be confirmed").trim().slice(0, 80),
      meetings,
    });
  }
  return partners.length ? partners : null;
}

async function issueMeetV2Session(partner, secret) {
  const payload = b64urlEncode(
    new TextEncoder().encode(
      JSON.stringify({
        p: partner.id,
        v: partner.keyHash.slice(0, 12),
        exp: Math.floor(Date.now() / 1000) + MEETS_V2_SESSION_TTL,
      }),
    ),
  );
  const signature = b64urlEncode(
    new Uint8Array(
      await crypto.subtle.sign(
        "HMAC",
        await hmacKey(secret, ["sign"]),
        new TextEncoder().encode(`meets-v2.${payload}`),
      ),
    ),
  );
  return `${MEETS_V2_COOKIE}=${payload}.${signature}; Path=${MEETS_V2_PATH}; HttpOnly; Secure; SameSite=Lax; Max-Age=${MEETS_V2_SESSION_TTL}`;
}

async function meetV2Partner(request, secret, partners) {
  const cookie = meetCookie(request, MEETS_V2_COOKIE);
  if (!cookie) return null;
  const dot = cookie.lastIndexOf(".");
  if (dot <= 0) return null;
  const payload = cookie.slice(0, dot);
  const signature = cookie.slice(dot + 1);
  try {
    const valid = await crypto.subtle.verify(
      "HMAC",
      await hmacKey(secret, ["verify"]),
      b64urlDecode(signature),
      new TextEncoder().encode(`meets-v2.${payload}`),
    );
    if (!valid) return null;
    const data = JSON.parse(new TextDecoder().decode(b64urlDecode(payload)));
    if (Number(data.exp) <= Math.floor(Date.now() / 1000)) return null;
    const partner = partners.find((item) => item.id === data.p);
    if (!partner || data.v !== partner.keyHash.slice(0, 12)) return null;
    return partner;
  } catch {
    return null;
  }
}

function meetV2Next(value) {
  const raw = String(value || "");
  const prefix = `${MEETS_V2_PATH}/`;
  if (raw === prefix) return raw;
  if (!raw.startsWith(prefix)) return prefix;
  const slug = raw.slice(prefix.length);
  return MEETS_V2_SLUG.test(slug) ? `${prefix}${slug.toLowerCase()}` : prefix;
}

function meetV2LoginPage(request, next, error = "") {
  const body = `<div class="container hero" style="padding-bottom:32px">
  <div class="eyebrow">Partner area</div>
  <h1>Partner meetings.</h1>
  <p class="lede">Enter the access key from your Hartwell Labs invitation. Each partner has a separate key and sees only their own meetings.</p>
</div>
<section style="padding-top:0;padding-bottom:88px">
  <div class="container">
    <form class="meet-form" method="post" action="${MEETS_V2_PATH}/auth">
      <input type="hidden" name="next" value="${escapeHtml(next)}">
      <label for="key">Partner access key</label>
      <input id="key" name="key" type="password" inputmode="text" autocomplete="off"
             autocapitalize="off" spellcheck="false" minlength="29" maxlength="29"
             placeholder="29 characters" required autofocus>
      <button class="btn btn-primary" type="submit">Unlock partner area</button>
      ${error ? `<p class="meet-error" role="alert">${escapeHtml(error)}</p>` : ""}
    </form>
    <p class="meet-note">One key belongs to one partner. A key cannot open another partner's meeting list.</p>
  </div>
</section>`;
  return meetPage(request, meetShell("Partner meetings", body), error ? 403 : 200);
}

function meetV2IndexPage(request, partner) {
  const now = Date.now();
  const cards = partner.meetings
    .map((meeting) => {
      const live = now <= Date.parse(meeting.expiresAt);
      const inner = `<div class="row">
  <h4>${escapeHtml(meeting.title)}</h4>
  <span class="badge ${live ? "ok" : "crit"}">${live ? "Available" : "Expired"}</span>
</div>
<p>${escapeHtml(meeting.when)}</p>
${live ? `<div class="prod-links"><span class="src">Open meeting →</span></div>` : `<p class="meet-note" style="margin-top:10px">This meeting link expired.</p>`}`;
      return live
        ? `<a class="prod" href="${MEETS_V2_PATH}/${escapeHtml(meeting.slug)}">${inner}</a>`
        : `<div class="prod">${inner}</div>`;
    })
    .join("\n");

  const body = `<div class="container hero" style="padding-bottom:32px">
  <div class="eyebrow">Partner area</div>
  <h1>${escapeHtml(partner.name)}</h1>
  <p class="lede">Your meetings with Hartwell Labs. Only meetings assigned to this partner are visible.</p>
</div>
<section style="padding-top:0;padding-bottom:88px">
  <div class="container">
    <div class="meet-next">
      <span>Next available slot</span>
      <strong>${escapeHtml(partner.nextAvailable || "To be confirmed")}</strong>
    </div>
    ${cards ? `<div class="prod-grid" style="max-width:760px">
${cards}
    </div>` : `<p class="meet-note">No meetings are assigned to this partner yet.</p>`}
    <p class="meet-note">Only meetings assigned to ${escapeHtml(partner.name)} are shown here.</p>
  </div>
</section>`;
  return meetPage(request, meetShell(partner.name, body));
}

function meetV2AccessPage(request, partner, meeting) {
  const body = `<div class="container hero" style="padding-bottom:88px">
  <div class="eyebrow">Access granted</div>
  <h1>Opening <span class="dim">${escapeHtml(meeting.title)}.</span></h1>
  <p class="lede">Your key is valid for ${escapeHtml(partner.name)}. Google Meet will open in a moment.</p>
  <div class="hero-actions">
    <a class="btn btn-primary" href="${escapeHtml(meeting.meetUrl)}" rel="noopener noreferrer">Open Google Meet now</a>
    <a class="btn btn-secondary" href="${MEETS_V2_PATH}/">All meetings</a>
  </div>
  <p class="meet-note">If the meeting does not open automatically, use the button above.${meeting.calendarUrl ? ` Calendar: <a href="${escapeHtml(meeting.calendarUrl)}" rel="noopener noreferrer">add to calendar</a>.` : ""}</p>
</div>`;
  return meetPage(
    request,
    meetShell(
      `Opening ${meeting.title}`,
      body,
      `<meta http-equiv="refresh" content="2;url=${escapeHtml(meeting.meetUrl)}">`,
    ),
    200,
  );
}

function meetV2ExpiredPage(request, meeting) {
  const body = `<div class="container hero" style="padding-bottom:88px">
  <div class="eyebrow">Link expired</div>
  <h1>This meeting link has expired.</h1>
  <p class="lede">${escapeHtml(meeting.title)} is no longer available. The partner area itself is still online.</p>
  <div class="hero-actions">
    <a class="btn btn-primary" href="${MEETS_V2_PATH}/">Back to meetings</a>
  </div>
  <p class="meet-note">If you need access again, request a fresh link from your contact at Hartwell Labs.</p>
</div>`;
  return meetPage(request, meetShell("Link expired", body), 410);
}

function meetV2NotFoundPage(request) {
  const body = `<div class="container hero" style="padding-bottom:88px">
  <div class="eyebrow">404</div>
  <h1>Meeting not found.</h1>
  <p class="lede">That meeting does not exist or is not assigned to your partner account.</p>
  <div class="hero-actions">
    <a class="btn btn-primary" href="${MEETS_V2_PATH}/">Back to meetings</a>
  </div>
</div>`;
  return meetPage(request, meetShell("Meeting not found", body), 404);
}

function meetV2UnavailablePage(request) {
  const body = `<div class="container hero" style="padding-bottom:88px">
  <div class="eyebrow">Configuration</div>
  <h1>Partner meetings are not configured.</h1>
  <p class="lede">The partner area has no keys set. Ask Hartwell Labs to finish the setup.</p>
</div>`;
  return meetPage(request, meetShell("Partner meetings unavailable", body), 503);
}

async function handleMeetV2Auth(request, env, partners) {
  if (request.method !== "POST") return meetRedirect(request, `${MEETS_V2_PATH}/`, 303);
  let form;
  try {
    form = new URLSearchParams(await request.text());
  } catch {
    return meetV2LoginPage(request, `${MEETS_V2_PATH}/`, "Invalid request.");
  }
  const next = meetV2Next(form.get("next"));
  const key = (form.get("key") || "").trim();
  if (key.length !== 29) return meetV2LoginPage(request, next, "Invalid access key.");

  const hash = await sha256Hex(key);
  let partner = null;
  for (const candidate of partners) {
    if (constantTimeEqual(hash, candidate.keyHash)) partner = candidate;
  }
  if (!partner) return meetV2LoginPage(request, next, "Invalid access key.");

  const cookie = await issueMeetV2Session(partner, env.MEETS_SESSION_SECRET);
  return meetRedirect(request, next, 303, { "set-cookie": cookie });
}

async function handleMeetsV2(request, env, url) {
  const path = url.pathname;
  if (!env.MEETS_SESSION_SECRET) return meetV2UnavailablePage(request);
  const partners = meetV2Config(env);
  if (!partners) return meetV2UnavailablePage(request);

  if (path === MEETS_V2_PATH) return meetRedirect(request, `${MEETS_V2_PATH}/`, 301);
  if (path === `${MEETS_V2_PATH}/auth`) return handleMeetV2Auth(request, env, partners);

  if (path === `${MEETS_V2_PATH}/`) {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return meetRedirect(request, `${MEETS_V2_PATH}/`, 303);
    }
    const partner = await meetV2Partner(request, env.MEETS_SESSION_SECRET, partners);
    if (!partner) return meetV2LoginPage(request, `${MEETS_V2_PATH}/`);
    return meetV2IndexPage(request, partner);
  }

  if (path.endsWith("/")) return meetRedirect(request, path.slice(0, -1), 301);
  if (request.method !== "GET" && request.method !== "HEAD") {
    return meetRedirect(request, `${MEETS_V2_PATH}/`, 303);
  }

  const slug = path.slice(MEETS_V2_PATH.length + 1).toLowerCase();
  if (!MEETS_V2_SLUG.test(slug)) return meetV2NotFoundPage(request);

  const partner = await meetV2Partner(request, env.MEETS_SESSION_SECRET, partners);
  if (!partner) return meetV2LoginPage(request, `${MEETS_V2_PATH}/${slug}`);

  const meeting = partner.meetings.find((item) => item.slug === slug);
  if (!meeting) return meetV2NotFoundPage(request);
  if (Date.now() > Date.parse(meeting.expiresAt)) return meetV2ExpiredPage(request, meeting);
  return meetV2AccessPage(request, partner, meeting);
}

// Outbound fetches to raw.githubusercontent are cached by the edge under
// raw's own max-age, and a zone purge does not reach them — so a commit could
// sit unpublished for however long that TTL was. BUILD_ID is evaluated once
// per deploy, which puts a fresh value in the subrequest URL and makes every
// deploy take effect on the first request instead of after the cache lapses.
const BUILD_ID = Date.now().toString(36);

/**
 * Product documentation lives in the product's own repository, not in the site
 * repository. Eleven of them publish GitHub Pages, each already configured with
 * the custom domain of its product page — so Pages was serving
 * hartwell-labs.pl/<slug>/<path> and this worker answered 404 in front of it,
 * because it only ever looked in the site repository.
 *
 * TEST_REPORT.md, EULA.txt, AUDIT-VERIFY-FP-DIAGNOSIS.md: written, published,
 * unreachable. This maps a path prefix onto the repository that actually holds
 * it, so the address the repos were already configured for resolves.
 *
 * The site repository still wins wherever both have a file: a product's page on
 * this site is a landing page, and it should keep being served from one place.
 */
const PRODUCT_PAGES = {
  "talus-process-monitor": ["talus-process-monitor", "master", "docs"],
  "externum": ["externum", "main", ""],
  "Aurora": ["Aurora", "main", ""],
  "CyberForge": ["CyberForge", "main", ""],
  "fortis": ["fortis", "master", ""],
  "linux-aegis": ["linux-aegis", "main", ""],
  "products": ["products", "main", ""],
  "labbridge": ["labbridge", "main", ""],
  "quantum-shield": ["quantum-shield", "main", "docs"],
  "hack-the-lab": ["hack-the-lab", "main", ""],
};

async function repoGet(repo, branch, dir, path) {
  const base = `https://raw.githubusercontent.com/Hartwell-Labs/${repo}/${branch}/${dir}`;
  const sep = path.includes("?") ? "&" : "?";
  return fetch(encodeURI(base + path) + sep + "__b=" + BUILD_ID, { headers: { accept: "*/*" } });
}

async function rawGet(path) {
  const sep = path.includes("?") ? "&" : "?";
  // HTML takes a per-minute cache buster. BUILD_ID alone only changes when the
  // worker is deployed, so a content commit stayed invisible until the next
  // deploy: the edge had cached the subrequest to raw under the old value.
  // A minute bucket costs one extra fetch per minute per page and makes every
  // content change visible within a minute, with no deploy and no purge.
  const bust = extOf(path) === ".html" ? BUILD_ID + "-" + Math.floor(Date.now() / 60000).toString(36) : BUILD_ID;
  const url = encodeURI(RAW_BASE + path) + sep + "__b=" + bust;
  const res = await fetch(url, { headers: { accept: "*/*" } });
  if (!res.ok) return null;
  return res;
}

async function serveFile(request, path, ctx) {
  const body = await rawGet(path);
  if (body) return respond(request, path, body, ctx);

  // Not in the site repository. If the first path segment names a product that
  // publishes its own Pages, try there before giving up — that is where
  // TEST_REPORT.md, EULA.txt and the audit notes actually live.
  const seg = path.split("/").filter(Boolean)[0];
  const entry = seg && PRODUCT_PAGES[seg];
  if (entry) {
    const [repo, branch, dir] = entry;
    const rest = path.slice(seg.length + 1) || "index.html";
    const prefix = dir ? dir + "/" : "";
    const res = await repoGet(repo, branch, prefix, rest);
    if (res.ok) return respond(request, path, res, ctx);
    if (rest !== "index.html") {
      const asIndex = await repoGet(repo, branch, prefix, rest + "/index.html");
      if (asIndex.ok) return respond(request, path, asIndex, ctx);
    }
  }
  return null;
}

async function respond(request, path, body, ctx) {
  const headers = new Headers();
  headers.set("content-type", typeFor(path));
  // HTML musi byc walidowany, inaczej zmiana na GitHub Pages bywa widoczna
  // dopiero po godzinie i przy okazji wyglada jak wpadka.
  const isHtml = extOf(path) === ".html" || extOf(path) === ".htm";
  // llms-full.txt jest przepisywany przy kazdym buildzie i AI crawler ma zawsze
  // czytac biezaca wersje. Strefa trzymala go w cache z dlugim TTL i po commicie
  // oddawala pazdziernikowe wydanie, wiec ten plik nie moze byc cache'owany
  // nigdzie po drodze.
  const noStore = path === "/llms-full.txt";
  headers.set("cache-control", noStore ? "no-store" : isHtml ? "public, max-age=120, must-revalidate" : "public, max-age=600");
  if (isHtml) {
    const raw = request.method === "HEAD" ? "" : await body.text();
    headers.set("content-security-policy", await cspForHtml(raw));
    const html = request.method === "HEAD" ? "" : stripMetaCsp(raw);
    return new Response(request.method === "HEAD" ? null : html, { status: 200, headers });
  }
  const res = new Response(request.method === "HEAD" ? null : body.body, { status: 200, headers });
  // HTML never enters the Workers cache: the cache key only changes on a worker
  // deploy, so a content commit stayed invisible until the next deploy even
  // though the edge TTL was short. The edge cache with a 120s TTL is enough for
  // HTML, and it lapses on its own.
  if (request.method === "GET" && !isHtml && !noStore) ctx.waitUntil(caches.default.put(cacheKey(request), secure(res.clone())));
  return res;
}

// Cache entries were keyed on the inbound request, which made every edit wait
// out max-age before it appeared — and zone purge_cache does not touch the
// Workers Cache API, so there was no way to force it. Tying the key to
// BUILD_ID means a deploy orphans every previous entry automatically instead
// of serving it, and the version never has to be bumped by hand.
function cacheKey(request) {
  const url = new URL(request.url);
  url.searchParams.set("__cv", BUILD_ID);
  return new Request(url.toString(), { method: "GET" });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.hostname === `www.${APEX}`) {
      url.hostname = APEX;
      return secure(Response.redirect(url.toString(), 301));
    }

    const meets = await handleMeets(request, env, url);
    if (meets) return secure(meets);

    if (request.method !== "GET" && request.method !== "HEAD") {
      return secure(new Response("Method Not Allowed", { status: 405, headers: { allow: "GET, HEAD" } }));
    }

    const path = url.pathname;
    const last = path.split("/").pop();
    const hasExt = last.includes(".");

    const cached = await caches.default.match(cacheKey(request));
    if (cached) return secure(cached);

    if (path.endsWith("/")) {
      const res = await serveFile(request, path + "index.html", ctx);
      return secure(res || notFound());
    }

    if (hasExt) {
      const res = await serveFile(request, path, ctx);
      return secure(res || notFound());
    }

    const asHtml = await serveFile(request, path + ".html", ctx);
    if (asHtml) return secure(asHtml);

    const dirIndex = await rawGet(path + "/index.html");
    if (dirIndex) {
      url.pathname = path + "/";
      return secure(Response.redirect(url.toString(), 301));
    }

    return secure(notFound());
  },
};
