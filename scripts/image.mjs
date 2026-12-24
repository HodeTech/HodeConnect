import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { migrations } from "./migrations.mjs";
import { dirname, join } from "node:path";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
const dirty = process.argv[2] === "--allow-dirty";
const run = (cmd, args) =>
  execFileSync(cmd, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  }).trim();
const args = [
  "scripts/release.mjs",
  "rehearse",
  ...(dirty ? ["--allow-dirty"] : []),
];
const record = JSON.parse(run(process.execPath, args));
if (!dirty)
  run(process.execPath, [
    "scripts/release.mjs",
    "verify",
    record.dir,
    record.artifact,
    record.builder,
    record.reviewer,
  ]);
const bytes = readFileSync(record.dir + "/artifact.json");
assert.equal(createHash("sha256").update(bytes).digest("hex"), record.artifact);
const { files, inventory } = JSON.parse(bytes);
const { bundle } = migrations((name) => files[name]);
const dir = mkdtempSync(".local/image-");
const tag = "hc-local:" + record.artifact;
try {
  for (const [file, value] of Object.entries(files)) {
    assert.ok(
      /^(?:dist\/src\/|db\/|contracts\/|staff\/|package\.json$|pnpm-(?:lock|workspace)\.yaml$)/.test(
        file,
      ) && !file.includes(".."),
    );
    const path = join(dir, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, value);
  }
  writeFileSync(
    join(dir, "build.json"),
    JSON.stringify({
      revision: record.revision,
      artifact: record.artifact,
      clean: record.clean,
      inventory,
      sql: bundle,
    }),
  );
  run("docker", [
    "build",
    "-f",
    "infra/delivery/Containerfile",
    "--label",
    "org.opencontainers.image.revision=" + record.revision,
    "-t",
    tag,
    dir,
  ]);
  const image = run("docker", ["image", "inspect", tag, "--format", "{{.Id}}"]);
  run("docker", [
    "run",
    "--rm",
    "--network",
    "none",
    "--read-only",
    "--cap-drop=ALL",
    image,
    "--input-type=module",
    "-e",
    `
 import assert from "node:assert/strict"
 import {readFileSync,existsSync} from "node:fs"
 import "./dist/src/staff/service.js"
 import "./dist/src/staff/oidc.js"
 import "./dist/src/api/openapi.js"
 assert.ok(process.getuid()>0&&!existsSync("scripts")&&!existsSync("test"))
 for(const file of ["staff/index.html","staff/portal.js","staff/portal.css","staff/style.css","staff/editor.js","staff/tasks.js","db/staff/001.sql","contracts/staff.openapi.json","dist/src/staff/main.js"])assert.ok(readFileSync(file).length)
 assert.equal(JSON.parse(readFileSync("build.json")).artifact,"${record.artifact}")
 `,
  ]);
  console.log(
    JSON.stringify({
      image,
      sql: bundle,
      artifact: record.artifact,
      revision: record.revision,
      clean: record.clean,
    }),
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
