import test from "node:test";
import assert from "node:assert/strict";
import { productionRealm } from "./identity.mjs";
test("T123 fresh realm separates read and interactive clients with no human principals", () => {
  const a = "a".repeat(44),
    b = "b".repeat(44);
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
  const [a, b, c] = ["a", "b", "c"].map((v) => v.repeat(48));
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
