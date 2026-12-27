import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
  symlinkSync,
  renameSync,
  chmodSync,
} from "node:fs";
import { certificate, renewIfDue } from "./machine.mjs";
import { digest, randomToken, rights } from "../dist/src/access/registry.js";
test("M4d-05/06 | single-use enrollment and two local PKI renewals", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "hc-agent-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const save = (file, text) =>
    writeFileSync(join(dir, file), text, { mode: 0o600 });
  const ssl = (...args) =>
    execFileSync("/usr/bin/openssl", args, {
      cwd: dir,
      stdio: ["ignore", "pipe", "ignore"],
    });
  save(
    "ca.cnf",
    "[req]\ndistinguished_name=dn\nx509_extensions=lab_ca\n[dn]\n[lab_ca]\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\n",
  );
  ssl(
    "req",
    "-config",
    "ca.cnf",
    "-new",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-keyout",
    "ca.key",
    "-out",
    "ca.tmp",
    "-days",
    "2",
    "-subj",
    "/CN=lab",
  );
  save("ca.pem", readFileSync(join(dir, "ca.tmp")));
  save("issuer.pem", readFileSync(join(dir, "ca.tmp")));
  mkdirSync(join(dir, "versions"), { mode: 0o700 });
  for (const name of ["role-id", "wrap", "bao-ca.pem", "agent-token"])
    save(name, randomToken());
  const name = "product.test.example.org";
  save(
    "profile.json",
    JSON.stringify({
      origin: "https://bao.example.org",
      role: "product",
      name,
      kind: "client",
    }),
  );
  save("ext", "extendedKeyUsage=clientAuth\nsubjectAltName=DNS:" + name + "\n");
  let used = false;
  const send = async (origin, ca, path, body) => {
    if (path.endsWith("unwrap")) {
      if (used) throw Error("consumed");
      used = true;
      return { data: { secret_id: randomToken() } };
    }
    if (path.endsWith("login"))
      return { auth: { client_token: randomToken() } };
    assert.equal(path, "/v1/pki/sign/product");
    save("csr", body.csr);
    return {
      data: {
        certificate: ssl(
          "x509",
          "-req",
          "-in",
          "csr",
          "-CA",
          "issuer.pem",
          "-CAkey",
          "ca.key",
          "-CAcreateserial",
          "-days",
          "1",
          "-extfile",
          "ext",
        ).toString(),
      },
    };
  };
  const a = await certificate(dir, "enroll", send);
  await assert.rejects(certificate(dir, "enroll", send), /consumed/);
  mkdirSync(join(dir, "active"), { mode: 0o700 });
  save("active/status.json", JSON.stringify(a));
  const noCall = async () => assert.fail("Unnecessary enrollment");
  assert.equal(await renewIfDue(dir, noCall), undefined);
  const due = Date.parse(a.renewAt);
  const b = await renewIfDue(dir, send, due);
  assert.equal(await renewIfDue(dir, noCall, due + 300000), undefined);
  await assert.rejects(
    renewIfDue(dir, noCall, Date.parse(a.expires) - 3600000),
    /overdue/,
  );
  const path = join("versions", ".renew-" + a.certificate, "candidate.json");
  chmodSync(join(dir, path), 0o600);
  save(path, JSON.stringify({ expires: b.expires }));
  await assert.rejects(renewIfDue(dir, noCall, due + 300000), /uncertain/);
  save(path, JSON.stringify(b));
  chmodSync(join(dir, path), 0o400);
  assert.deepEqual(
    JSON.parse(readFileSync(join(dir, "active", "status.json"))),
    a,
  );
  for (const file of [
    "client-key.pem",
    "client.pem",
    "ca.pem",
    "token",
    "verifier",
  ])
    assert.ok(readFileSync(join(dir, "versions", b.certificate, file)).length);
  save("active/status.json", JSON.stringify(b));
  rmSync(join(dir, "agent-token"));
  await assert.rejects(renewIfDue(dir, noCall, Date.parse(b.renewAt)));
  save("agent-token", randomToken());
  await assert.rejects(
    renewIfDue(
      dir,
      async (...args) => {
        await send(...args);
        throw Error("lost response");
      },
      Date.parse(b.renewAt),
    ),
    /lost response/,
  );
  let retries = 0;
  await assert.rejects(
    renewIfDue(
      dir,
      async () => {
        retries++;
        return noCall();
      },
      Date.parse(b.renewAt),
    ),
    /Renewal uncertain/,
  );
  assert.equal(retries, 0);
  // Simulate the authority reconciling and retiring that serial.
  rmSync(join(dir, "versions", ".renew-" + b.certificate), { recursive: true });
  const c = await renewIfDue(dir, send, Date.parse(b.renewAt));
  assert.equal(new Set([a, b, c].map((x) => x.certificate)).size, 3);
  save("active/status.json", JSON.stringify(c));
  const versions = join(dir, "versions");
  const profile = JSON.parse(readFileSync(join(dir, "profile.json"), "utf8"));
  for (const invalid of [
    { rights: [rights[0], rights[0]] },
    { rights: ["unknown"] },
    { rights: [] },
    { kind: "server", rights },
  ]) {
    save("profile.json", JSON.stringify({ ...profile, ...invalid }));
    await assert.rejects(certificate(dir, "renew", noCall), {
      name: "ZodError",
    });
  }
  save("profile.json", JSON.stringify({ ...profile, rights }));
  const multi = await certificate(dir, "renew", send);
  const generation = join(versions, multi.certificate);
  assert.throws(() => readFileSync(join(generation, "token")), {
    code: "ENOENT",
  });
  const verifiers = rights.map((right) => {
    const slot = join(generation, "rights", right);
    const verifier = readFileSync(join(slot, "verifier"), "utf8");
    assert.equal(verifier, digest(readFileSync(join(slot, "token"), "utf8")));
    return verifier;
  });
  assert.equal(new Set(verifiers).size, rights.length);
  save(
    "profile.json",
    JSON.stringify({
      origin: "https://bao.example.org",
      role: "product",
      name,
      kind: "server",
    }),
  );
  await assert.rejects(certificate(dir, "renew", send));
  save("ext", "extendedKeyUsage=serverAuth\nsubjectAltName=DNS:" + name + "\n");
  const server = await certificate(dir, "renew", send);
  const peer = ssl(
    "req",
    "-config",
    "ca.cnf",
    "-new",
    "-x509",
    "-key",
    "ca.key",
    "-days",
    "2",
    "-subj",
    "/CN=independent-peer",
  );
  save("ca.pem", peer);
  const split = await certificate(dir, "renew", send);
  const splitPath = join(versions, split.certificate);
  assert.deepEqual(readFileSync(join(splitPath, "ca.pem")), peer);
  assert.ok(
    readFileSync(join(splitPath, "cert.pem"), "utf8")
      .trim()
      .endsWith(readFileSync(join(dir, "issuer.pem"), "utf8").trim()),
  );
  for (const name of ["cert.pem", "key.pem"])
    assert.ok(readFileSync(join(versions, server.certificate, name)).length);
  assert.throws(
    () => readFileSync(join(versions, server.certificate, "token")),
    { code: "ENOENT" },
  );
  chmodSync(versions, 0o755);
  await assert.rejects(
    renewIfDue(dir, noCall, Date.parse(c.renewAt)),
    /private versions/,
  );
  chmodSync(versions, 0o700);
  renameSync(versions, versions + "-old");
  symlinkSync(versions + "-old", versions);
  await assert.rejects(
    renewIfDue(dir, noCall, Date.parse(c.renewAt)),
    /private versions/,
  );
});

test("M4d-05 | transient AWS broker output preserves the canary session pin", async () => {
  const { session } = await import("./role-session.mjs");
  const result = {
    Version: 1,
    AccessKeyId: "ASIA" + "X".repeat(16),
    SecretAccessKey: randomToken(),
    SessionToken: randomToken(),
    Expiration: new Date(Date.now() + 300000).toISOString(),
  };
  assert.equal(session(result).pin.length, 64);
  assert.throws(() => session({ ...result, AccessKeyId: "permanent" }));
  assert.throws(() =>
    session({ ...result, Expiration: new Date().toISOString() }),
  );
  assert.throws(() => session({ ...result, SessionToken: "" }));
  assert.throws(() =>
    session({
      ...result,
      Expiration: new Date(Date.now() + 3605000).toISOString(),
    }),
  );
});
