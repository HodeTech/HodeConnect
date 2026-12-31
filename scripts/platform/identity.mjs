// Offline import for a fresh realm only. No users, passwords, tokens or imported realm exports.
import { writeFileSync } from "node:fs";
import { z } from "zod";
import { protectedFile } from "../../dist/src/access/tls.js";
import { requireState } from "./inventory.mjs";
export function productionRealm(panel, directory, metrics) {
  const secret = z.string().regex(/^[A-Za-z0-9_-]{43,128}$/);
  requireState(secret.parse(panel) !== secret.parse(directory));
  if (metrics !== undefined)
    requireState(new Set([panel, directory, secret.parse(metrics)]).size === 3);
  const client = (clientId, secret, interactive) => ({
    clientId,
    secret,
    enabled: true,
    publicClient: false,
    protocol: "openid-connect",
    serviceAccountsEnabled: !interactive,
    standardFlowEnabled: interactive,
    directAccessGrantsEnabled: false,
    implicitFlowEnabled: false,
    fullScopeAllowed: false,
  });
  const step = (authenticator, priority) => ({
    authenticator,
    priority,
    authenticatorFlow: false,
    requirement: "REQUIRED",
    userSetupAllowed: false,
  });
  const flow = (alias, topLevel, authenticationExecutions) => ({
    alias,
    topLevel,
    authenticationExecutions,
    builtIn: false,
    providerId: "basic-flow",
  });
  return {
    realm: "staff",
    enabled: true,
    sslRequired: "all",
    registrationAllowed: false,
    resetPasswordAllowed: false,
    rememberMe: false,
    bruteForceProtected: true,
    ssoSessionIdleTimeout: 900,
    ssoSessionMaxLifespan: 28800,
    accessTokenLifespan: 120,
    ...(metrics && { groups: [{ name: "hc-monitor" }] }),
    clients: [
      {
        ...client("hc-panel", panel, true),
        redirectUris: ["https://panel.hodeconnect.internal/staff/v1/callback"],
        attributes: {
          "pkce.code.challenge.method": "S256",
          "default.acr.values": "hc-webauthn",
        },
      },
      {
        ...client("hc-directory", directory, false),
        optionalClientScopes: ["kc-admin-api"],
      },
      ...(metrics
        ? [
            {
              ...client("hc-metrics", metrics, true),
              redirectUris: [
                "https://metrics.hodeconnect.internal/login/generic_oauth",
              ],
              attributes: {
                "pkce.code.challenge.method": "S256",
                "default.acr.values": "hc-webauthn",
              },
              protocolMappers: [
                {
                  name: "Membership",
                  protocol: "openid-connect",
                  protocolMapper: "oidc-group-membership-mapper",
                  config: {
                    "claim.name": "hc_groups",
                    "full.path": "true",
                    "id.token.claim": "true",
                    "access.token.claim": "true",
                  },
                },
              ],
            },
          ]
        : []),
    ],
    users: [
      {
        username: "service-account-hc-directory",
        enabled: true,
        serviceAccountClientId: "hc-directory",
        clientRoles: { "realm-management": ["view-users"] },
      },
    ],
    scopeMappings: [{ client: "hc-directory", roles: [] }],
    clientScopeMappings: {
      "realm-management": [{ client: "hc-directory", roles: ["view-users"] }],
    },
    attributes: { "acr.loa.map": JSON.stringify({ "hc-webauthn": 2 }) },
    webAuthnPolicyRpId: "kimlik.hodeconnect.internal",
    webAuthnPolicyUserVerificationRequirement: "required",
    browserFlow: "Staff access",
    authenticatorConfig: [
      {
        alias: "Verified device",
        config: { "loa-condition-level": "2", "loa-max-age": "0" },
      },
    ],
    authenticationFlows: [
      flow("Staff access", true, [
        step("auth-username-password-form", 10),
        {
          flowAlias: "Staff factor",
          authenticatorFlow: true,
          priority: 20,
          requirement: "CONDITIONAL",
          userSetupAllowed: false,
        },
      ]),
      flow("Staff factor", false, [
        {
          ...step("conditional-level-of-authentication", 10),
          authenticatorConfig: "Verified device",
        },
        { ...step("webauthn-authenticator", 20), userSetupAllowed: true },
      ]),
    ],
  };
}
if (import.meta.main) {
  try {
    const read = (path) => protectedFile(path, 256).toString().trim();
    const output = productionRealm(
      read(process.argv[2]),
      read(process.argv[3]),
      read(process.argv[5]),
    );
    writeFileSync(process.argv[4], JSON.stringify(output), {
      mode: 0o600,
      flag: "wx",
    });
  } catch {
    console.error("Fresh realm generation refused");
    process.exitCode = 1;
  }
}
