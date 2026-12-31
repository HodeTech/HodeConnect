// A's file installer, independent of the DB publisher. No networking or private signing key.
// Inputs are complete, signed provider bindings from B. Restart with the SAME pair.
import {
  readFileSync,
  openSync,
  fchownSync,
  fchmodSync,
  fsyncSync,
  closeSync,
  writeFileSync,
  renameSync,
  rmSync,
  realpathSync,
  lstatSync,
  constants,
} from "node:fs";
import { execFileSync } from "node:child_process";
import { canonicalize } from "json-canonicalize";
import { randomUUID, createHash } from "node:crypto";
import { protectedFile } from "../../dist/src/access/tls.js";
import { verifyBinding, continuity } from "../../dist/src/access/binding.js";
import { decode } from "../../dist/src/shared/json.js";

import { leaseRoute } from "../../dist/src/messages/render.js";
import { authenticated, history, hash, requireState } from "./inventory.mjs";
import { grant, validateScope } from "./renew.mjs";
import { readTrust } from "./apply.mjs";

export function distribute(before, next, host) {
  const a = before.leaf,
    b = next.leaf;
  requireState(
    before.policy.mode === "active" &&
      next.policy.mode === "active" &&
      continuity(before) === continuity(next) &&
      b.generation === a.generation + 1 &&
      Date.parse(next.policy.provider.observed) >
        Date.parse(before.policy.provider.observed),
  );
  const paths = ["api", "worker"];
  const check = (role) => {
    const digest = host.read(role);
    requireState(digest === before.digest || digest === next.digest);
    return digest;
  };
  paths.forEach(check);
  for (const role of paths) {
    if (check(role) !== next.digest) host.replace(role);
    requireState(check(role) === next.digest);
  }
  return next.digest;
}
function syncFolder(folder) {
  const fd = openSync(folder, constants.O_RDONLY | constants.O_DIRECTORY);
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}
function install(id) {
  requireState(process.getuid() === 0 && /^hc_[a-f0-9]{20}$/.test(id));
  const dir = "/etc/hc/handoff/" + id;
  const { trust, read } = readTrust(dir);
  const d = authenticated(grant, read("approval.json"), trust.key, trust.owner);
  const current = history(read("inventory.json"), trust, d.inventory);
  const entry = current.entries.find((e) => e.id === id);
  const app = validateScope(d, trust, current);
  requireState(
    entry &&
      entry.scope === d.scope &&
      entry.epoch === d.epoch &&
      d.inventory === current.digest &&
      app?.route.type === "ses-production" &&
      leaseRoute(app) === d.route &&
      Date.now() >= d.issued &&
      Date.now() < d.until,
  );
  const text = (name) => protectedFile(dir + "/" + name, 65536, true);
  const ca = createHash("sha256").update(text("ca.pem")).digest("hex");
  requireState(ca === trust.bindingCA);
  const verify = (raw) =>
    verifyBinding(
      app,
      raw,
      text("root.pem").toString(),
      text("issuer.pem").toString(),
      d.epoch,
      ca,
      { expectedRoot: hash.parse(trust.bindingRoot) },
    );
  const original = verify(read("prior-binding.json")),
    raw = read("binding.json"),
    next = verify(raw);
  requireState(
    continuity(next) === d.continuity &&
      Date.parse(next.leaf.expires) <= d.until &&
      Date.parse(next.policy.provider.observed) >= d.issued,
  );
  const target = (role) => {
    const folder = "/etc/hc/instances/" + id + "/" + role + "/binding";
    const s = lstatSync(folder);
    requireState(
      s.isDirectory() &&
        s.uid === 0 &&
        !(s.mode & 0o022) &&
        realpathSync(folder) === folder,
    );
    return folder;
  };
  const uid = Object.fromEntries(
    ["api", "worker"].map((role) => [
      role,
      Number(
        execFileSync("/usr/bin/id", ["-u", role[0] + "-" + id], {
          encoding: "utf8",
          timeout: 1000,
        }).trim(),
      ),
    ]),
  );
  requireState(uid.api > 0 && uid.worker > 0 && uid.worker !== uid.api);
  const observed = distribute(original, next, {
    read(role) {
      const path = target(role) + "/binding.json";
      const owner = lstatSync(path);
      requireState(
        owner.isFile() &&
          owner.nlink === 1 &&
          owner.uid === uid[role] &&
          owner.size > 0 &&
          owner.size <= 65536 &&
          (owner.mode & 0o777) === 0o400,
      );
      const payload = readFileSync(path);
      requireState(payload.length === owner.size);
      return verify(decode(payload)).digest;
    },
    replace(role) {
      requireState(Date.now() < Date.parse(original.leaf.expires));
      const folder = target(role),
        path = folder + "/binding.json";
      const tmp = path + "." + randomUUID();
      try {
        writeFileSync(tmp, canonicalize(raw), {
          mode: 0o600,
          flag: "wx",
          flush: true,
        });
        const prior = lstatSync(path);
        requireState(
          prior.isFile() && prior.nlink === 1 && prior.uid === uid[role],
        );
        const fd = openSync(tmp, constants.O_RDONLY | constants.O_NOFOLLOW);
        try {
          fchmodSync(fd, 0o400);
          fchownSync(fd, prior.uid, prior.gid);
          fsyncSync(fd);
        } finally {
          closeSync(fd);
        }
        requireState(
          Date.now() <
            Math.min(
              d.until,
              Date.parse(next.leaf.expires),
              Date.parse(original.leaf.expires),
            ),
        );
        renameSync(tmp, path);
        syncFolder(folder);
      } finally {
        rmSync(tmp, { force: true });
      }
    },
  });
  console.log(
    "Files verified. Await primary publication and independent process observations.",
    observed,
  );
}
if (import.meta.main)
  try {
    requireState(process.argv.length === 3);
    install(process.argv[2]);
  } catch {
    console.error(
      "Binding handoff held. Keep primary closed and reconcile both copies.",
    );
    process.exitCode = 1;
  }
