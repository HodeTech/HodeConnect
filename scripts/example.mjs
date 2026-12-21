import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { setTimeout as pause } from "node:timers/promises";
import assert from "node:assert/strict";

const scenario = process.argv[2] ?? "sign-in";
assert(
  ["sign-in", "renewal", "incident"].includes(scenario),
  "Choose sign-in, renewal or incident",
);
const token = readFileSync(process.env.HM_TOKEN_FILE, "utf8").trim();
async function call(path, options = {}) {
  const response = await fetch("http://127.0.0.1:3100/v1/" + path, {
    ...options,
    redirect: "error",
    signal: AbortSignal.timeout(5000),
    headers: { Authorization: "Bearer " + token, ...options.headers },
  });
  const data = await response.json();
  // Never print a cursor, token, request body or raw error.
  console.log(
    path.split("?")[0],
    response.status,
    data.state ?? data.code ?? "ok",
    response.headers.get("x-request-id"),
  );
  assert.ok(response.ok);
  return data;
}
const app = await call("capabilities");
assert.equal(app.environment, "development");
const expected =
  process.env.HM_EXPECTED_SCOPE ?? "hodetech/sample/backend/development";
assert.equal(
  [app.organization, app.project, app.application, app.environment].join("/"),
  expected,
  "Unexpected demo profile. Check HM_EXPECTED_SCOPE",
);
for (const right of [
  "messages.write",
  "messages.read",
  "events.read",
  ...(scenario === "renewal" ? ["messages.cancel"] : []),
])
  assert(app.scopes.includes(right), "Missing demo permission " + right);
const body = JSON.parse(
  readFileSync("contracts/examples/" + scenario + ".json", "utf8"),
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
const resource = "messages/" + first.id;
const target = scenario === "renewal" ? "cancelled" : "delivered";
if (scenario === "renewal") {
  assert.equal(first.state, "scheduled");
  assert.equal(
    (await call(resource + "/cancel", { method: "POST" })).state,
    target,
  );
}
for (let i = 0; i < 25; i++) {
  await pause(200);
  if ((await call(resource)).state === target) break;
}
let observed = false;
for (let n = 0; n < 100 && !observed; n++) {
  const page = await call("events?after=" + cursor + "&limit=100");
  observed = page.items.some(
    (e) => e.message.id === first.id && e.message.state === target,
  );
  if (page.items.length < 100) break;
  cursor = page.nextCursor;
}
assert(observed, "Expected the final state in the local consumer feed");
console.log(scenario, "verified", target);
