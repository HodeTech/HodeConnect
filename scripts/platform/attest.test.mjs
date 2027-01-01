import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, createHash, generateKeyPairSync } from "node:crypto";
import { Readable } from "node:stream";
import { EventEmitter } from "node:events";
import { fingerprint } from "../../dist/src/platform/plan.js";
import { pin } from "./inventory.mjs";
import { attest, panelProbe } from "./attest.mjs";
import { confirm } from "./release.mjs";
test("T127 incompatible independent measurements never sign the next challenge", () => {
  const at = Date.now(),
    key = generateKeyPairSync("ed25519");
  const fields = { operation: randomUUID(), sequence: 1 };
  for (const k of [
    "inventory",
    "image",
    "plan",
    "pair",
    "network",
    "backup",
    "sql",
    "controller",
  ])
    fields[k] = fingerprint(k);
  const d = {
    ...fields,
    issued: at - 1000,
    until: at + 20000,
    external: pin(key.publicKey),
    vpn: fingerprint("vpn"),
  };
  const req = {
    at,
    phase: "worker",
    nonce: randomUUID(),
    release: fingerprint(d),
  };
  const sample = {
    ...fields,
    request: fingerprint(req),
    observed: at,
    send: false,
    writable: false,
    checks: { worker: fingerprint("live"), noHandoff: fingerprint("paused") },
  };
  const issue = (r) => attest(d, req, r, "external", key.privateKey, at);
  confirm(req, issue(sample), key.publicKey, d.external, at);
  for (const change of [
    { observed: at - 1 },
    { image: d.plan },
    { send: true },
    { checks: { worker: d.image } },
    { checks: { ...sample.checks, extra: d.image } },
    { checks: { worker: d.image, unexpected: d.plan } },
    { request: d.sql },
  ])
    assert.throws(() => issue({ ...sample, ...change }));
});
test("T127 panel over staff VPN requires exact TLS name, status, headers and content", async () => {
  const body = Buffer.from("approved panel");
  const expected = createHash("sha256").update(body).digest("hex");
  const fake =
    (statusCode, content = body, headers = {}) =>
    (o, fn) => {
      assert.equal(o.ca, "test");
      assert.equal(o.rejectUnauthorized, true);
      assert.equal(o.minVersion, "TLSv1.3");
      assert.equal(o.headers.host, o.servername);
      assert.equal(o.agent, false);
      assert.equal(o.servername, "panel.hodeconnect.internal");
      assert.equal(o.localAddress, "10.238.10.2");
      const req = new EventEmitter();
      req.end = () =>
        fn(
          Object.assign(Readable.from([content]), {
            statusCode,
            complete: true,
            headers: {
              "cache-control": "no-store",
              "strict-transport-security": "max-age=31536000",
              ...headers,
            },
          }),
        );
      return req;
    };
  assert.equal(await panelProbe("test", expected, fake(200)), expected);
  await assert.rejects(
    panelProbe("test", expected, fake(303)),
    /Unexpected panel/,
  );
  for (const header of ["cache-control", "strict-transport-security"])
    await assert.rejects(
      panelProbe("test", expected, fake(200, body, { [header]: undefined })),
      /Unexpected panel/,
    );
  await assert.rejects(
    panelProbe("test", expected, fake(200, Buffer.alloc(1048577))),
    /oversize/,
  );
  await assert.rejects(panelProbe("test", fingerprint("other"), fake(200)));
});

test("T127 VPN measurement is bound to the approved panel bytes and original challenge time", () => {
  const key = generateKeyPairSync("ed25519"),
    at = Date.now();
  const d = {
    issued: at - 1000,
    until: at + 60000,
    vpn: pin(key.publicKey),
    external: fingerprint("external"),
    panel: fingerprint("panel"),
  };
  const req = {
    at,
    phase: "observe",
    nonce: randomUUID(),
    release: fingerprint(d),
  };
  const proof = attest(d, req, d.panel, "vpn", key.privateKey, at + 1000);
  assert.equal(
    confirm(req, proof, key.publicKey, d.vpn, at + 2000, d.panel),
    at + 1000,
  );
  assert.throws(() =>
    attest(d, req, d.external, "vpn", key.privateKey, at + 1000),
  );
  assert.throws(() =>
    confirm(req, proof, key.publicKey, d.vpn, at + 2000, d.external),
  );
  assert.throws(() =>
    confirm(req, proof, key.publicKey, d.vpn, at + 15000, d.panel),
  );
});
