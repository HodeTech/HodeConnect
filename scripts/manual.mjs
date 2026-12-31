// Run from a separately reviewed controller. No GitHub writes or provider credentials.
import { localDocker, trustedTool } from "./trusted-tool.mjs";
import { execFileSync } from "node:child_process";
import { createHash, randomUUID, sign } from "node:crypto";
import {
  closeSync,
  constants,
  copyFileSync,
  existsSync,
  fstatSync,
  lstatSync,
  realpathSync,
  unlinkSync,
  mkdirSync,
  openSync,
  readSync,
  writeFileSync,
} from "node:fs";
import { isAbsolute, join, sep } from "node:path";
import { createInterface } from "node:readline/promises";
import { pathToFileURL } from "node:url";
import { canonicalize } from "json-canonicalize";
import { z } from "zod";
import { protectedFile } from "../dist/src/access/tls.js";
import { portfolio } from "../dist/src/platform/portfolio.js";
import { productNetwork } from "./product-network.mjs";
import { bind, fingerprint } from "../dist/src/platform/plan.js";
import { decode } from "../dist/src/shared/json.js";
import { authorize, bundle, decision, readProducts } from "./deploy.mjs";

const repository = "HodeTech/HodeConnect";
const integer = z.int().positive();
const position = z.strictObject({
  sequence: integer,
  previous: decision.shape.previous,
});
const ci = z.strictObject({
  pullRequest: integer,
  run: integer,
  verification: integer,
  attempt: integer,
});
const stageSchema = z.strictObject({
  image: z.string().regex(/^sha256:[0-9a-f]{64}$/),
  revision: decision.shape.revision,
  artifact: decision.shape.image,
  sql: z.literal(bundle),
  clean: z.literal(true),
});
const create = { mode: 0o600, flag: "wx" };
const text = (dir, name) => protectedFile(join(dir, name)).toString().trim();
const json = (dir, name) => decode(protectedFile(join(dir, name)));
const put = (dir, name, value) =>
  writeFileSync(join(dir, name), canonicalize(value), create);
function requireProof(ok) {
  if (!ok) throw new Error("Manual publication held");
}
function privateDir(path) {
  const s = lstatSync(path);
  requireProof(
    isAbsolute(path) &&
      s.isDirectory() &&
      s.uid === process.getuid() &&
      !(s.mode & 0o077),
  );
}
function separate(...paths) {
  const repo = realpathSync(".") + sep;
  const dirs = paths.map((p) => realpathSync(p) + sep);
  for (const [index, p] of dirs.entries()) {
    requireProof(!p.startsWith(repo) && !repo.startsWith(p));
    for (const other of dirs.slice(index + 1))
      requireProof(!p.startsWith(other) && !other.startsWith(p));
  }
}
let daemon;
function run(tool, args, extra = {}) {
  if (tool === "docker") daemon ??= localDocker();
  return execFileSync(
    tool === "docker" ? daemon.file : trustedTool(tool),
    args,
    {
      argv0: tool,
      env:
        tool === "docker"
          ? daemon.env
          : {
              HOME: process.env.HOME,
              GH_CONFIG_DIR: process.env.GH_CONFIG_DIR,
              GH_TOKEN: process.env.GH_TOKEN,
              PATH: "/usr/bin:/bin:/usr/local/bin:/opt/homebrew/bin",
            },
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 30000,
      maxBuffer: 4194304,
      ...extra,
    },
  );
}
export const github = (path) =>
  decode(
    run("gh", [
      "api",
      "--hostname",
      "github.com",
      "repos/" + repository + "/" + path,
    ]),
  );
export async function checkCI(api, d, solo, pr) {
  // The product controller loads this module while its CLI is awaiting main.
  // Only the signing side reads GitHub. Keep that dependency off the host path.
  const { ownerEvidence, verificationEvidence } = await import("./pull.mjs");
  const merged = await ownerEvidence(api, d, solo, false);
  requireProof(
    merged.number === pr &&
      merged.head?.ref === "development" &&
      merged.head.repo?.full_name === repository &&
      merged.base?.ref === "main" &&
      merged.base.repo?.full_name === repository &&
      decision.shape.revision.safeParse(merged.head.sha).success,
  );
  for (const [id, branch, sha] of [
    [d.run, "development", merged.head.sha],
    [d.verification, "main", d.revision],
  ]) {
    const job = await api("actions/runs/" + id);
    requireProof(
      job.id === id &&
        job.repository?.full_name === repository &&
        job.path === ".github/workflows/verify.yml" &&
        job.event === "push" &&
        job.head_sha === sha &&
        job.head_branch === branch &&
        job.status === "completed" &&
        job.conclusion === "success" &&
        (branch !== "main" || job.run_attempt === d.attempt),
    );
  }
  await verificationEvidence(api, d);
  await verifyMain(api, d);
}
export async function verifyMain(api, d) {
  const tip = decision.shape.revision.parse(
    (await api("branches/main")).commit?.sha,
  );
  if (tip === d.revision) return;
  if (d.type === "hc.platform.release.1" && d.kind === "rollback") {
    // Only a recorded, previously observed image can pass the target ledger
    // check. Require that its reviewed revision is still in main's ancestry.
    const comparison = await api("compare/" + d.revision + "..." + tip);
    requireProof(
      comparison.merge_base_commit?.sha === d.revision &&
        comparison.status === "ahead",
    );
  } else requireProof(false);
}
function inspect(root, work) {
  privateDir(root);
  privateDir(work);
  separate(root, work);
  const plan = bind(
    json(work, "plan"),
    json(root, "machine"),
    json(work, "registry"),
  );
  const stage = stageSchema.parse(json(work, "stage.json"));
  requireProof(
    plan.route === "management" &&
      plan.solo &&
      stage.image === "sha256:" + plan.image,
  );
  const next = position.parse(json(root, "position.json"));
  let product;
  if (plan.products) {
    requireProof(next.previous !== null);
    const data = readProducts(join(work, "products"));
    const group = portfolio(plan, data);
    const network = decode(protectedFile(join(work, "network"), 1048576));
    requireProof(
      fingerprint({ assignments: data.assignments, network }) ===
        text(root, "wiring.sha256"),
    );
    const rendered = productNetwork(group, network);
    product = { data, network, rendered };
  } else
    requireProof(
      next.previous !== plan.image &&
        !existsSync(join(work, "products")) &&
        !existsSync(join(work, "network")),
    );

  return {
    plan,
    stage,
    backup: decision.shape.backup.parse(text(root, "before.snapshot")),
    product,
    ...next,
  };
}
function preflight(archive, pullRequest, product) {
  return {
    mode: product ? "manual-products" : "manual-management",
    ...(product && {
      inventory: fingerprint(product.data),
      network: fingerprint(product.rendered),
    }),
    archive,
    architecture: "linux/amd64",
    pullRequest: integer.parse(pullRequest),
    gate: "success",
    release: "local-owner",
    environment: "production",
    gitHubPublication: false,
    provider: false,
  };
}
export function digest(dir) {
  const fd = openSync(
    join(dir, "app.tar.gz"),
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const s = fstatSync(fd);
    requireProof(
      s.isFile() &&
        s.uid === process.getuid() &&
        !(s.mode & 0o077) &&
        s.size > 0 &&
        s.size <= 512 * 1024 * 1024,
    );
    const hash = createHash("sha256"),
      chunk = Buffer.alloc(65536);
    let total = 0;
    for (;;) {
      const n = readSync(fd, chunk, 0, chunk.length, null);
      if (!n) break;
      total += n;
      requireProof(total <= s.size);
      hash.update(chunk.subarray(0, n));
    }
    requireProof(total === s.size);
    return hash.digest("hex");
  } finally {
    closeSync(fd);
  }
}
// Only export the pinned, smoke-tested image. No checkout, keys or host volumes are mounted.
export function exportImage(stage, work, panel) {
  const s = stageSchema.parse(stage);
  privateDir(work);
  const info = decode(
    run("docker", ["image", "inspect", s.image, "--format", "{{json .}}"]),
  );
  requireProof(
    info.Id === s.image &&
      info.Os === "linux" &&
      info.Architecture === "amd64" &&
      info.Config?.User === "node" &&
      info.Config.Labels?.["org.opencontainers.image.revision"] === s.revision,
  );
  const options = [
    "run",
    "--rm",
    "--pull=never",
    "--platform=linux/amd64",
    "--network=none",
    "--read-only",
    "--cap-drop=ALL",
    "--security-opt=no-new-privileges",
    "--entrypoint",
  ];
  const record = decode(
    run("docker", [...options, "/bin/cat", s.image, "/srv/build.json"]),
  );
  requireProof(
    record.clean === true &&
      record.artifact === s.artifact &&
      record.revision === s.revision &&
      record.sql === s.sql,
  );
  if (panel !== undefined)
    requireProof(
      createHash("sha256")
        .update(
          run("docker", [
            ...options,
            "/bin/cat",
            s.image,
            "/srv/staff/index.html",
          ]),
        )
        .digest("hex") === panel,
    );
  const fd = openSync(join(work, "app.tar.gz"), "wx", 0o600);
  try {
    run(
      "docker",
      [
        ...options,
        "/bin/tar",
        s.image,
        "--sort=name",
        "--mtime=@0",
        "--owner=0",
        "--group=0",
        "-czf",
        "-",
        "-C",
        "/srv",
        ".",
        "-C",
        "/usr/local/bin",
        "node",
      ],
      { stdio: ["ignore", fd, "pipe"], timeout: 180000 },
    );
    return digest(work);
  } catch (error) {
    unlinkSync(join(work, "app.tar.gz"));
    throw error;
  } finally {
    closeSync(fd);
  }
}
export async function prepare(root, work, api = github, pack = exportImage) {
  const { plan, stage, sequence, previous, backup, product } = inspect(
    root,
    work,
  );
  const { pullRequest, ...runs } = ci.parse(json(work, "checks.json"));
  await checkCI(
    api,
    { ...runs, revision: stage.revision },
    plan.solo,
    pullRequest,
  );
  const proof = preflight(pack(stage, work), pullRequest, product);
  const d = decision.parse({
    policy: "hc-owner-v1",
    ...(plan.products && { products: plan.products }),
    kind: "forward",
    operation: randomUUID(),
    sequence,
    previous,
    backup,
    revision: stage.revision,
    image: plan.image,
    plan: fingerprint(plan),
    sql: bundle,
    ...runs,
    stage: fingerprint(stage),
    preflight: fingerprint(proof),
    issued: new Date().toISOString(),
    expires: new Date(Date.now() + 3450000).toISOString(),
  });
  put(work, "preflight.json", proof);
  put(work, "decision", d);
  return d;
}
function review(root, work, remaining = 900000) {
  const { plan, stage, backup, sequence, previous, product } = inspect(
    root,
    work,
  );
  const d = decision.parse(json(work, "decision"));
  const proof = json(work, "preflight.json");
  const expected = preflight(digest(work), proof.pullRequest, product);
  requireProof(
    d.kind === "forward" &&
      d.policy === "hc-owner-v1" &&
      d.products === plan.products &&
      d.sequence === sequence &&
      d.previous === previous &&
      d.backup === backup &&
      d.stage === fingerprint(stage) &&
      d.revision === stage.revision &&
      d.plan === fingerprint(plan) &&
      d.image === plan.image &&
      d.sql === bundle &&
      fingerprint(proof) === fingerprint(expected) &&
      d.preflight === fingerprint(expected) &&
      Date.parse(d.issued) <= Date.now() &&
      Date.parse(d.expires) - Date.parse(d.issued) <= 3600000 &&
      Date.parse(d.expires) - Date.now() > remaining,
  );
  return { d, plan, proof, stage, product };
}
function verified(root, work, remaining) {
  const evidence = review(root, work, remaining);
  const signature = text(work, "owner.signature");
  requireProof(
    signature.length === 86 &&
      Buffer.from(signature, "base64url").toString("base64url") === signature,
  );
  const key = protectedFile(join(root, "owner.key"));
  const trust = (_role, what) => (what === "key" ? key : signature);
  authorize(evidence.plan, evidence.d, trust);
  return { ...evidence, signature, trust };
}
async function approve(root, work, signing) {
  privateDir(signing);
  separate(root, work, signing);
  requireProof(process.stdin.isTTY && process.stdout.isTTY);
  requireProof(!existsSync(join(work, "owner.signature")));
  const { d, plan, proof, product } = review(root, work);
  await checkCI(github, d, plan.solo, proof.pullRequest);
  if (product) {
    console.log(
      "Ürün kurulumu · Gönderim kapalı",
      proof.inventory,
      proof.network,
    );
    for (const client of product.rendered.clients)
      console.log(client.scope, client.address, client.localDns);
  } else console.log("Yalnız yönetim paneli · Ürün API’si ve e-posta kapalı");
  console.log(plan.domain, "PR", proof.pullRequest, "Paket", proof.archive);
  console.log(JSON.stringify(d, null, 2));
  const terminal = createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  try {
    requireProof(
      (await terminal.question(
        product
          ? "Kapalı ürün kurulumunu onaylamak için KUR yazın → "
          : "Bu yayını onaylamak için YAYINLA yazın → ",
      )) === (product ? "KUR" : "YAYINLA"),
    );
  } finally {
    terminal.close();
  }
  requireProof(fingerprint(review(root, work).d) === fingerprint(d));
  const key = run("age", ["--decrypt"], {
    input: protectedFile(join(signing, "owner.age")),
    stdio: ["pipe", "pipe", "inherit"],
    timeout: 120000,
    maxBuffer: 8192,
  });
  try {
    const signature = sign(null, Buffer.from(canonicalize(d)), key).toString(
      "base64url",
    );
    authorize(plan, d, (_role, what) =>
      what === "key" ? protectedFile(join(root, "owner.key")) : signature,
    );
    writeFileSync(join(work, "owner.signature"), signature, create);
  } finally {
    key.fill(0);
  }
}
// The host checks this again against its own pins before handing the same
// decision and trust to deploy(). Only the PostgreSQL ledger consumes it.
function transfer(root, work, remaining) {
  requireProof(
    !existsSync(join(root, "owner.age")) &&
      !existsSync(join(work, "owner.age")),
  );
  const evidence = verified(root, work, remaining);
  requireProof(text(work, "ready") === fingerprint(evidence.d));
  return evidence;
}
export function verifyManual(root, work) {
  const evidence = transfer(root, work);
  const pinned = fingerprint(evidence.d);
  return {
    ...evidence,
    // An observation already took 900 seconds. Recheck every pin and the
    // archive while the same decision is valid, without reserving a second window.
    confirmObservation: () =>
      requireProof(fingerprint(transfer(root, work, 0).d) === pinned),
  };
}
export async function publish(root, work, out, api = github) {
  privateDir(out);
  separate(root, work, out);
  const { d, plan, stage, proof, signature, product } = verified(root, work);
  await checkCI(api, d, plan.solo, proof.pullRequest);
  const release = join(out, String(d.sequence));
  mkdirSync(release, { mode: 0o700 });
  put(release, "plan", plan);
  put(release, "registry", []);
  if (product) {
    put(release, "products", product.data);
    put(release, "network", product.network);
  }
  put(release, "stage.json", stage);
  put(release, "decision", d);
  put(release, "preflight.json", proof);
  writeFileSync(join(release, "owner.signature"), signature, create);
  copyFileSync(
    join(work, "app.tar.gz"),
    join(release, "app.tar.gz"),
    constants.COPYFILE_EXCL,
  );
  requireProof(fingerprint(verified(root, release).d) === fingerprint(d));
  writeFileSync(join(release, "ready"), fingerprint(d), create);
  return release;
}
async function main([mode, root, work, out, ...extra]) {
  process.umask(0o077);
  requireProof(
    !extra.length &&
      ["publish", "approve", "render"].includes(mode) === (out !== undefined),
  );
  switch (mode) {
    case "prepare":
      console.log("İmza bekleniyor", (await prepare(root, work)).operation);
      break;
    case "approve":
      await approve(root, work, out);
      console.log("Karar imzalandı. Henüz yayımlanmadı.");
      break;
    case "publish":
      console.log("Özel aktarım paketi hazır", await publish(root, work, out));
      break;
    case "render": {
      privateDir(out);
      const { product } = verifyManual(root, work);
      requireProof(product);
      put(out, "wiring.json", product.rendered);
      break;
    }
    case "verify":
      console.log("Paket doğrulandı", verifyManual(root, work).d.operation);
      break;
    default:
      throw new Error("Unknown mode");
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main(process.argv.slice(2)).catch(() => {
    console.error(
      "Yayın durdu. Komut, dosya izinleri, sabitlenen kimlik, yedek, CI, karar süresi ve imzayı kontrol edin. Eksik paketi kurmayın.",
    );
    process.exitCode = 1;
  });
