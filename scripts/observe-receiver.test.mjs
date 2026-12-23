import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import { receiver } from "../observability/receiver.mjs";

test("M2b-08 | receiver separates access, bounds bytes and validates the whole batch", async (t) => {
  const write = randomBytes(32).toString("base64url");
  const read = randomBytes(32).toString("base64url");
  const server = receiver(write, read);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const url = "http://127.0.0.1:" + server.address().port + "/events";
  const call = (token, alerts) =>
    fetch(url, {
      method: alerts ? "POST" : "GET",
      headers: { authorization: "Bearer " + token },
      body: alerts ? JSON.stringify({ alerts }) : undefined,
      signal: AbortSignal.timeout(3000),
    });
  const event = {
    labels: { alertname: "HodeConnectTargetDown", job: "collector" },
    startsAt: new Date().toISOString(),
    status: "firing",
  };
  assert.equal((await call(write)).status, 401);
  assert.equal((await call(read, [event])).status, 401);
  assert.equal((await call(write, [event, {}])).status, 400);
  assert.equal(
    (
      await call(write, [
        {
          ...event,
          labels: { ...event.labels, alertname: "LegacyTargetDown" },
        },
      ])
    ).status,
    400,
  );
  assert.equal(
    (await call(write, [{ ...event, padding: "ü".repeat(135000) }])).status,
    413,
  );
  assert.equal((await call(write, [event])).status, 200);
  const { history, sequence } = await (await call(read)).json();
  assert.equal(sequence, 1);
  assert.equal(history.length, 1);
  assert.equal(history[0].source, "collector");
});
