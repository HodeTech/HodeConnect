import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("T123 separate offline Keycloak import never overrides an installed realm", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "hc-realm "));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const script = readFileSync("infra/host/keycloak.sh", "utf8")
    .replace("/etc/hc/side", '"$CREDENTIALS_DIRECTORY/side"')
    .replace(
      "systemctl show hc-keycloak.service --property=ActiveState --value",
      'echo "$STATE"',
    )
    .replace("exec /opt/hc-tools/keycloak/bin/kc.sh", "printf '%s\\n'");
  const run = (args, state = "inactive") =>
    spawnSync("/bin/bash", ["-s", "--", ...args], {
      encoding: "utf8",
      input: script,
      env: { PATH: "/usr/bin:/bin", CREDENTIALS_DIRECTORY: dir, STATE: state },
    });
  writeFileSync(join(dir, "side"), "b");
  writeFileSync(join(dir, "database"), "synthetic");
  assert.notEqual(run(["import"]).status, 0);
  const file = join(dir, "staff-realm.json");
  writeFileSync(file, "{}");
  assert.notEqual(run(["import"], "active").status, 0);
  assert.notEqual(run(["import", "--override=true"]).status, 0);
  assert.deepEqual(run(["import"]).stdout.trim().split("\n").slice(1), [
    "import",
    "--optimized",
    "--file",
    file,
    "--override=false",
  ]);
  assert.deepEqual(run([]).stdout.trim().split("\n").slice(1), [
    "start",
    "--optimized",
  ]);
  writeFileSync(join(dir, "side"), "a");
  assert.notEqual(run([]).status, 0);
});

test("T123 PKI policy setup needs distinct non-raw audit destinations", () => {
  const script = readFileSync("infra/host/issuer.sh", "utf8");
  const predicate = script.split("jq -e '")[1].split("' >/dev/null")[0];
  const file = {
    type: "file",
    options: { file_path: "/var/log/hc-bao/issuer.log" },
  };
  const check = (second) =>
    spawnSync("jq", ["-e", predicate], {
      input: JSON.stringify({ first: file, second }),
    }).status;
  assert.equal(check({ type: "syslog" }), 0);
  assert.equal(check(file), 1);
  assert.equal(check({ type: "syslog", options: { log_raw: "true" } }), 1);
  assert.equal(check(undefined), 1);
});
