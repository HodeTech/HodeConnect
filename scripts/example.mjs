import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { setTimeout as pause } from "node:timers/promises";
import assert from "node:assert/strict";
const token = readFileSync(process.env.HM_TOKEN_FILE, "utf8").trim();
async function call(path, options = {}) {
  const response = await fetch("http://127.0.0.1:3100/v1/" + path, {
    ...options,
    redirect: "error",
    headers: { Authorization: "Bearer " + token, ...options.headers },
  });
  const data = await response.json();
  console.log(path, response.status, data);
  assert.ok(response.ok);
  return data;
}
const app = await call("capabilities");
assert.equal(app.environment, "development");
const body = JSON.parse(
  readFileSync("contracts/examples/sign-in.json", "utf8"),
);
body.expiresAt = new Date(Date.now() + 240000).toISOString().slice(0, 19) + "Z";
const request = {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "Idempotency-Key": randomUUID(),
  },
  body: JSON.stringify(body),
};
const checkpoint = (await call("events?limit=100")).nextCursor;
const first = await call("messages", request);
assert.equal((await call("messages", request)).id, first.id);
for (let i = 0; i < 20; i++) {
  await pause(200);
  if ((await call("messages/" + first.id)).state === "delivered") break;
}
let page = await call("events?after=" + checkpoint + "&limit=100");
while (
  page.items.length === 100 &&
  !page.items.some(
    (e) => e.message.id === first.id && e.message.state === "delivered",
  )
)
  page = await call("events?after=" + page.nextCursor + "&limit=100");
assert.ok(
  page.items.some(
    (e) => e.message.id === first.id && e.message.state === "delivered",
  ),
);
