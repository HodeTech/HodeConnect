import { execFileSync } from "node:child_process";
import { chmodSync, writeFileSync, lstatSync } from "node:fs";
import { join } from "node:path";
export function certificates(dir: string) {
  const info = lstatSync(dir);
  if (
    !info.isDirectory() ||
    info.uid !== process.getuid?.() ||
    (info.mode & 0o077) !== 0
  )
    throw new Error("Expected private fixture directory");
  function ssl(...args: string[]) {
    execFileSync("/usr/bin/openssl", args, { cwd: dir, stdio: "ignore" });
  }
  const key = ["-newkey", "rsa:2048", "-nodes", "-sha256"];
  writeFileSync(
    join(dir, "test.cnf"),
    "[req]\ndistinguished_name=dn\n[dn]\n[ca]\nsubjectKeyIdentifier=hash\nbasicConstraints=critical,CA:true\nkeyUsage=critical,keyCertSign,cRLSign\n[server]\nsubjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid:always\nbasicConstraints=critical,CA:false\nsubjectAltName=IP:127.0.0.1,DNS:fixture.internal\nextendedKeyUsage=serverAuth\n[client]\nsubjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid:always\nbasicConstraints=critical,CA:false\nextendedKeyUsage=clientAuth\n",
    { mode: 0o600, flag: "wx" },
  );
  ssl(
    "req",
    "-x509",
    ...key,
    "-config",
    "test.cnf",
    "-extensions",
    "ca",
    "-days",
    "3",
    "-subj",
    "/CN=HodeConnect Loopback CA",
    "-keyout",
    "ca-key.pem",
    "-out",
    "ca.pem",
  );
  chmodSync(join(dir, "ca-key.pem"), 0o600);
  for (const [kind, cert, secret, serial] of [
    ["server", "cert.pem", "key.pem", "2"],
    ["client", "client.pem", "client-key.pem", "3"],
  ] as const) {
    ssl(
      "req",
      "-new",
      ...key,
      "-subj",
      "/CN=" + kind,
      "-keyout",
      secret,
      "-out",
      kind + ".csr",
    );
    chmodSync(join(dir, secret), 0o600);
    ssl(
      "x509",
      "-req",
      "-in",
      kind + ".csr",
      "-CA",
      "ca.pem",
      "-CAkey",
      "ca-key.pem",
      "-set_serial",
      serial,
      "-days",
      "1",
      "-extfile",
      "test.cnf",
      "-extensions",
      kind,
      "-out",
      cert,
    );
  }
}
