import { createHash } from "node:crypto";

const { default: worker } = await import("./worker.js");

const APEX = "https://hartwell-labs.pl";
const SECRET = "test-v2-session-secret";

function keyFor(i) {
  return `p${String(i).padStart(2, "0")}-${"k".repeat(25)}`;
}

function hashOf(key) {
  return createHash("sha256").update(key).digest("hex");
}

const partners = Array.from({ length: 15 }, (_, i) => {
  const n = i + 1;
  const id = i === 0 ? "testarmy" : `partner-${String(n).padStart(2, "0")}`;
  const name = i === 0 ? "TestArmy" : `Partner ${String(n).padStart(2, "0")}`;
  return {
    id,
    name,
    keyHash: hashOf(keyFor(n)),
    nextAvailable: i === 0 ? "second week of December 2026" : "January 2027",
    meetings: Array.from({ length: 5 }, (_, j) => ({
      slug: `${id}-${j + 1}`,
      title: `${name} meeting ${j + 1}`,
      when: "Wednesday, 2 December 2026 · 09:30–10:00 CET",
      expiresAt:
        i === 0 && j === 4 ? "2026-12-01T12:00:00+01:00" : "2026-12-03T23:59:59+01:00",
      meetUrl: `https://meet.google.com/test-${id}-${j + 1}`,
      calendarUrl: "https://calendar.app.google/SW41492QK8tw6PuC7",
    })),
  };
});

const env = {
  MEETS_SESSION_SECRET: SECRET,
  MEETS_PARTNERS: JSON.stringify({ partners }),
};

let pass = 0;
let fail = 0;

function check(name, condition, extra = "") {
  if (condition) {
    pass += 1;
  } else {
    fail += 1;
    console.log(`FAIL ${name}${extra ? ` — ${extra}` : ""}`);
  }
}

async function run(path, { method = "GET", cookie = "", body = "" } = {}) {
  const headers = {};
  if (cookie) headers.cookie = cookie;
  if (body) headers["content-type"] = "application/x-www-form-urlencoded";
  return worker.fetch(
    new Request(APEX + path, {
      method,
      headers,
      body: body || undefined,
      redirect: "manual",
    }),
    env,
    { waitUntil() {} },
  );
}

function cookieFrom(response) {
  const raw = response.headers.get("set-cookie") || "";
  return raw.split(";")[0];
}

async function login(key, next = "/meets/") {
  return run("/meets/auth", {
    method: "POST",
    body: new URLSearchParams({ key, next }).toString(),
  });
}

// Canonical redirect and generic login.
const noSlash = await run("/meets");
check("v2 redirects to slash", noSlash.status === 301 && noSlash.headers.get("location") === "/meets/");

const gate = await run("/meets/");
const gateBody = await gate.text();
check("v2 gate returns 200", gate.status === 200, `got ${gate.status}`);
check("v2 gate asks for partner key", gateBody.includes("Partner meetings") && gateBody.includes("Partner access key"));
check("v2 gate explains one key per partner", gateBody.includes("One key belongs to one partner"));
check("v2 gate uses site theme", gateBody.includes("/assets/site.css") && gateBody.includes('class="meet-top"'));
check("v2 gate hides partner names", !gateBody.includes("TestArmy") && !gateBody.includes("Partner 02"));

// Wrong key and open-redirect guard.
const wrong = await login("x".repeat(29));
check("v2 wrong key returns 403", wrong.status === 403, `got ${wrong.status}`);
check("v2 wrong key is generic", (await wrong.text()).includes("Invalid access key"));

const external = await login(keyFor(1), "https://evil.example");
check("v2 external next is ignored", external.headers.get("location") === "/meets/");

// Partner 1 session.
const auth = await login(keyFor(1));
check("v2 correct key returns 303", auth.status === 303, `got ${auth.status}`);
check("v2 correct key redirects to dashboard", auth.headers.get("location") === "/meets/");
const setCookie = auth.headers.get("set-cookie") || "";
check("v2 session cookie issued", setCookie.startsWith("hl_meets="), setCookie.slice(0, 40));
check("v2 cookie is scoped to /meets", setCookie.includes("Path=/meets"));
check("v2 cookie is HttpOnly and Secure", setCookie.includes("HttpOnly") && setCookie.includes("Secure"));
const session = cookieFrom(auth);

const index = await run("/meets/", { cookie: session });
const indexBody = await index.text();
check("v2 dashboard returns 200", index.status === 200, `got ${index.status}`);
check("v2 dashboard names the partner", indexBody.includes("TestArmy"));
check("v2 dashboard shows next available slot", indexBody.includes("Next available slot") && indexBody.includes("second week of December 2026"));
check("v2 dashboard lists five own meetings", (indexBody.match(/class="prod"/g) || []).length === 5);
check("v2 dashboard does not list another partner", !indexBody.includes("Partner 02") && !indexBody.includes("Partner 03"));
check("v2 dashboard has no v1 navigation", !indexBody.includes('class="main"') && !indexBody.includes("header-cta"));

// Own meeting, and another partner's meeting with the wrong session.
const own = await run("/meets/testarmy-1", { cookie: session });
const ownBody = await own.text();
check("v2 own meeting returns 200", own.status === 200, `got ${own.status}`);
check("v2 own meeting says access granted", ownBody.includes("Access granted"));
check("v2 own meeting has correct Meet URL", ownBody.includes("https://meet.google.com/test-testarmy-1"));
check("v2 own meeting has meta refresh", ownBody.includes('http-equiv="refresh"'));

const foreign = await run("/meets/partner-02-1", { cookie: session });
const foreignBody = await foreign.text();
check("v2 foreign meeting returns 404", foreign.status === 404, `got ${foreign.status}`);
check("v2 foreign meeting is not opened", !foreignBody.includes("Access granted"));
check("v2 foreign meeting does not leak its partner", !foreignBody.includes("Partner 02"));
check("v2 foreign meeting does not leak its Meet URL", !foreignBody.includes("test-partner-02-1"));

// Direct URL without session preserves next but does not reveal expiry.
const direct = await run("/meets/testarmy-1");
const directBody = await direct.text();
check("v2 direct URL asks for key", direct.status === 200 && directBody.includes("Partner meetings"));
check("v2 direct URL preserves next", directBody.includes('value="/meets/testarmy-1"'));

const expiredDirect = await run("/meets/testarmy-5");
check("v2 expired direct URL does not reveal status", expiredDirect.status === 200, `got ${expiredDirect.status}`);

// Tampered and v1 cookies are rejected.
const tampered = await run("/meets/", { cookie: session.slice(0, -1) + "x" });
check("v2 tampered session is rejected", (await tampered.text()).includes("Partner access key"));
const v1Cookie = await run("/meets/", { cookie: "hl_meets=abc.def" });
check("v2 rejects v1 cookie", (await v1Cookie.text()).includes("Partner access key"));

// Partner 2 sees only its own meetings.
const auth2 = await login(keyFor(2));
const session2 = cookieFrom(auth2);
const index2 = await run("/meets/", { cookie: session2 });
const index2Body = await index2.text();
check("v2 partner 2 dashboard names partner 2", index2Body.includes("Partner 02"));
check("v2 partner 2 dashboard hides TestArmy", !index2Body.includes("TestArmy"));
const cross = await run("/meets/testarmy-1", { cookie: session2 });
check("v2 partner 2 cannot open TestArmy meeting", cross.status === 404, `got ${cross.status}`);

// Expiry only after authentication; dashboard stays online.
const realNow = Date.now;
try {
  Date.now = () => Date.parse("2026-12-01T11:50:00+01:00");
  const lateAuth = await login(keyFor(1));
  const lateSession = cookieFrom(lateAuth);

  Date.now = () => Date.parse("2026-12-01T12:01:00+01:00");
  const expired = await run("/meets/testarmy-5", { cookie: lateSession });
  check("v2 expired meeting returns 410", expired.status === 410, `got ${expired.status}`);
  check("v2 expired meeting says expired", (await expired.text()).includes("has expired"));
  const stillThere = await run("/meets/", { cookie: lateSession });
  check("v2 dashboard still works after expiry", stillThere.status === 200);
} finally {
  Date.now = realNow;
}

// Rotating a partner key invalidates that partner's old session.
const oldPartners = env.MEETS_PARTNERS;
env.MEETS_PARTNERS = JSON.stringify({
  partners: partners.map((partner, i) =>
    i === 0 ? { ...partner, keyHash: hashOf("rotated-key") } : partner,
  ),
});
try {
  const rotated = await run("/meets/", { cookie: session });
  check("v2 session dies after key rotation", (await rotated.text()).includes("Partner access key"));
} finally {
  env.MEETS_PARTNERS = oldPartners;
}

// Removing a partner invalidates its session too.
env.MEETS_PARTNERS = JSON.stringify({ partners: partners.slice(1) });
try {
  const removed = await run("/meets/", { cookie: session });
  check("v2 session dies after partner removal", (await removed.text()).includes("Partner access key"));
} finally {
  env.MEETS_PARTNERS = oldPartners;
}

// Fifteen partners, five meetings each: partner 15 stays isolated.
const auth15 = await login(keyFor(15));
const session15 = cookieFrom(auth15);
const index15 = await run("/meets/", { cookie: session15 });
const index15Body = await index15.text();
check("v2 15th partner works", index15.status === 200 && index15Body.includes("Partner 15"));
check("v2 15th partner has five meetings", (index15Body.match(/class="prod"/g) || []).length === 5);
check("v2 15th partner cannot see TestArmy", !index15Body.includes("TestArmy"));

// Missing configuration fails closed.
const saved = env.MEETS_PARTNERS;
delete env.MEETS_PARTNERS;
try {
  const unconfigured = await run("/meets/");
  check("v2 without config returns 503", unconfigured.status === 503, `got ${unconfigured.status}`);
} finally {
  env.MEETS_PARTNERS = saved;
}

// Auth endpoint only accepts POST.
const authGet = await run("/meets/auth");
check("v2 auth GET redirects", authGet.status === 303 && authGet.headers.get("location") === "/meets/");


// The old partner address now redirects, and a meeting may exist without a link.
const legacy = await run("/meets/v2/");
check(
  "old partner path redirects to /meets",
  legacy.status === 301 && (legacy.headers.get("location") || "").startsWith("/meets/"),
  `got ${legacy.status}`,
);

const savedPartners = env.MEETS_PARTNERS;
env.MEETS_PARTNERS = JSON.stringify({
  partners: [
    {
      id: "pendingco",
      name: "Pending Co",
      keyHash: hashOf(keyFor(9)),
      nextAvailable: "Friday, 4 December 2026 · 10:00 CET",
      meetings: [
        {
          slug: "no-link-yet",
          title: "Kickoff without a link",
          when: "Friday, 4 December 2026 · 10:00–10:30 CET",
          expiresAt: "2027-01-01T23:59:59+01:00",
          meetUrl: "",
        },
      ],
    },
  ],
});
try {
  const pendingAuth = await login(keyFor(9), "/meets/");
  const pendingSession = cookieFrom(pendingAuth);
  const pending = await run("/meets/no-link-yet", { cookie: pendingSession });
  const pendingBody = await pending.text();
  check("meeting without a link returns 200", pending.status === 200, `got ${pending.status}`);
  check("meeting without a link says it is not sent yet", pendingBody.includes("has not been sent yet"));
  check("meeting without a link does not redirect", !pendingBody.includes('http-equiv="refresh"'));
  check("meeting without a link has no Meet URL", !pendingBody.includes("meet.google.com"));
  const pendingIndex = await run("/meets/", { cookie: pendingSession });
  check("dashboard marks it as link pending", (await pendingIndex.text()).includes("Link pending"));
} finally {
  env.MEETS_PARTNERS = savedPartners;
}

console.log(`PASS=${pass} FAIL=${fail}`);
process.exit(fail ? 1 : 0);
