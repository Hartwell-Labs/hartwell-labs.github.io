#!/usr/bin/env node
/**
 * Generates per-partner keys for /meets and builds the hashed Worker secret.
 *
 * Input: a JSON file with partner names and meetings (no keys).
 * Output:
 *   ~/.config/hartwell/meets/v2-codes.json    plaintext keys, mode 0600
 *   ~/.config/hartwell/meets/v2-partners.json hashed config, mode 0600
 *
 * Existing keys are reused by partner id, so adding a partner does not log
 * everyone else out. Use --rotate <id> or --rotate-all to replace keys.
 */
import { createHash, randomInt } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CONFIG_DIR = path.join(os.homedir(), ".config", "hartwell", "meets");
const CODES_FILE = path.join(CONFIG_DIR, "v2-codes.json");
const SECRET_FILE = path.join(CONFIG_DIR, "v2-partners.json");
const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const ID_PATTERN = /^[a-z0-9][a-z0-9-]{1,31}$/;
const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{1,40}$/;

function argValue(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : null;
}

if (process.argv.includes("--input") && !argValue("--input")) fail("--input needs a path");
if (process.argv.includes("--rotate") && !argValue("--rotate")) fail("--rotate needs a partner id");

const inputPath = path.resolve(argValue("--input") || path.join(HERE, "meets-v2.partners.json"));
const deploy = process.argv.includes("--deploy");
const rotateAll = process.argv.includes("--rotate-all");
const rotateId = argValue("--rotate")?.toLowerCase() || null;

function fail(message) {
  console.error(`error: ${message}`);
  process.exit(1);
}

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    fail(`cannot read ${file}: ${error.message}`);
  }
}

function newKey() {
  let key = "";
  for (let i = 0; i < 29; i += 1) key += ALPHABET[randomInt(0, ALPHABET.length)];
  return key;
}

function hashKey(key) {
  return createHash("sha256").update(key).digest("hex");
}

function validateMeeting(meeting, partnerId) {
  const label = `${partnerId}/${meeting?.slug || "?"}`;
  if (!meeting || typeof meeting !== "object") fail(`${label}: meeting must be an object`);
  const slug = String(meeting.slug || "").trim().toLowerCase();
  const title = String(meeting.title || "").trim();
  const when = String(meeting.when || "").trim();
  const expiresAt = String(meeting.expiresAt || "").trim();
  const meetUrl = String(meeting.meetUrl || "").trim();
  const calendarUrl = String(meeting.calendarUrl || "").trim();
  if (!SLUG_PATTERN.test(slug)) fail(`${label}: invalid slug`);
  if (!title || title.length > 120) fail(`${label}: title must be 1–120 characters`);
  if (!when || when.length > 120) fail(`${label}: when must be 1–120 characters`);
  if (!Number.isFinite(Date.parse(expiresAt))) fail(`${label}: invalid expiresAt`);
  // A meeting can exist before its link does: the partner still gets the page,
  // it just says the link has not been sent yet.
  if (meetUrl && !meetUrl.startsWith("https://meet.google.com/")) {
    fail(`${label}: meetUrl must be a Google Meet URL or empty`);
  }
  if (calendarUrl && !calendarUrl.startsWith("https://calendar.app.google/")) {
    fail(`${label}: calendarUrl must be a calendar.app.google URL`);
  }
  return { slug, title, when, expiresAt, meetUrl, calendarUrl };
}

const input = readJson(inputPath);
const list = Array.isArray(input) ? input : input?.partners;
if (!Array.isArray(list) || !list.length) fail("input must contain a non-empty partners array");

const existing = existsSync(CODES_FILE) ? readJson(CODES_FILE) : { partners: [] };
const existingById = new Map(
  (Array.isArray(existing?.partners) ? existing.partners : []).map((item) => [
    String(item.id || "").toLowerCase(),
    String(item.key || ""),
  ]),
);

const seen = new Set();
const codes = [];
const hashed = [];
let newKeys = 0;
let rotatedKeys = 0;

for (const raw of list) {
  if (!raw || typeof raw !== "object") fail("partner must be an object");
  const id = String(raw.id || "").trim().toLowerCase();
  const name = String(raw.name || "").trim();
  if (!ID_PATTERN.test(id)) fail(`invalid partner id: ${id || "(empty)"}`);
  if (seen.has(id)) fail(`duplicate partner id: ${id}`);
  if (!name || name.length > 80) fail(`${id}: name must be 1–80 characters`);
  seen.add(id);

  const previous = existingById.get(id);
  const usablePrevious = previous && previous.length === 29 ? previous : null;
  const shouldRotate = rotateAll || rotateId === id;
  const key = shouldRotate || !usablePrevious ? newKey() : usablePrevious;
  if (!usablePrevious) newKeys += 1;
  if (usablePrevious && shouldRotate) rotatedKeys += 1;

  const meetingSlugs = new Set();
  const meetings = (Array.isArray(raw.meetings) ? raw.meetings : []).map((meeting) => {
    const clean = validateMeeting(meeting, id);
    if (meetingSlugs.has(clean.slug)) fail(`${id}: duplicate meeting slug ${clean.slug}`);
    meetingSlugs.add(clean.slug);
    return clean;
  });
  if (meetings.length > 20) fail(`${id}: at most 20 meetings per partner`);

  codes.push({ id, name, key });
  hashed.push({
    id,
    name,
    keyHash: hashKey(key),
    nextAvailable: String(raw.nextAvailable || "To be confirmed").trim().slice(0, 80),
    meetings,
  });
}

if (rotateId && !seen.has(rotateId)) fail(`unknown partner id to rotate: ${rotateId}`);

mkdirSync(CONFIG_DIR, { recursive: true, mode: 0o700 });
writeFileSync(
  CODES_FILE,
  `${JSON.stringify({ generatedAt: new Date().toISOString(), partners: codes }, null, 2)}\n`,
  { mode: 0o600 },
);
writeFileSync(
  SECRET_FILE,
  `${JSON.stringify({ generatedAt: new Date().toISOString(), partners: hashed }, null, 2)}\n`,
  { mode: 0o600 },
);
chmodSync(CODES_FILE, 0o600);
chmodSync(SECRET_FILE, 0o600);

const meetingCount = hashed.reduce((sum, partner) => sum + partner.meetings.length, 0);
console.log(`input:    ${inputPath}`);
console.log(`codes:    ${CODES_FILE} (0600)`);
console.log(`secret:   ${SECRET_FILE} (0600)`);
console.log(`partners: ${hashed.length} | meetings: ${meetingCount}`);
console.log(`new keys: ${newKeys} | rotated: ${rotatedKeys}`);

if (deploy) {
  const result = spawnSync("npx", ["wrangler", "secret", "put", "MEETS_PARTNERS"], {
    cwd: HERE,
    input: `${JSON.stringify({ partners: hashed })}\n`,
    encoding: "utf8",
    stdio: ["pipe", "inherit", "inherit"],
  });
  if (result.error) fail(result.error.message);
  if (result.status !== 0) fail(`wrangler exited with ${result.status}`);
  console.log("MEETS_PARTNERS updated");
}
