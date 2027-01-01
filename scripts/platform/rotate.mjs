// Run in the same isolated mount as one credential broker. No delivery client.
import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
import { pins, liveSession } from "../../dist/src/delivery/ses/production.js";
import { sesProfile } from "../../dist/src/delivery/ses/profile.js";
import { publishFile } from "./output.mjs";
import { protectedFile } from "../../dist/src/access/tls.js";
import { decode } from "../../dist/src/shared/json.js";
import { fingerprint } from "../../dist/src/platform/plan.js";
import { registry, scope } from "../../dist/src/access/registry.js";
import {
  sessionPin,
  approvedSession,
  registryPin,
} from "../../dist/src/delivery/canary.js";
import { z } from "zod";
import { hash, requireState, serial } from "./inventory.mjs";
export function schedule(start, end, now, runTime) {
  for (const n of [start, end, now, runTime]) serial.parse(n);
  requireState(start <= now && end > now && start < end);
  const deadline = Math.min(
    start + Math.floor(((end - start) * 2) / 3),
    end - Math.max(120000, runTime * 3),
  );
  return {
    due: deadline <= now,
    next: Math.max(now, deadline),
    remaining: end - now,
  };
}
// A timer may renew only the already running role's own reviewed account.
// The broker directory itself is inaccessible inside the service namespace.
export function verifyBroker(id, role, decision, apps, epoch, review) {
  const [app] = registry(apps);
  requireState(app.enabled, "Inactive application");
  pins(app, review, epoch, sesProfile(app));
  requireState(
    apps.length === 1 &&
      app.route.type === "ses-production" &&
      app.environment === "production" &&
      id === "hc_" + fingerprint(scope(app)).slice(0, 20) &&
      decision.account === app.route.account &&
      decision.purpose === role &&
      review.epoch === serial.parse(epoch) &&
      review.registry === registryPin(app) &&
      review.approved?.continuous === true &&
      review.approved?.legacyAccessRetired === true &&
      review.sessions.worker !== review.sessions.intake,
  );
}
function run(role) {
  z.enum(["worker", "intake"]).parse(role);
  const dir = process.env.HC_ROLE_DIR;
  requireState(
    /^\/run\/hc-broker\/hc_[a-f0-9]{20}\/(worker|intake)$/.test(dir) &&
      dir.endsWith("/" + role),
  );
  const id = dir.split("/")[3];
  const root = "/etc/hc/instances/" + id + "/" + role + "/";
  const read = (name) => decode(protectedFile(dir + "/" + name));
  const live = dir.replace("/hc-broker/", "/hc-live/");
  requireState(/^\/run\/hc-live\/hc_[a-f0-9]{20}\/(worker|intake)$/.test(live));
  const { review, session: slot } = liveSession(live + "/");
  verifyBroker(
    id,
    role,
    read("decision"),
    decode(protectedFile(root + "registry", 1048576)),
    decode(protectedFile(root + "scope.json")).epoch,
    review,
  );
  const prior = approvedSession(slot, review.sessions[role]);
  const start = Date.now();
  const end = +prior.expiration;
  if (!schedule(end - 3600000, end, start, 15000).due) return;
  const r = JSON.parse(
    execFileSync(process.execPath, ["scripts/role-session.mjs", role], {
      timeout: 20000,
      encoding: "utf8",
      env: { HC_ROLE_DIR: dir },
    }),
  );
  requireState(r.purpose === role);
  const generated = "sessions/" + hash.parse(r.pin);
  try {
    const next = read(generated);
    const actual = approvedSession(next, r.pin);
    requireState(
      r.pin !== review.sessions[role === "worker" ? "intake" : "worker"] &&
        +prior.expiration > Date.now() &&
        sessionPin(next) === r.pin &&
        +actual.expiration > end &&
        +actual.expiration > Date.now() + 120000 &&
        +actual.expiration <= Date.now() + 3600000,
    );
    review.sessions[role] = r.pin;
    publishFile(
      live + "/session-review.json",
      JSON.stringify({ review, session: next }),
      0o400,
    );
    const stored = liveSession(live + "/");
    requireState(
      sessionPin(stored.session) === r.pin &&
        stored.review.sessions[role] === r.pin,
    );
    console.log(
      JSON.stringify({
        role,
        observed: Date.now(),
        elapsed: Date.now() - start,
        expires: +actual.expiration,
      }),
    );
  } finally {
    rmSync(dir + "/" + generated, { force: true });
  }
}
if (import.meta.main)
  try {
    requireState(process.argv.length === 3);
    run(process.argv[2]);
  } catch {
    console.error("Role session held. Reconcile local pins before retry.");
    process.exitCode = 1;
  }
