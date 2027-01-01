import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { migrations } from "./migrations.mjs";
import { tmpdir } from "node:os";
import { localDocker } from "./trusted-tool.mjs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import assert from "node:assert/strict";
const { file: docker, env } = localDocker();
const buildEnv = {
  HOME: env.HOME,
  PATH: env.PATH,
  HC_RELEASE_PNPM: process.env.HC_RELEASE_PNPM,
  npm_execpath: process.env.npm_execpath,
  GITHUB_ACTIONS: process.env.GITHUB_ACTIONS,
};
const candidate = process.argv[2] === "--platform-candidate";
const dirty = process.argv[2] === "--allow-dirty";
if (candidate) {
  assert.equal(env.DOCKER_DEFAULT_PLATFORM, "linux/amd64");
  process.umask(0o077);
}
const run = (cmd, args) =>
  execFileSync(cmd === "docker" ? docker : cmd, args, {
    argv0: cmd,
    env: cmd === "docker" ? env : buildEnv,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  }).trim();
// The hosted runner's classic store skips timestamp rewriting and its
// integrated Docker 28 exporter cannot combine rewriting with unpacking.
// Export through a new, pinned BuildKit container on the verified local socket.
function buildImage(options) {
  if (!candidate || !process.argv.includes("--isolated"))
    return run("docker", ["build", ...options]);
  const name = "hc-pair-" + randomUUID();
  run("docker", [
    "buildx",
    "create",
    "--driver",
    "docker-container",
    "--name",
    name,
    "--driver-opt",
    "image=moby/buildkit@sha256:806a47f64ca083ba5729962932a9a5221cce2caf09948e20e671161835091f0c",
  ]);
  try {
    run("docker", [
      "buildx",
      "build",
      "--builder",
      name,
      "--platform=linux/amd64",
      ...options,
    ]);
  } finally {
    run("docker", ["buildx", "rm", name]);
  }
}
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
const tag = (candidate ? "hc-pair:" : "hc-local:") + record.artifact;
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
  buildImage([
    // A new BuildKit attestation changes the index on every invocation.
    // Normalize filesystem timestamps as well as the image configuration.
    // The hosted release keeps its normal provenance and GitHub attestation.
    ...(candidate
      ? [
          "--provenance=false",
          "--build-arg",
          "SOURCE_DATE_EPOCH=0",
          "--output=type=docker,rewrite-timestamp=true",
          ...(process.argv.includes("--no-cache") ? ["--no-cache"] : []),
        ]
      : []),
    "-f",
    fileURLToPath(new URL("../infra/delivery/Containerfile", import.meta.url)),
    "--label",
    "org.opencontainers.image.revision=" + record.revision,
    "-t",
    tag,
    dir,
  ]);
  const image = run("docker", ["image", "inspect", tag, "--format", "{{.Id}}"]);
  // The disposable certificate travels over stdin after the build. No secret
  // is present in a build context, command argument or container layer.
  const ephemeral = mkdtempSync(join(tmpdir(), "hc-loopback-"));
  let tls;
  try {
    const key = join(ephemeral, "key.pem");
    const cert = execFileSync(
      "/usr/bin/openssl",
      [
        "req",
        "-newkey",
        "rsa:2048",
        "-nodes",
        "-x509",
        "-days",
        "1",
        "-subj",
        "/CN=localhost",
        "-keyout",
        key,
      ],
      { stdio: ["ignore", "pipe", "pipe"] },
    );
    tls = JSON.stringify({
      hashes: Object.fromEntries(
        Object.entries(files).map(([file, value]) => [
          file,
          createHash("sha256").update(value).digest("hex"),
        ]),
      ),
      cert: cert.toString(),
      key: readFileSync(key, "utf8"),
    });
  } finally {
    rmSync(ephemeral, { recursive: true, force: true });
  }
  execFileSync(
    docker,
    [
      "run",
      "-i",
      "--rm",
      "--network",
      "none",
      "--read-only",
      "--tmpfs",
      "/tmp:rw,noexec,nosuid,nodev,size=2m,mode=1777",
      "--cap-drop=ALL",
      image,
      "--input-type=module",
      "-e",
      readFileSync("scripts/image-smoke.mjs", "utf8"),
      record.artifact,
    ],
    {
      env,
      argv0: "docker",
      input: tls,
      timeout: 60000,
      stdio: ["pipe", "inherit", "inherit"],
    },
  );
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
