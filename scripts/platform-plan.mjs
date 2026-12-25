import { execFileSync } from "node:child_process";
import { protectedFile } from "../dist/src/access/tls.js";
import { decode } from "../dist/src/shared/json.js";
import {
  isolate,
  fingerprint,
  inventory as schema,
  stateBinding,
} from "../dist/src/platform/plan.js";
import { z } from "zod";
import { existsSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
let temp,
  planning = false;
const read = (path) => decode(protectedFile(path));
try {
  const [node, inventory, ...paths] = process.argv.slice(2);
  const authority = z
    .strictObject({
      environment: z.string(),
      project: z.string(),
      inventory: z.string(),
      plan: z.string(),
      state: z.string(),
    })
    .parse(read(node));
  const plans = isolate(paths.map(read));
  const plan = plans.find((p) => p.environment === authority.environment);
  const raw = schema.parse(read(inventory));
  if (stateBinding(process.env) !== authority.state)
    throw new Error("Invalid platform-plan state");
  const cfg = raw.installation;
  if (
    !plan ||
    "mode" in cfg !== (plan.placement === "single") ||
    ("mode" in cfg &&
      (cfg.product === null) !== (plan.route === "management")) ||
    plan.project !== authority.project ||
    plan.project !== cfg.project ||
    cfg.environment !== plan.environment ||
    cfg.location !== plan.region ||
    authority.plan !== fingerprint(plan) ||
    authority.inventory !== fingerprint(raw)
  )
    throw new Error("Invalid platform-plan state");
  console.log(
    JSON.stringify({
      environment: plan.environment,
      image: plan.image,
      config: authority.plan,
      monthlyCents: cfg.monthly_cents,
    }),
  );
  if (!inventory.startsWith("/") || !inventory.endsWith(".tfvars.json"))
    throw new Error("Invalid platform-plan state");
  temp = mkdtempSync(join(tmpdir(), "hc-drift-"));
  const checked = join(temp, "approved.tfvars.json");
  writeFileSync(checked, JSON.stringify(raw), { mode: 0o600, flag: "wx" });
  const tofu = existsSync("/usr/local/bin/tofu")
    ? "/usr/local/bin/tofu"
    : "/usr/bin/tofu";
  const options = {
    env: {
      PATH: "/usr/local/bin:/usr/bin:/bin",
      HOME: temp,
      TF_WORKSPACE: "default",
      TF_DATA_DIR: join(temp, "data"),
      ...Object.fromEntries(
        [
          "HCLOUD_TOKEN",
          "TF_ENCRYPTION",
          ...[
            "ADDRESS",
            "LOCK_ADDRESS",
            "UNLOCK_ADDRESS",
            "USERNAME",
            "PASSWORD",
            "LOCK_METHOD",
            "UNLOCK_METHOD",
          ].map((k) => "TF_HTTP_" + k),
        ].map((k) => [k, process.env[k]]),
      ),
    },
    stdio: "ignore",
    timeout: 180000,
  };
  execFileSync(
    tofu,
    [
      plan.placement === "single"
        ? "-chdir=infra/single"
        : "-chdir=infra/hetzner",
      "init",
      "-input=false",
      "-reconfigure",
      "-lockfile=readonly",
    ],
    options,
  );
  planning = true;
  execFileSync(
    tofu,
    [
      plan.placement === "single"
        ? "-chdir=infra/single"
        : "-chdir=infra/hetzner",
      "plan",
      "-input=false",
      "-lock=true",
      "-refresh=true",
      "-lock-timeout=15s",
      "-detailed-exitcode",
      "-var-file=" + checked,
    ],
    options,
  );
  console.log("No infrastructure changes");
} catch (error) {
  const drift = planning && error.status === 2 && !error.signal && !error.code;
  console.error(
    drift
      ? "Infrastructure changes require review"
      : "Environment plan unavailable",
  );
  process.exitCode = drift ? 2 : 1;
} finally {
  if (temp) rmSync(temp, { recursive: true, force: true });
}
