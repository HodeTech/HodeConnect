import assert from "node:assert/strict";
import { test } from "node:test";
import { availableRatio, endpoint } from "./monitor.mjs";
import { request } from "node:https";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { randomBytes, X509Certificate } from "node:crypto";
import {
  chmodSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from "node:fs";

test("T126 available memory includes reclaimable cache", () => {
  assert.equal(
    availableRatio(
      "MemTotal:  1000 kB\nMemFree: 10 kB\nMemAvailable: 500 kB\n",
    ),
    0.5,
  );
  assert.throws(() => availableRatio("MemFree: 10 kB\n"));
  assert.throws(() => availableRatio("MemTotal: 100 kB\nMemAvailable: 101 kB"));
});

test("T126 collector requires a pinned mTLS client and one independent scrape credential", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "pair-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const read = (n) => readFileSync(join(dir, n));
  const write = (n, data) => writeFileSync(join(dir, n), data, { mode: 0o600 });
  const run = (...args) =>
    execFileSync("openssl", args, { cwd: dir, stdio: "ignore" });
  const key = (name) =>
    run("ecparam", "-genkey", "-name", "prime256v1", "-out", name);
  key("issuer");
  write(
    "ca.cnf",
    "[req]\ndistinguished_name=dn\nx509_extensions=ext\n[dn]\n[ext]\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\n",
  );
  run(
    "req",
    "-new",
    "-x509",
    "-config",
    "ca.cnf",
    "-sha256",
    "-days",
    "3",
    "-subj",
    "/CN=Test",
    "-key",
    "issuer",
    "-out",
    "ca.pem",
  );
  for (const role of ["server", "client"]) {
    const name = role === "server" ? "key.pem" : "client.key";
    key(name);
    chmodSync(join(dir, name), 0o600);
    run("req", "-new", "-subj", "/CN=" + role, "-key", name, "-out", "req");
    write(
      "ext",
      "subjectAltName=DNS:" +
        role +
        ".example.org\nextendedKeyUsage=" +
        role +
        "Auth\nbasicConstraints=CA:FALSE\n",
    );
    run(
      "x509",
      "-req",
      "-in",
      "req",
      "-set_serial",
      role === "server" ? "2" : "3",
      "-sha256",
      "-days",
      "1",
      "-CA",
      "ca.pem",
      "-CAkey",
      "issuer",
      "-extfile",
      "ext",
      "-out",
      role === "server" ? "cert.pem" : "client.pem",
    );
  }
  const token = randomBytes(32).toString("base64url");
  write(
    "client.pin",
    new X509Certificate(read("client.pem")).fingerprint256
      .replaceAll(":", "")
      .toLowerCase(),
  );
  write("token", token);
  const server = endpoint("b", dir, () => ({ disk: 0.3, free: 0.5 }));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const scrape = (auth, client = true) =>
    new Promise((resolve, reject) => {
      const req = request(
        {
          agent: false,
          hostname: "127.0.0.1",
          port: server.address().port,
          servername: "server.example.org",
          ca: read("ca.pem"),
          ...(client
            ? { cert: read("client.pem"), key: read("client.key") }
            : {}),
          path: "/metrics",
          headers: auth ? { authorization: auth } : {},
          signal: AbortSignal.timeout(3000),
        },
        (res) => {
          let text = "";
          res.on("data", (x) => {
            text += x;
          });
          res.on("end", () => resolve([res.statusCode, text]));
        },
      );
      req.on("error", reject);
      req.end();
    });
  const auth = "Bearer " + token;
  assert.deepEqual(await scrape(auth), [
    200,
    "hc_host_disk_ratio 0.3\nhc_host_free_ratio 0.5\n",
  ]);
  assert.deepEqual(await scrape(), [503, ""]);
  assert.deepEqual(await scrape([auth, auth]), [503, ""]);
  await assert.rejects(scrape(auth, false));
  write("client.pin", "0".repeat(64));
  assert.deepEqual(await scrape(auth), [503, ""]);
});
