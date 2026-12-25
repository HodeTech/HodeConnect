import { spawnSync } from "node:child_process";
import { mkdirSync, chmodSync, lstatSync } from "node:fs";
import { awsBinary, config, awsEnv, awsOptions } from "./aws.mjs";
// Only the human operator starts browser sign-in.
if (!awsBinary) throw new Error("AWS CLI bulunamadı.");
process.umask(0o077);
mkdirSync(config, { mode: 0o700, recursive: true });
if (!lstatSync(config).isDirectory())
  throw new Error("Expected AWS configuration directory");
chmodSync(config, 0o700);
process.exitCode =
  spawnSync(
    awsBinary,
    [process.argv[2] === "logout" ? "logout" : "login", ...awsOptions],
    { stdio: "inherit", env: awsEnv },
  ).status ?? 1;
