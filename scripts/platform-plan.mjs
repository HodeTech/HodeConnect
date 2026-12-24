import { execFileSync } from "node:child_process";
import { protectedFile } from "../dist/src/access/tls.js";
import { decode } from "../dist/src/shared/json.js";
import { isolate, fingerprint } from "../dist/src/platform/plan.js";
import { z } from "zod";
const read = (path) => decode(protectedFile(path));
try {
  const [node, inventory, ...paths] = process.argv.slice(2);
  const authority = z
    .strictObject({
      environment: z.string(),
      project: z.string(),
      inventory: z.string(),
      plan: z.string(),
    })
    .parse(read(node));
  const plans = isolate(paths.map(read));
  const plan = plans.find((p) => p.environment === authority.environment);
  const raw = z
    .strictObject({ installation: z.record(z.string(), z.unknown()) })
    .parse(read(inventory));
  const cfg = raw.installation;
  if (
    !plan ||
    plan.project !== authority.project ||
    plan.project !== cfg.project ||
    cfg.environment !== plan.environment ||
    cfg.location !== plan.region ||
    authority.plan !== fingerprint(plan) ||
    authority.inventory !== fingerprint(raw)
  )
    throw Error();
  console.log(
    JSON.stringify({
      environment: plan.environment,
      image: plan.image,
      config: authority.plan,
      monthlyCents: cfg.monthly_cents,
    }),
  );
  if (
    !inventory.startsWith("/") ||
    !inventory.endsWith(".tfvars.json") ||
    !process.env.TF_ENCRYPTION ||
    !process.env.TF_HTTP_LOCK_ADDRESS ||
    !process.env.TF_HTTP_UNLOCK_ADDRESS ||
    !process.env.HCLOUD_TOKEN
  )
    throw Error();
  execFileSync(
    "tofu",
    [
      "-chdir=infra/hetzner",
      "plan",
      "-input=false",
      "-lock-timeout=15s",
      "-detailed-exitcode",
      "-var-file=" + inventory,
    ],
    { stdio: "ignore" },
  );
  console.log("No infrastructure changes");
} catch (error) {
  const drift = error.status === 2;
  console.error(
    drift
      ? "Infrastructure changes require review"
      : "Environment plan unavailable",
  );
  process.exitCode = drift ? 2 : 1;
}
