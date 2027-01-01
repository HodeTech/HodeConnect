// Rehearse the signer's local build and export without approval or host access.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { exportImage } from "../manual.mjs";
import { buildCandidate, verifyBuild } from "./release.mjs";

process.umask(0o077);
const revision = execFileSync("/usr/bin/git", ["rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();
if (process.env.GITHUB_ACTIONS === "true")
  assert.equal(revision, process.env.GITHUB_SHA, "Unexpected CI checkout");
const panel = createHash("sha256")
  .update(readFileSync("staff/index.html"))
  .digest("hex");

function archive(stage) {
  const work = mkdtempSync(join(tmpdir(), "hc-candidate-"));
  try {
    return exportImage(stage, work, panel);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

const isolated = process.argv[2] === "--isolated";
const first = buildCandidate({ isolated });
assert.equal(first.revision, revision);
const digest = archive(first);
const second = buildCandidate({ isolated, noCache: true });
verifyBuild({ ...first, image: first.image.slice("sha256:".length) }, second);
assert.equal(archive(second), digest, "Rebuilt archive does not match");
console.log(JSON.stringify({ ...first, panel, archive: digest }));
