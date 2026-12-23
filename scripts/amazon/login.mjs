import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { config, awsEnv, awsOptions } from "./aws.mjs";
// Only the human operator starts browser sign-in.
process.umask(0o077);
mkdirSync(config, { mode: 0o700, recursive: true });
process.exitCode =
  spawnSync(
    "aws",
    [process.argv[2] === "logout" ? "logout" : "login", ...awsOptions],
    { stdio: "inherit", env: awsEnv },
  ).status ?? 1;
