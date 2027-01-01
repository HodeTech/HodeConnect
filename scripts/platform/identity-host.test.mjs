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
    .replace(
      "exec 9</etc/hc/keycloak/keycloak.conf",
      'exec 9<"$CREDENTIALS_DIRECTORY/side"',
    )
    .replace("flock -n 9", "true")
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
  writeFileSync(join(dir, "database"), "");
  assert.notEqual(run([]).status, 0);
  writeFileSync(join(dir, "database"), "synthetic");
  writeFileSync(join(dir, "side"), "a");
  assert.notEqual(run([]).status, 0);
});

test("T123 OpenBao declares file and syslog before operator access", () => {
  const conf = readFileSync("infra/host/bao.hcl", "utf8");
  const service = readFileSync("infra/host/hc-bao.service", "utf8");
  assert.match(service, /^LogsDirectory=hc-bao$/m);
  assert.match(service, /^LogsDirectoryMode=0700$/m);
  assert.match(service, /^MemorySwapMax=0$/m);
  assert.doesNotMatch(conf, /unsafe_allow_api_audit_creation|disable_mlock/);
  const devices = conf.split(/^audit /m).slice(1);
  assert.equal(devices.length, 2);
  const file = devices.find((d) => d.startsWith('"file" "hc-file"'));
  const syslog = devices.find((d) => d.startsWith('"syslog" "hc-syslog"'));
  assert.ok(file && syslog);
  assert.ok(file.includes('file_path = "/var/log/hc-bao/access.json"'));
  assert.ok(file.includes('mode = "0600"'));
  assert.ok(syslog.includes('tag = "hc-audit"'));
  for (const device of devices) assert.match(device, /^\s*log_raw = "false"$/m);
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
  for (const name of ["other", "./issuer", "/issuer", "../outside"]) {
    assert.equal(
      check({
        type: "file",
        options: { file_path: "/var/log/hc-bao/" + name },
      }),
      1,
    );
  }
  assert.equal(
    check({ type: "socket", options: { address: "127.0.0.1:12000" } }),
    0,
  );
  assert.equal(check({ type: "socket", options: { address: "" } }), 1);
  assert.equal(check({ type: "syslog", running: "false" }), 1);
  assert.equal(check({ type: "syslog", running: false }), 1);
  assert.equal(check({ type: "syslog", options: { log_raw: "true" } }), 1);
  assert.equal(check(undefined), 1);
});

function configureRoles(failure = "") {
  const script = readFileSync("infra/host/issuer.sh", "utf8");
  return spawnSync("/bin/bash", ["-eu", "-o", "pipefail"], {
    encoding: "utf8",
    env: { PATH: "/usr/bin:/bin", FAIL: failure },
    input: `bao() {
      if [[ $1 == write ]]; then
        echo "$*" >&2
        [[ $2 != "$FAIL" ]]
      else
        read -r policy
        echo "$3 $policy" >&2
        [[ $3 != "$FAIL" ]]
      fi
    }
    ${script.slice(script.indexOf("roles=("))}`,
  });
}
test("T123 a partial policy pause or failed role update never grants signing", () => {
  const pause = configureRoles("hc-metrics");
  assert.notEqual(pause.status, 0);
  assert.doesNotMatch(pause.stderr, /write pki|update/);
  const partial = configureRoles("pki/roles/hc-metrics");
  assert.notEqual(partial.status, 0);
  assert.equal(partial.stderr.match(/"deny"/g)?.length, 7);
  assert.match(partial.stderr, /write pki\/roles\/hc-metrics/);
  assert.doesNotMatch(partial.stderr, /"update"|hc-snapshot/);
});
test("T123 each internal TLS role covers one name and at most seven days", () => {
  const run = configureRoles();
  assert.equal(run.status, 0);
  const names = new Map([
    ["panel", "panel"],
    ["kimlik", "kimlik"],
    ["metrics", "metrics"],
    ["archive", "archive"],
    ["vault", "vault"],
    ["db-panel", "db.panel"],
    ["db-identity", "db.kimlik"],
  ]);
  const lines = run.stderr.trim().split("\n");
  const roles = [...names.keys()];
  for (const [offset, capability] of [
    [0, "deny"],
    [14, "update"],
  ])
    assert.deepEqual(
      lines.slice(offset, offset + 7),
      roles.map(
        (role) =>
          `hc-${role} path "pki/sign/hc-${role}" { capabilities = ["${capability}"] }`,
      ),
    );
  for (const line of lines.slice(7, 14)) {
    const [, path, ...args] = line.split(" ");
    const role = path.replace(/^pki\/roles\/hc-/, "");
    const fields = Object.fromEntries(args.map((a) => a.split("=")));
    assert.equal(
      fields.allowed_domains,
      names.get(role) + ".hodeconnect.internal",
    );
    assert.ok(names.delete(role));
    assert.equal(fields.server_flag, "true");
    for (const option of [
      "client_flag",
      "allow_any_name",
      "allow_ip_sans",
      "allow_subdomains",
      "allow_glob_domains",
      "allow_wildcard_certificates",
    ])
      assert.equal(fields[option], "false");
    assert.equal(fields.not_before_duration, "30s");
    assert.equal(fields.ttl, fields.max_ttl);
    assert.equal(fields.max_ttl, 7 * 86400 - 30 + "s");
  }
  assert.equal(names.size, 0);
});
