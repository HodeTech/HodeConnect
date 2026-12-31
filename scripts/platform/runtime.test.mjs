import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  symlinkSync,
  chmodSync,
  readFileSync,
  mkdtempSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { checkTree, selected } from "./runtime.mjs";
import { demonstration } from "./trial-fixture.mjs";
import { permitFor } from "./supervisor-launch.mjs";

test("T127/T129 runtime selects the already installed owner-approved archive after restart", () => {
  const c = demonstration(),
    panel = Buffer.from("panel");
  const d = {
    ...c.release,
    panel: createHash("sha256").update(panel).digest("hex"),
  };
  const packet = c.signed(d);
  const path = "/opt/hc-runtime/" + d.archive;
  const build = {
    clean: true,
    revision: d.revision,
    artifact: d.artifact,
    sql: d.sql,
  };
  const verify = (b = build, dir = path, index = panel, p = packet) =>
    selected(c.trust.key, p, dir, b, index, c.trust.root);
  assert.throws(() =>
    selected(
      c.trust.key,
      packet,
      path,
      build,
      panel,
      demonstration().trust.root,
    ),
  );
  const pin = verify();
  assert.equal(
    pin,
    permitFor(c.state, c.state.entries[0], "worker", c.now + 5000).runtime,
  );
  for (const field of Object.keys(build))
    assert.throws(() => verify({ ...build, [field]: null }));
  assert.throws(() => verify(build, "/opt/hc-control"));
  assert.throws(() => verify(build, path, Buffer.from("old")));
  assert.throws(() => verify(build, path, panel, demonstration().signed(d)));
});

test("T127 all application units use the checked runtime directory and fixed entry points", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "hc-runtime-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const script = readFileSync("infra/host/runtime.sh", "utf8")
    .replace("$(cat /etc/hc/side)", "a")
    .replace(
      "/usr/bin/node /opt/hc-control/scripts/platform/runtime.mjs",
      'test "$READY" = yes && echo approval',
    );
  writeFileSync(
    join(dir, "node"),
    '#!/bin/sh\nprintf "%s\\n" "$HC_RUNTIME" "$@"\n',
    { mode: 0o700 },
  );
  const run = (args, READY = "yes") =>
    spawnSync("/bin/bash", ["-c", script, "test", ...args], {
      cwd: dir,
      encoding: "utf8",
      env: { READY },
    });
  for (const [unit, role] of Object.entries({
    sync: "keycloak",
    panel: "panel",
    audit: "archive",
    "api@": "api",
    "worker@": "worker",
    "intake@": "intake",
  })) {
    const file = readFileSync("infra/host/hc-" + unit + ".service", "utf8");
    assert.match(file, /^WorkingDirectory=\/opt\/hc-runtime\/current$/m);
    const args = [role, ...(unit.endsWith("@") ? ["%i"] : [])];
    assert.ok(
      file.includes(
        "ExecStart=/bin/bash /opt/hc-control/infra/host/runtime.sh " +
          args.join(" ") +
          "\n",
      ),
    );
    args[1] === "%i" && (args[1] = "hc_" + "a".repeat(20));
    const result = run(args);
    assert.equal(result.status, 0);
    const entry =
      args.length === 1
        ? "dist/src/staff/main.js"
        : "/opt/hc-control/scripts/platform/supervisor-launch.mjs";
    assert.deepEqual(result.stdout.trim().split("\n"), [
      "approval",
      entry,
      ...args,
    ]);
    assert.notEqual(run(args, "no").status, 0);
  }
  assert.notEqual(run(["worker", "invalid"]).status, 0);
  assert.notEqual(run(["unknown"]).status, 0);
});

test("T127 runtime rejects symlink and writable staged code", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "hc-tree-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const source = join(dir, "main.js");
  const check = () => checkTree(dir, process.getuid());
  writeFileSync(source, "// synthetic", { mode: 0o644 });
  check();
  chmodSync(source, 0o664);
  assert.throws(check, /Platform evidence/);
  chmodSync(source, 0o644);
  symlinkSync(source, join(dir, "target"));
  assert.throws(check, /Platform evidence/);
});
