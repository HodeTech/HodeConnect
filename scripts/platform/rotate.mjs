// Run in the same isolated mount as one credential broker. No delivery client.
import { execFileSync } from "node:child_process";
import { writeFileSync, renameSync, unlinkSync } from "node:fs";
import { protectedFile } from "../../dist/src/access/tls.js";
import { decode } from "../../dist/src/shared/json.js";
import { sessionPin, approvedSession } from "../../dist/src/delivery/canary.js";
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
function run(role) {
  z.enum(["worker", "intake"]).parse(role);
  const dir = process.env.HC_ROLE_DIR;
  requireState(dir?.startsWith("/") && dir.endsWith("/" + role));
  const read = (name) => decode(protectedFile(dir + "/" + name));
  const live = dir.replace("/hc-broker/", "/hc-live/");
  requireState(/^\/run\/hc-live\/hc_[a-f0-9]{20}\/(worker|intake)$/.test(live));
  const current = (name) => decode(protectedFile(live + "/" + name));
  const review = current("review.json");
  const slot = current("session.json");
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
  const next = read("sessions/" + hash.parse(r.pin));
  const actual = approvedSession(next, r.pin);
  requireState(
    sessionPin(next) === r.pin &&
      +actual.expiration > end &&
      +actual.expiration > Date.now() + 120000 &&
      +actual.expiration <= Date.now() + 3600000,
  );
  review.sessions[role] = r.pin;
  for (const [name, body] of [
    ["session.json", next],
    ["review.json", review],
  ]) {
    const path = live + "/" + name;
    writeFileSync(path + ".next", JSON.stringify(body), {
      mode: 0o400,
      flag: "wx",
    });
    renameSync(path + ".next", path);
  }
  requireState(
    sessionPin(current("session.json")) ===
      current("review.json").sessions[role],
  );
  unlinkSync(dir + "/sessions/" + r.pin);
  console.log(
    JSON.stringify({
      role,
      observed: Date.now(),
      elapsed: Date.now() - start,
      expires: +actual.expiration,
    }),
  );
}
if (import.meta.main)
  try {
    run(process.argv[2]);
  } catch {
    console.error("Role session held. Reconcile local pins before retry.");
    process.exitCode = 1;
  }
