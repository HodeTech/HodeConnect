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
