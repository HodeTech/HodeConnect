// Independent readback of the already staged, root-owned release. The
// installation window limits selection. Restarts can use the selected release.
import { createPublicKey, createHash } from "node:crypto";
import { fingerprint, validatePlan } from "../../dist/src/platform/plan.js";
import { lstatSync, readdirSync } from "node:fs";
import { protectedFile } from "../../dist/src/access/tls.js";
import { decode } from "../../dist/src/shared/json.js";
import { authenticated, requireState } from "./inventory.mjs";
import { release } from "./release-schema.mjs";

export function selected(key, packet, directory, build, panel, plan) {
  const root = validatePlan(plan);
  const d = authenticated(release, packet, key, root.solo.releaseKey);
  requireState(d.plan === fingerprint(root) && d.image === root.image);
  requireState(
    directory === "/opt/hc-runtime/" + d.archive &&
      build.clean === true &&
      build.revision === d.revision &&
      build.artifact === d.artifact &&
      build.sql === d.sql &&
      createHash("sha256").update(panel).digest("hex") === d.panel,
  );
  return d.installation + "." + d.image;
}
function controlled(path, directory = false) {
  const f = lstatSync(path);
  requireState(
    f.uid === 0 &&
      !(f.mode & 0o022) &&
      (directory ? f.isDirectory() : f.isFile()),
  );
}
export function checkTree(path, uid = 0) {
  const f = lstatSync(path);
  requireState(
    f.uid === uid && !(f.mode & 0o022) && (f.isDirectory() || f.isFile()),
  );
  if (f.isDirectory())
    for (const name of readdirSync(path)) checkTree(path + "/" + name, uid);
}
function main() {
  const scope = "/etc/hc/runtime",
    dir = process.cwd();
  for (const path of [
    scope,
    "/opt/hc-runtime",
    dir,
    dir + "/staff",
    dir + "/dist",
    dir + "/dist/src",
  ])
    controlled(path, true);
  for (const file of [
    scope + "/root.json",
    scope + "/owner.pub",
    scope + "/active.json",
    dir + "/build.json",
    dir + "/node",
    dir + "/staff/index.html",
  ])
    controlled(file);
  const read = (file) => protectedFile(file, 4194304, true);
  checkTree(dir + "/dist/src");
  checkTree(dir + "/staff");
  const key = createPublicKey(read(scope + "/owner.pub"));
  console.log(
    selected(
      key,
      decode(read(scope + "/active.json")),
      dir,
      decode(read(dir + "/build.json")),
      read(dir + "/staff/index.html"),
      decode(read(scope + "/root.json")),
    ),
  );
}
if (import.meta.main)
  try {
    main();
  } catch {
    console.error("Selected runtime does not match the installed release.");
    process.exitCode = 1;
  }
