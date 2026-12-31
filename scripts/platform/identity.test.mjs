import { randomBytes } from "node:crypto";
const sample = () => randomBytes(36).toString("base64url");
import test from "node:test";
import assert from "node:assert/strict";
import {
  chmodSync,
  lstatSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { productionRealm, stageRealm } from "./identity.mjs";
test("T123 fresh realm separates read and interactive clients with no human principals", () => {
  const a = sample(),
    b = sample();
  assert.throws(() => productionRealm("a".repeat(44), b));
  assert.throws(() => productionRealm(a, a));
  const realm = productionRealm(a, b);
  assert.equal(realm.users.length, 1);
  assert.equal(realm.users[0].serviceAccountClientId, "hc-directory");
  assert.deepEqual(realm.clientScopeMappings["realm-management"], [
    { client: "hc-directory", roles: ["view-users"] },
  ]);
  assert.deepEqual(realm.clients[0].redirectUris, [
    "https://panel.hodeconnect.internal/staff/v1/callback",
  ]);
  assert.ok(
    realm.clients.every(
      (c) =>
        !c.fullScopeAllowed && !c.directAccessGrantsEnabled && !c.publicClient,
    ),
  );
  assert.equal(realm.webAuthnPolicyUserVerificationRequirement, "required");
  assert.equal(
    realm.authenticationFlows[1].authenticationExecutions[1].authenticator,
    "webauthn-authenticator",
  );
});

test("T126 dashboard identity is isolated and restricted to read-only membership", () => {
  const [a, b, c] = [sample(), sample(), sample()];
  assert.throws(() => productionRealm(a, b, a));
  const realm = productionRealm(a, b, c);
  assert.deepEqual(realm.groups, [{ name: "hc-monitor" }]);
  const m = realm.clients.find((c) => c.clientId === "hc-metrics");
  assert.deepEqual(m.redirectUris, [
    "https://metrics.hodeconnect.internal/login/generic_oauth",
  ]);
  assert.equal(m.serviceAccountsEnabled, false);
  assert.equal(m.attributes["pkce.code.challenge.method"], "S256");
  assert.equal(m.protocolMappers[0].config["claim.name"], "hc_groups");
});

test("T123 realm export uses a private directory and one exclusive file", (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "hc-import-")));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const output = join(dir, "staff-realm.json");
  for (const name of ["panel", "directory", "metrics"])
    writeFileSync(join(dir, name), sample(), { mode: 0o600 });
  const bad = spawnSync(process.execPath, [
    "scripts/platform/identity.mjs",
    join(dir, "panel"),
    join(dir, "directory"),
    output,
    join(dir, "metrics"),
  ]);
  assert.equal(bad.status, 1);
  assert.equal(bad.stdout.length, 0);
  chmodSync(dir, 0o755);
  assert.throws(() => stageRealm(dir));
  chmodSync(dir, 0o700);
  symlinkSync(join(dir, "panel"), output);
  assert.throws(() => stageRealm(dir));
  rmSync(output);
  stageRealm(dir);
  assert.equal(lstatSync(output).mode & 0o777, 0o600);
  assert.equal(JSON.parse(readFileSync(output, "utf8")).clients.length, 3);
  assert.throws(() => stageRealm(dir));
});
