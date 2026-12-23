import { join } from "node:path";
import { mkdirSync, readFileSync, rmSync, chmodSync } from "node:fs";
import { X509Certificate } from "node:crypto";
import { z } from "zod";
import { certificates } from "../../dist/scripts/explorer/certificates.js";
import { protectedFile } from "../../dist/src/access/tls.js";
import { mountedVault } from "../../dist/src/access/keys.js";
import {
  registry,
  reviewProfile,
  digest,
  randomToken,
  scope,
} from "../../dist/src/access/registry.js";
import { sesProfile } from "../../dist/src/delivery/ses/profile.js";
import { storeFile } from "./database.mjs";
import { decode } from "../../dist/src/shared/json.js";

const role = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const configuration = z.strictObject({
  application: reviewProfile.omit({ workload: true }),
  bindings: z.strictObject({
    senderRole: role,
    intakeRole: role,
    stack: role,
    policy: role,
  }),
});
export function settings(root) {
  const file = protectedFile(join(root, "staging.json"), 1048576);
  const pin = digest(file.toString());
  if (protectedFile(join(root, "review.sha256")).toString().trim() !== pin)
    throw Error("Review required");
  const { application: app, bindings } = configuration.parse(decode(file));
  if (
    app.environment !== "staging" ||
    !app.enabled ||
    !app.sharedSafety ||
    app.route.type !== "ses-test" ||
    app.route.region !== "eu-north-1" ||
    !app.from.alerts ||
    Object.keys(app.from).length !== 1 ||
    !/(^|-)test(-|$)/.test(app.route.queue) ||
    app.route.allowlist.length !== 1 ||
    !app.capacity ||
    app.capacity.application.second !== 1 ||
    app.capacity.application.day > 10 ||
    app.capacity.application.concurrent !== 1 ||
    app.catalog?.products.length !== 1 ||
    app.catalog.products[0].key !== "monitor-change" ||
    app.catalog.grants.length !== 1 ||
    !app.catalog.grants[0].locales.includes("tr-TR") ||
    bindings.senderRole === bindings.intakeRole
  )
    throw Error("Invalid approved mailbox configuration");
  return { app, bindings, pin };
}
export function runtime(dir, application, db, until) {
  const folder = (name) => {
    const path = join(dir, name);
    mkdirSync(path, { mode: 0o700 });
    return path;
  };
  const tlsDir = folder("tls");
  certificates(tlsDir);
  const read = (name) => readFileSync(join(tlsDir, name));
  const tls = {
    ca: read("ca.pem"),
    key: read("client-key.pem"),
    cert: read("client.pem"),
  };
  for (const name of [
    "client-key.pem",
    "client.pem",
    "ca-key.pem",
    "test.cnf",
    "server.csr",
    "client.csr",
  ])
    rmSync(join(tlsDir, name));
  for (const name of ["ca.pem", "cert.pem", "key.pem"])
    chmodSync(join(tlsDir, name), 0o600);
  const workload = new X509Certificate(tls.cert).fingerprint256
    .replaceAll(":", "")
    .toLowerCase();
  const token = randomToken();
  const [app] = registry([
    {
      ...application,
      workload,
      credentials: [
        {
          sha256: digest(token),
          expiresAt: new Date(until).toISOString(),
          scopes: [
            "messages.write",
            "messages.read",
            "messages.cancel",
            "events.read",
          ],
        },
      ],
    },
  ]);
  const profile = sesProfile(app);
  if (app.route.type !== "ses-test") throw Error("Expected a test route");
  const file = join(dir, "registry.json");
  storeFile(file, [app]);
  const dirs = {};
  for (const [mode, role] of Object.entries({
    api: "hm_api",
    worker: "hm_worker",
    intake: "hm_inbox",
  })) {
    const mount = (dirs[mode] = folder(mode));
    storeFile(join(mount, "database"), db.connection(role));
    if (mode === "intake") {
      const s = scope(app);
      storeFile(join(mount, "intake.json"), {
        [s]: mountedVault(dirs.api).intakeMaterial(s),
      });
    } else {
      storeFile(join(mount, "lookup"), db.lookup);
      storeFile(join(mount, "payload.json"), {
        current: 1,
        keys: { 1: db.payload },
      });
    }
  }
  function env(mode, epoch) {
    return {
      PATH: process.env.PATH,
      HC_MODE: mode,
      HC_PRIVATE: "yes",
      HC_ALLOW_SES_TEST: "yes",
      HC_REGISTRY: file,
      HC_EPOCH: String(epoch),
      HC_SECRETS_DIR: dirs[mode],
      HC_SES_PROFILES: profile,
      ...(mode === "api" ? { HC_API_TLS_DIR: tlsDir, HC_PORT: "3200" } : {}),
      ...(mode === "worker" ? { HC_CONSOLE_DISPATCH: "on-demand" } : {}),
    };
  }
  return { app, tls, profile, token, file, env };
}
