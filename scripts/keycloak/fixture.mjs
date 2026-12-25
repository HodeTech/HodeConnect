// Synthetic loopback realm for the optional integration test. Never import into a deployment.
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { statSync, mkdirSync, writeFileSync, chmodSync } from "node:fs";
import { join } from "node:path";
import { randomToken } from "../../dist/src/access/registry.js";

const image =
  "quay.io/keycloak/keycloak@sha256:d6fa62cdbf02f731d58ecc23d26dc90d3696a7bd839d6452189ad19b454bb165";

function realm() {
  const client = (clientId, interactive) => ({
    clientId,
    secret: randomToken(),
    protocol: "openid-connect",
    enabled: true,
    publicClient: false,
    serviceAccountsEnabled: !interactive,
    standardFlowEnabled: interactive,
    directAccessGrantsEnabled: false,
  });
  const flow = (alias, topLevel, authenticationExecutions) => ({
    alias,
    providerId: "basic-flow",
    topLevel,
    builtIn: false,
    authenticationExecutions,
  });
  const action = (authenticator, priority) => ({
    authenticator,
    authenticatorFlow: false,
    requirement: "REQUIRED",
    priority,
    userSetupAllowed: false,
  });
  return {
    realm: "staff",
    enabled: true,
    sslRequired: "all",
    clients: [
      {
        ...client("hc-directory", false),
        optionalClientScopes: ["kc-admin-api"],
      },
      {
        ...client("hc-panel", true),
        redirectUris: ["https://localhost:42919/staff/v1/callback"],
        attributes: { "pkce.code.challenge.method": "S256" },
      },
    ],
    users: [
      {
        username: "service-account-hc-directory",
        enabled: true,
        serviceAccountClientId: "hc-directory",
        clientRoles: { "realm-management": ["view-users"] },
      },
      {
        id: randomUUID(),
        username: "synthetic-staff",
        enabled: true,
        firstName: "Test",
        lastName: "Operator",
        email: "staff@example.invalid",
        emailVerified: true,
        credentials: [
          { type: "password", value: randomToken(), temporary: false },
        ],
        requiredActions: ["webauthn-register"],
      },
      {
        id: randomUUID(),
        username: "disabled-staff",
        enabled: false,
        requiredActions: [],
      },
    ],
    attributes: { "acr.loa.map": JSON.stringify({ "hc-webauthn": 2 }) },
    webAuthnPolicyRpId: "localhost",
    webAuthnPolicyUserVerificationRequirement: "required",
    browserFlow: "lab browser",
    authenticatorConfig: [
      {
        alias: "Passkey level",
        config: { "loa-condition-level": "2", "loa-max-age": "0" },
      },
    ],
    authenticationFlows: [
      flow("lab browser", true, [
        action("auth-username-password-form", 10),
        {
          flowAlias: "lab key",
          authenticatorFlow: true,
          requirement: "CONDITIONAL",
          priority: 20,
          userSetupAllowed: false,
        },
      ]),
      flow("lab key", false, [
        {
          ...action("conditional-level-of-authentication", 10),
          authenticatorConfig: "Passkey level",
        },
        { ...action("webauthn-authenticator", 20), userSetupAllowed: true },
      ]),
    ],
  };
}

export function startKeycloak(docker, dir) {
  // Only this child of the private temporary directory is ever mounted.
  const fixture = join(dir, "keycloak");
  mkdirSync(fixture);
  writeFileSync(join(fixture, "staff-realm.json"), JSON.stringify(realm()), {
    mode: 0o600,
    flag: "wx",
  });
  writeFileSync(
    join(fixture, "tls.cnf"),
    "[req]\ndistinguished_name=dn\n[dn]\n[server]\nsubjectAltName=DNS:localhost,IP:127.0.0.1\nextendedKeyUsage=serverAuth\n",
  );
  execFileSync(
    "/usr/bin/openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-config",
      "tls.cnf",
      "-extensions",
      "server",
      "-days",
      "1",
      "-subj",
      "/CN=localhost",
      "-keyout",
      "key.pem",
      "-out",
      "tls.pem",
    ],
    { cwd: fixture, stdio: "ignore" },
  );
  // Keycloak runs as a separate unprivileged uid in the container.
  chmodSync(fixture, 0o750);
  for (const file of ["key.pem", "tls.pem", "staff-realm.json"])
    chmodSync(join(fixture, file), 0o440);
  return docker(
    "run",
    "-d",
    "--rm",
    "--memory",
    "1300m",
    "--cpus",
    "2",
    "-p",
    "127.0.0.1::8443",
    "--cap-drop=ALL",
    "--group-add",
    String(statSync(fixture).gid),
    "--security-opt",
    "no-new-privileges",
    "--mount",
    "type=bind,source=" + fixture + ",target=/fixture,readonly",
    "--mount",
    "type=bind,source=" +
      join(fixture, "staff-realm.json") +
      ",target=/opt/keycloak/data/import/staff-realm.json,readonly",
    image,
    "start-dev",
    "--import-realm",
    "--hostname-strict=false",
    "--https-certificate-file=/fixture/tls.pem",
    "--https-certificate-key-file=/fixture/key.pem",
  );
}
