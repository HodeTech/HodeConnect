import { readFileSync } from "node:fs";
import { randomInt, randomUUID } from "node:crypto";
import { setTimeout as pause } from "node:timers/promises";
import assert from "node:assert/strict";

const fixtures = new Map([
  ["sign-in", "sign-in.json"],
  ["renewal", "renewal.json"],
  ["incident", "incident.json"],
]);
const scenario = process.argv[2] ?? "sign-in";
const fixture = fixtures.get(scenario);
if (scenario === "--help") {
  console.log(
    "node scripts/example.mjs [sign-in|renewal|incident] [registered-address]",
  );
  process.exit(0);
}
assert(
  fixture && process.argv.length <= 4,
  "Choose sign-in, renewal or incident and an optional registered address",
);

function events(cursor) {
  assert(
    typeof cursor === "string" && /^[\w-]{16,512}$/.test(cursor),
    "Invalid demo cursor",
  );
  const query = new URLSearchParams({ after: cursor, limit: "100" });
  return new URL("events?" + query, base);
}
function message(id, cancel = false) {
  assert(
    typeof id === "string" && /^msg_[\w-]{16,64}$/.test(id),
    "Invalid demo message ID",
  );
  return new URL(
    "messages/" + encodeURIComponent(id) + (cancel ? "/cancel" : ""),
    base,
  );
}

function demoToken() {
  try {
    const token = readFileSync(process.env.HC_TOKEN_FILE, "utf8").trim();
    if (/^[A-Za-z0-9_-]{43}$/.test(token)) return token;
  } catch {
    // Keep paths and credentials out of diagnostic output.
  }
  throw new Error(
    "Run the current demo export for HC_TOKEN_FILE and HC_EXPECTED_SCOPE",
  );
}
const base = new URL("http://127.0.0.1:3100/v1/");
const token = demoToken();
const expected =
  process.env.HC_EXPECTED_SCOPE ?? "hodetech/sample/backend/development";
async function call(path, options = {}, attempt = 0) {
  const endpoint = new URL(path, base);
  assert(
    endpoint.origin === base.origin &&
      endpoint.pathname.startsWith(base.pathname),
    "Unexpected demo endpoint",
  );
  const response = await fetch(endpoint, {
    ...options,
    redirect: "error",
    signal: AbortSignal.timeout(5000),
    headers: {
      Authorization: "Bearer " + token,
      "X-HodeConnect-Expected-Scope": expected,
      ...options.headers,
    },
  });
  const data = await response.json().catch(() => null);
  // Labels are fixed. Never print provider bodies, paths, IDs or headers.
  const op = endpoint.pathname.endsWith("/cancel")
    ? "cancel"
    : endpoint.pathname.endsWith("/events")
      ? "events"
      : endpoint.pathname.endsWith("/templates")
        ? "templates"
        : endpoint.pathname.endsWith("/capabilities")
          ? "capabilities"
          : options.method === "POST"
            ? "submit"
            : "status";
  const code = [
    "bad_request",
    "unauthenticated",
    "forbidden",
    "missing",
    "cursor_expired",
    "conflict",
    "too_late",
    "invalid_message",
    "throttled",
    "unavailable",
  ].find((x) => x === data?.code);
  console.log("Demo", op, Number(response.status), code ?? "");
  if (!data || typeof data !== "object")
    throw new Error(
      "Missing JSON response. Reconcile the operation before retrying",
    );
  if (response.status === 409)
    throw new Error(
      data.code === "too_late"
        ? "Cancellation lost the race. Read status"
        : "Check the original intent and payload",
    );
  if ((response.status === 429 || response.status === 503) && attempt < 2) {
    const hint = response.headers.get("retry-after");
    if (
      (hint === null && response.status === 503) ||
      /^[1-5]$/.test(hint ?? "")
    ) {
      // Keep the exact path (including after), headers and serialized payload.
      // Stop the short demo instead of retrying early on a longer delay.
      await pause((Number(hint) || 1) * 1000 + randomInt(250));
      return call(path, options, attempt + 1);
    }
    throw new Error("Check Retry-After before resuming the operation");
  }
  assert.ok(
    response.ok,
    "Demo request failed. Check the application error code",
  );
  return data;
}
const app = await call("capabilities");
assert.equal(app.environment, "development");
assert.equal(
  [app.organization, app.project, app.application, app.environment].join("/"),
  expected,
  "Unexpected demo profile. Check HC_EXPECTED_SCOPE",
);
for (const right of [
  "messages.write",
  "messages.read",
  "events.read",
  ...(scenario === "renewal" ? ["messages.cancel"] : []),
])
  assert(app.scopes.includes(right), "Missing demo permission " + right);
const body = JSON.parse(
  readFileSync(
    new URL("../contracts/examples/" + fixture, import.meta.url),
    "utf8",
  ),
);
assert(
  app.templates.some(
    (t) =>
      t.sender === body.sender &&
      t.key === body.template.key &&
      t.version === body.template.version &&
      t.locales.includes(body.template.locale) &&
      (!body.sendAt || t.schedule) &&
      (!body.replyTo || t.replyProfiles.includes(body.replyTo)),
  ),
);
const { templates } = await call("templates");
const entry = templates.find(
  (t) =>
    t.owner === expected &&
    t.sender.profile === body.sender &&
    t.key === body.template.key &&
    t.version === body.template.version &&
    t.locale === body.template.locale &&
    (!t.content || t.content.id === t.revision),
);
assert(entry, "Missing active template for this application");
body.channel = "email";
const selected = process.argv[3];
if (entry.senderAddresses || selected !== undefined) {
  if (
    !selected ||
    !Array.isArray(entry.senderAddresses) ||
    !entry.senderAddresses.includes(selected)
  )
    throw new Error("Choose one sender address advertised by the template");
  body.sender = { ...entry.sender, address: selected };
} else body.sender = entry.sender;
if (entry.content) body.template.content = entry.content;
const now = Date.now();
const utc = (ms) => new Date(ms).toISOString().slice(0, 19) + "Z";
if (scenario === "renewal") {
  body.sendAt = utc(now + 60000);
  body.template.variables.renewalDate = utc(now + 86400000).slice(0, 10);
}
body.expiresAt = utc(now + 240000);
const request = {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "Idempotency-Key": randomUUID(),
  },
  body: JSON.stringify(body),
};
let cursor = (await call("events?limit=100")).nextCursor;
const first = await call("messages", request);
assert.equal((await call("messages", request)).id, first.id);
const resource = message(first.id);
const target = scenario === "renewal" ? "cancelled" : "delivered";
if (scenario === "renewal") {
  assert.equal(first.state, "scheduled");
  assert.equal(
    (await call(message(first.id, true), { method: "POST" })).state,
    target,
  );
}
for (let i = 0; i < 25; i++) {
  await pause(200);
  if ((await call(resource)).state === target) break;
}
let observed = false;
for (let n = 0; n < 100 && !observed; n++) {
  const page = await call(events(cursor));
  observed = page.items.some(
    (e) => e.message.id === first.id && e.message.state === target,
  );
  cursor = page.nextCursor;
  if (!observed && page.items.length < 100) await pause(200);
}
assert(observed, "Expected the final state in the local consumer feed");
console.log(scenario, "verified", target);
