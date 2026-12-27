// Synthetic, loopback-only end-to-end example.

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { protectedFile } from "../dist/src/access/tls.js";
import {
  createMailClient,
  MailError,
} from "../dist/scripts/integration/email.js";
const lab = process.env.HC_OBSERVABILITY === "demo-network";
const origin = lab ? "http://127.0.0.1:3100" : process.env.HC_MAIL_ORIGIN;
const scope = lab
  ? "hodetech/sample/backend/development"
  : process.env.HC_EXPECTED_SCOPE;
const file = process.env.HC_TOKEN_FILE;
const scenario = process.argv[2] ?? "incident";
const profile = {
  incident: "alerts",
  "sign-in": "accounts",
  renewal: "billing",
}[scenario];
assert(typeof profile === "string");
assert.equal(origin, "http://127.0.0.1:3100");
assert(scope?.endsWith("/development"));
const client = createMailClient({
  origin,
  scope,
  token: protectedFile(file, 256).toString().trim(),
}).v2;
try {
  const cap = await client.capabilities();
  assert(cap.content.includes("direct"));
  const before = await client.events();
  const key = randomUUID();

  const utc = (seconds) =>
    new Date(Date.now() + seconds * 1000).toISOString().slice(0, 19) + "Z";
  const cancel = scenario === "renewal";
  const body = JSON.stringify({
    sender: {
      profile: lab ? profile : (cap.defaultProfile ?? cap.senders[0]?.profile),
    },
    expiresAt: utc(600),
    ...(cancel && { sendAt: utc(300) }),
    to: [{ address: "reader@example.org" }],
    content: { subject: "Rapor", text: "Rapor hazır." },
    reference: randomUUID(),
  });

  await client.validate(body);
  const receipt = await client.submit(key, body);
  assert.deepEqual(await client.submit(key, body), receipt);
  assert.deepEqual(await client.lookup(key, body), receipt);
  const id = receipt.recipients[0].messageId;
  if (cancel) await client.cancelMessage(id);
  const expected = cancel ? "cancelled" : "delivered";
  let after = before.nextCursor;
  for (let n = 0; n < 60; n++) {
    const page = await client.events(after);
    if (
      page.items.some(
        (e) => e.message.id === id && e.message.state === expected,
      )
    ) {
      assert.equal((await client.status(id)).state, expected);
      console.log("verified " + expected);
      break;
    }
    assert(n < 59, "No synthetic delivery event");
    after = page.nextCursor;
    await sleep(250);
  }
} catch (error) {
  if (!(error instanceof MailError)) throw error;
  const { status, code, requestId, field, retryAfter } = error;
  console.error(JSON.stringify({ status, code, requestId, field, retryAfter }));
  if (status === 410)
    console.error(
      "Refresh all tracked statuses and reconcile pending effects before advancing the cursor.",
    );
  if (status === 429 || status === 503)
    console.error(
      "Wait at least Retry-After. Resolve uncertain submissions with the original key and body before retrying.",
    );
  process.exitCode = 1;
}
