import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { certificates } from "./tls-fixture.js";
import { serverRenewal, tlsConfig } from "../src/access/tls.js";
test("M4f-06 | rotate only a matching server identity under pinned client trust", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "hc-renew-"));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  certificates(dir);
  const current = tlsConfig(dir);
  assert.throws(
    () => serverRenewal({ ...current, cert: current.ca as Buffer }, () => {}),
    /Unapproved/,
  );
  let applied = 0;
  const reload = serverRenewal(current, (next) => {
    assert.equal(next.ca, current.ca);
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
  assert(reload({ ...current, cert }));
  assert(!reload({ ...current, cert }));
  assert.throws(() => reload(current));
  assert.equal(applied, 1);
});
