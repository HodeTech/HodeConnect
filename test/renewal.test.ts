import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { createServer, connect } from "node:tls";
import { X509Certificate } from "node:crypto";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { certificates } from "./tls-fixture.js";
import { serverRenewal, tlsConfig } from "../src/access/tls.js";
test("M4f-06 | rotate only a matching server identity under pinned client trust", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "hc-renew-"));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  certificates(dir);
  const current = tlsConfig(dir);
  assert.throws(
    () => serverRenewal({ ...current, cert: current.ca as Buffer }, () => {}),
    /Unapproved/,
  );
  const listener = createServer(current, (socket) => socket.end("ok"));
  listener.listen(0, "127.0.0.1");
  await once(listener, "listening");
  t.after(() => {
    listener.close();
  });
  const endpoint = listener.address();
  assert(endpoint && typeof endpoint !== "string");
  async function observe(port: number) {
    const client = connect({
      port,
      host: "127.0.0.1",
      ca: readFileSync(join(dir, "ca.pem")),
      cert: readFileSync(join(dir, "client.pem")),
      key: readFileSync(join(dir, "client-key.pem")),
      minVersion: "TLSv1.3",
    });
    client.setTimeout(4000, () =>
      client.destroy(new Error("Handshake deadline")),
    );
    try {
      await once(client, "secureConnect");
      const seen = client.getPeerCertificate().fingerprint256;
      const [reply] = await once(client, "data");
      assert.equal(reply.toString(), "ok");
      return seen;
    } finally {
      client.destroy();
    }
  }
  const original = await observe(endpoint.port);
  let applied = 0;
  const reload = serverRenewal(current, (next) => {
    assert.equal(next.ca, current.ca);
    listener.setSecureContext(next);
    applied++;
  });
  const cert = execFileSync(
    "/usr/bin/openssl",
    [
      "x509",
      "-req",
      "-in",
      "server.csr",
      "-CA",
      "ca.pem",
      "-CAkey",
      "ca-key.pem",
      "-set_serial",
      "12",
      "-days",
      "2",
      "-extfile",
      "test.cnf",
      "-extensions",
      "server",
    ],
    { cwd: dir, stdio: ["ignore", "pipe", "ignore"] },
  );
  assert.throws(() => reload({ ...current, cert, ca: cert }));
  assert.throws(() => reload({ ...current, key: Buffer.from("invalid") }));
  assert.throws(() =>
    reload({ ...current, cert, key: Buffer.from("invalid") }),
  );
  assert.equal(await observe(endpoint.port), original);
  assert(reload({ ...current, cert }));
  const renewed = await observe(endpoint.port);
  assert.notEqual(renewed, original);
  assert.equal(renewed, new X509Certificate(cert).fingerprint256);
  assert(!reload({ ...current, cert }));
  assert.throws(() => reload(current));
  assert.equal(applied, 1);
  assert.equal(await observe(endpoint.port), renewed);
});
