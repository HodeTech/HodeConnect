import { join } from "node:path";
import {
  readdirSync,
  existsSync,
  renameSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  chmodSync,
} from "node:fs";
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
import { testMailbox } from "../../dist/src/delivery/routing.js";
import { sesProfile } from "../../dist/src/delivery/ses/profile.js";
import { storeFile } from "./database.mjs";
import { decode } from "../../dist/src/shared/json.js";

const role = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const configuration = z.strictObject({
  application: reviewProfile.omit({ workload: true }),
  bindings: z.strictObject({
    senderRole: role,
    senderTrust: z.string().regex(/^[0-9a-f]{64}$/),
    intakeRole: role,
    stack: role,
    policy: role,
  }),
});
// These per-run directories are private to the local supervisor. An old
// installation with no owner record needs manual inspection, never deletion.
export function sessionFolder(root, prefix) {
  const dir = mkdtempSync(join(root, prefix));
  storeFile(join(dir, "owner.json"), { pid: process.pid });
  return dir;
}
function ensureStopped(dir) {
  const file = join(dir, "owner.json");
  if (!existsSync(file)) throw new Error("Unowned session");
  const { pid } = JSON.parse(protectedFile(file));
  if (!Number.isSafeInteger(pid) || pid < 1)
    throw new Error("Invalid session owner");
  try {
    process.kill(pid, 0);
  } catch (error) {
    if (error.code === "ESRCH") return;
    throw error;
  }
  throw new Error("Active session");
}
export function recoverLocalState(root) {
  for (const item of readdirSync(root, { withFileTypes: true })) {
    if (
      !item.isDirectory() ||
      !/^(session|hc-policy)-[a-zA-Z0-9]{6}$/.test(item.name)
    )
      continue;
    const dir = join(root, item.name);
    ensureStopped(dir);
    const audit = join(dir, "staff-audit");
    if (existsSync(audit))
      renameSync(audit, join(root, "audit-" + randomToken() + ".jsonl"));
    rmSync(dir, { recursive: true });
  }
  for (const name of readdirSync(root).filter((name) =>
    /^audit-[\w-]+\.jsonl$/.test(name),
  )) {
    verifyAudit(join(root, name));
  }
}
function verifyAudit(file) {
  const pending = new Set();
  for (const line of protectedFile(file, 8388608).toString().split("\n")) {
    if (!line) continue;
    const { id, result } = JSON.parse(line);
    if (
      typeof id !== "string" ||
      !["pending", "applied", "denied"].includes(result)
    )
      throw new Error("Invalid audit");
    if (result === "pending") pending.add(id);
    else if (!pending.delete(id)) throw new Error("Unmatched audit");
  }
  if (pending.size) throw new Error("Pending staff change");
}
export function settings(root, env = {}) {
  const file = protectedFile(join(root, "staging.json"), 1048576);
  const pin = digest(file.toString());
  if (protectedFile(join(root, "review.sha256")).toString().trim() !== pin)
    throw new Error("Review required");
  const { application: app, bindings } = configuration.parse(decode(file));
  if (
    app.environment !== "staging" ||
    !app.enabled ||
    !app.sharedSafety ||
    app.route.type !== "ses-sandbox" ||
    app.route.region !== "eu-north-1" ||
    !app.from.alerts ||
    Object.keys(app.from).length !== 1 ||
    !/(^|-)test(-|$)/.test(app.route.queue) ||
    app.support !== undefined ||
    app.accountOrigin !== undefined ||
    app.capacity?.application.second !== 1 ||
    app.capacity.application.day > 200 ||
    app.capacity.application.concurrent !== 1 ||
    app.catalog?.products.length !== 1 ||
    app.catalog.products[0].key !== "monitor-change" ||
    app.catalog.grants.length !== 1 ||
    !app.catalog.grants[0].locales.includes("tr-TR") ||
    bindings.senderRole.toLowerCase() === bindings.intakeRole.toLowerCase()
  )
    throw new Error("Invalid approved mailbox configuration");
  checkedProfile(
    app,
    randomToken(),
    digest("validation"),
    Date.now() + 3600000,
  );
  // Session choices must not change the persistent installation's profile pin.
  if (env.HC_SANDBOX_ADDRESSES !== undefined) {
    bindings.addresses = env.HC_SANDBOX_ADDRESSES.split(",").map((x) =>
      x.trim(),
    );
    if (!bindings.addresses.every(testMailbox))
      throw new Error("Invalid sandbox address selection");
  }
  bindings.domains =
    env.HC_SANDBOX_DOMAINS?.toLowerCase().split(",").filter(Boolean) ?? [];
  bindings.companions = env.HC_SANDBOX_COMPANION_QUEUE
    ? [env.HC_SANDBOX_COMPANION_QUEUE]
    : [];
  return { app, bindings, pin };
}
function checkedProfile(application, token, workload, until) {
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
  if (app.route.type !== "ses-sandbox")
    throw new Error("Expected a test route");
  return { app, profile };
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
  const { app, profile } = checkedProfile(application, token, workload, until);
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
      HC_ALLOW_SES_SANDBOX: "yes",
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
