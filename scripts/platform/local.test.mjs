import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

test("T128 rejects a non-socket endpoint before starting any local lab", () => {
  for (const [command, ...args] of [
    ["bash", "checks/platform.sh"],
    ["bash", "checks/pair-linux.sh"],
    [process.execPath, "scripts/local.mjs", "platform"],
  ]) {
    const result = spawnSync(command, args, {
      env: {
        HOME: process.env.HOME,
        PATH: process.env.PATH,
        DOCKER_HOST: "unix:///dev/null",
      },
      timeout: 10000,
      encoding: "utf8",
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /A local Docker socket is required/);
  }
});
