import assert from "node:assert/strict";
import { randomUUID, createHash, X509Certificate } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import * as oidc from "openid-client";
import { Pool } from "pg";
import { labURL, verifyLab } from "../upgrade-check.mjs";
import { chromium } from "playwright-core";
import { fingerprint } from "../../dist/src/platform/plan.js";
import { tx } from "../../dist/src/staff/common.js";
import {
  keycloakSnapshot,
  credentialFingerprint,
} from "../../dist/src/staff/keycloak.js";
import { provider, Identity } from "../../dist/src/staff/oidc.js";
import { authorize } from "../../dist/src/staff/session.js";
import { synchronize } from "../../dist/src/staff/sync.js";

const fixture = join(dirname(process.env.HC_REGISTRY), "keycloak");
const realm = JSON.parse(
  readFileSync(join(fixture, "staff-realm.json"), "utf8"),
);
const [directory, client] = realm.clients;
const [, user, disabled] = realm.users;
const issuer =
  "https://localhost:" + Number(process.env.HC_KEYCLOAK_PORT) + "/realms/staff";
const scope = "owner/sample/team/production",
  redirect = client.redirectUris[0];
const plan = {
  issuer,
  client: client.clientId,
  generation: randomUUID(),
  scopes: [scope],
  solo: { adminSubject: fingerprint({ issuer, sub: user.id }) },
};
const config = provider(issuer, plan.client, client.secret);

async function ready() {
  for (let n = 0; n < 90; n++) {
    const result = await fetch(issuer + "/.well-known/openid-configuration", {
      signal: AbortSignal.timeout(1500),
      redirect: "error",
    }).catch(() => null);
    if (result?.ok) {
      assert.equal((await result.json()).issuer, issuer);
      return;
    }
    await result?.body?.cancel();
    await wait(1000);
  }
  throw new Error("Local realm unavailable");
}

async function localBrowser() {
  const cert = new X509Certificate(readFileSync(join(fixture, "tls.pem")));
  const spki = createHash("sha256")
    .update(cert.publicKey.export({ type: "spki", format: "der" }))
    .digest("base64");
  const executablePath = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ].find(existsSync);
  return chromium.launch({
    executablePath,
    headless: true,
    args: [
      "--ignore-certificate-errors-spki-list=" + spki,
      "--disable-background-networking",
    ],
  });
}

async function authenticator(page) {
  const dev = await page.context().newCDPSession(page);
  await dev.send("WebAuthn.enable");
  await dev.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "usb",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin === new URL(issuer).origin) return route.continue();
    // Handle the exact callback in memory. Never forward a code to another listener.
    if (url.origin + url.pathname === redirect)
      return route.fulfill({
        contentType: "text/html",
        body: '<span id="hc-result">OK</span>',
      });
    return route.abort();
  });
  page.on("dialog", (dialog) => dialog.accept("Local lab"));
  page.setDefaultTimeout(15000);
  return dev;
}

async function visit(page, url) {
  await page.goto(String(url), { waitUntil: "domcontentloaded" });
  await page.locator("#username").fill(user.username);
  await page.locator("#password").fill(user.credentials[0].value);
  await page.locator("#kc-login").click();
  const button = page
    .locator("#registerWebAuthn, #authenticateWebAuthnButton")
    .first();
  await button.or(page.locator("#hc-result")).first().waitFor();
  await page.waitForLoadState("load");

  if (await button.isVisible()) await button.click();
  await page.locator("#hc-result").waitFor();
  const result = new URL(page.url());
  assert.ok(result.searchParams.has("code"));
  return result;
}

async function enroll(page) {
  // This first interaction only enrolls the virtual key. No panel session exists yet.
  await visit(
    page,
    oidc.buildAuthorizationUrl(config, {
      scope: "openid",
      redirect_uri: redirect,
      response_type: "code",
      state: oidc.randomState(),
      code_challenge: await oidc.calculatePKCECodeChallenge(
        oidc.randomPKCECodeVerifier(),
      ),
      code_challenge_method: "S256",
      prompt: "login",
      acr_values: "hc-webauthn",
    }),
  );
}

async function lifecycle(browser, pool, sync) {
  const page = await browser.newPage();
  const dev = await authenticator(page);
  const member = (sub) => ({
    sub,
    label: "Operator",
    notBefore: 0,
    factor: 1,
    credentials: "f".repeat(64),
    scopes: plan.scopes,
  });
  const person = member(user.id);
  const source = {
    issuer,
    generation: plan.generation,
    people: [person, member(disabled.id)],
    client: directory.clientId,
    reason: "LAB-1",
  };
  const initial = await keycloakSnapshot(plan, source, directory.secret);
  assert.equal(initial.people.length, 0);
  await enroll(page);
  // Only the disposable realm trusts a just-created test credential automatically.
  let enrolled;
  const pending = await keycloakSnapshot(
    plan,
    source,
    directory.secret,
    async (url, options) => {
      const response = await fetch(url, options);
      if (String(url).endsWith("/" + user.id + "/credentials"))
        enrolled = credentialFingerprint(await response.clone().json());
      return response;
    },
  );
  assert.equal(pending.people.length, 0);
  assert.ok(enrolled);
  person.credentials = enrolled;
  const data = await keycloakSnapshot(
    plan,
    { ...source, setup: [{ scope, admins: [user.id] }] },
    directory.secret,
  );
  assert.equal(data.people.length, 1);
  await synchronize(sync, plan, data);
  const id = new Identity(pool, plan, config, redirect);
  const start = await id.start();
  let asserted = false;
  dev.once("WebAuthn.credentialAsserted", () => {
    asserted = true;
  });
  const result = await visit(page, start.url);
  assert.ok(asserted, "Expected a fresh WebAuthn assertion");
  const session = await id.finish(result, start.handle, "");
  const read = () => tx(pool, (db) => authorize(db, plan, session));
  const actor = await read();
  assert.equal(actor.role, "admin");
  assert.equal(actor.readonly, true);
  await synchronize(
    sync,
    plan,
    await keycloakSnapshot(plan, { ...source, people: [] }, directory.secret),
  );
  await assert.rejects(read(), (e) => e.status === 401);
  console.log(
    "Keycloak OIDC, virtual WebAuthn, read-only admin and session revocation passed",
  );
}

async function check() {
  const panelURL = labURL(process.env.HC_PANEL_DB, "hc_panel");
  labURL(process.env.HC_SYNC_DB, "hc_sync", panelURL.port);
  await ready();
  const pool = new Pool({ connectionString: process.env.HC_PANEL_DB });
  const sync = new Pool({ connectionString: process.env.HC_SYNC_DB });
  try {
    await verifyLab(pool, process.env.HC_LAB_NONCE, "hc_panel");
    await verifyLab(sync, process.env.HC_LAB_NONCE, "hc_sync");
    const browser = await localBrowser();
    try {
      await lifecycle(browser, pool, sync);
    } finally {
      await browser.close();
    }
  } finally {
    await Promise.all([pool.end(), sync.end()]);
  }
}
// Browser exceptions can contain a callback URL or a test secret.
await check().catch((error) => {
  console.error(
    "Keycloak rehearsal failed",
    error.name,
    [
      "Expected a disposable lab connection",
      "Unexpected lab connection",
      "Missing disposable lab",
      "Unexpected lab instance",
      "Expected a fresh WebAuthn assertion",
      "Local realm unavailable",
    ].includes(error.message)
      ? error.message
      : "Check fixture step",
    error.stack
      ?.split("\n")
      .find(
        (line) =>
          line.startsWith("    at ") && line.includes("/keycloak/check.mjs:"),
      )
      ?.match(/check.mjs:\d+/)?.[0] ?? "startup",
  );
  process.exitCode = 1;
});
