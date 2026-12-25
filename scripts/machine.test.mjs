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
} from "node:fs";
import { certificate } from "./machine.mjs";
import { randomToken } from "../dist/src/access/registry.js";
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
  ssl(
    "req",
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
          "ca.pem",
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
  const b = await certificate(dir, "renew", send),
    c = await certificate(dir, "renew", send);
  assert.equal(new Set([a, b, c].map((x) => x.certificate)).size, 3);
  await assert.rejects(
    certificate(dir, "renew", async () => {
      throw Error("offline");
    }),
  );
});
