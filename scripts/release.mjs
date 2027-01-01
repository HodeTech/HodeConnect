// Local-only build and second-review protocol exercise. No deployment path.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  createHash,
  createPublicKey,
  generateKeyPairSync,
  sign,
  verify,
} from "node:crypto";
import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, sep } from "node:path";
import { canonicalize } from "json-canonicalize";
import { parseAllDocuments } from "yaml";

const sha = (data) => createHash("sha256").update(data).digest("hex");
const git = (...args) =>
  execFileSync("/usr/bin/git", args, {
    encoding: "utf8",
    stdio: "pipe",
  }).trim();
const current = () => ({
  revision: git("rev-parse", "HEAD"),
  clean: git("status", "--porcelain", "--untracked-files=all") === "",
});
const lifetime = 3600000;
const policy = "hodeconnect-local-rehearsal-v1";
let phase = "arguments";
function check(ok) {
  if (!ok) throw new Error("Release evidence rejected");
}

// Signed inventories use identical UTF-16 code unit order in every locale.
function compareIds(left, right) {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

// CI supplies the absolute binary from the verified archive. Locally use
// the pnpm launcher of this script, never a PATH lookup inside the checkout.
function offlineCompiler(root) {
  const supplied = process.env.HC_RELEASE_PNPM || process.env.npm_execpath;
  check(supplied && isAbsolute(supplied));
  const binary = realpathSync(supplied);
  check(
    !binary.startsWith(realpathSync(".") + sep) && lstatSync(binary).isFile(),
  );
  for (const path of [binary, dirname(binary)]) {
    const s = lstatSync(path);
    check([0, process.getuid()].includes(s.uid) && !(s.mode & 0o022));
  }
  const options = {
    cwd: root,
    env: {
      HOME: process.env.HOME,
      XDG_DATA_HOME: process.env.XDG_DATA_HOME,
      PATH: dirname(process.execPath) + ":/usr/bin:/bin",
    },
    stdio: "pipe",
    timeout: 120000,
  };
  const version = execFileSync(binary, ["--version"], options)
    .toString()
    .trim();
  check(
    "pnpm@" + version ===
      JSON.parse(readFileSync(join(root, "package.json"), "utf8"))
        .packageManager,
  );
  execFileSync(
    binary,
    [
      "install",
      "--offline",
      "--ignore-scripts",
      "--frozen-lockfile",
      "--package-import-method=copy",
    ],
    options,
  );
}

// pnpm 12 records its own distribution and the application separately.
function inventory(files) {
  const pkg = JSON.parse(files["package.json"]);
  const documents = parseAllDocuments(files["pnpm-lock.yaml"]);
  check(
    documents.length === 2 &&
      documents.every((d) => !d.errors.length && !d.warnings.length),
  );
  const [tool, app] = documents.map((d) => d.toJS());
  check(
    "pnpm@" + tool.importers["."].packageManagerDependencies.pnpm.version ===
      pkg.packageManager,
  );
  for (const group of ["dependencies", "devDependencies"]) {
    const direct = app.importers["."][group];
    check(Object.keys(direct).length === Object.keys(pkg[group]).length);
    for (const [name, version] of Object.entries(pkg[group])) {
      check(
        direct[name].specifier === version &&
          direct[name].version.split("(")[0] === version &&
          app.packages[name + "@" + version],
      );
    }
  }
  return [tool, app].flatMap((doc, index) =>
    Object.keys(doc.packages)
      .sort(compareIds)
      .map((id) => {
        const integrity = doc.packages[id].resolution.integrity;
        check(/^sha512-[A-Za-z0-9+/]{86}==$/.test(integrity));
        const snapshots = Object.keys(doc.snapshots ?? {})
          .filter((key) => key === id || key.startsWith(id + "("))
          .sort(compareIds);
        return {
          source: index ? "project" : "manager",
          id,
          integrity,
          snapshots,
        };
      }),
  );
}

function examples(files) {
  const [doc] = parseAllDocuments(files["contracts/openapi.yaml"]);
  check(doc && !doc.errors.length);
  const examples =
    doc.toJS().paths["/v1/messages"].post.requestBody.content[
      "application/json"
    ].examples;
  const links = Object.values(examples).map((e) => e.externalValue);
  check(links.length >= 3 && new Set(links).size === links.length);
  return links.map((link) => {
    check(/^\.\/examples\/[a-z0-9-]+\.json$/.test(link));
    return "contracts/" + link.slice(2);
  });
}

const migrations = Array.from(
  { length: 15 },
  (_, i) => `db/${String(i + 1).padStart(3, "0")}.sql`,
);
const panelAssets = [
  "staff/index.html",
  "staff/portal.css",
  "staff/portal.js",
  "staff/shell.js",
  "staff/tasks.js",
  "staff/usage.js",
  "staff/studio.js",
  "staff/applications.js",
  "staff/providers.js",
  "staff/dashboard.js",
  "staff/style.css",
];
const metadata = [
  "package.json",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  "db/roles.sql",
  "db/reports.sql",
  "db/operator.sql",
  "contracts/openapi.yaml",
  "contracts/templates.openapi.yaml",
  "contracts/v2.openapi.json",
  "contracts/notification-vector.json",
  "contracts/staff.openapi.json",
  "db/staff/001.sql",
  "db/staff/002.sql",
  "db/staff/003.sql",
  "db/staff/004.sql",
  "db/staff/roles.sql",
  "db/staff/recover.sql",
  "db/staff/reinstate.sql",
  "contracts/catalog/console.json",
  "contracts/examples/ses-test-route.json",
  "contracts/examples/ses-sandbox-route.json",
  "contracts/examples/ses-observation.json",
  "contracts/catalog/examples.json",
  "contracts/catalog/uptimefinch.lock.json",
];
const platformFiles = [
  "plan",
  "status",
  "trial",
  "portfolio",
  "fleet",
  "resources",
].map((name) => "dist/src/platform/" + name + ".js");
const notificationFiles = [
  "api/batch",
  "shared/batch",
  "notifications/main",
  "notifications/protocol",
  "notifications/relay",
  "notifications/transport",
].map((name) => "dist/src/" + name + ".js");
function manifest(files) {
  check(
    !Object.keys(files).some(
      (name) =>
        name.startsWith("dist/test/") || name === "dist/src/api/library.js",
    ),
  );
  check(
    typeof files["dist/src/api/http.js"] === "string" &&
      typeof files["dist/src/runtime.js"] === "string",
  );
  for (const key of [
    "dist/src/main.js",
    "dist/src/staff/main.js",
    "dist/src/staff/usage.js",
    "dist/src/messaging/submission.js",
    "dist/src/messaging/commercial.js",
    "dist/src/access/commercial.js",
    ...notificationFiles,
    ...platformFiles,
    ...panelAssets,
    ...metadata,
    ...migrations,
    ...examples(files),
  ])
    check(typeof files[key] === "string" && files[key].trim().length > 0);
  assert.deepEqual(
    Object.keys(files)
      .filter((key) => /^db\/\d+\.sql$/.test(key))
      .sort(compareIds),
    migrations,
  );
}

function build(source) {
  phase = "source snapshot";
  mkdirSync(".local", { recursive: true, mode: 0o700 });
  const dir = mkdtempSync(join(tmpdir(), "hc-build-"));
  const output = join(dir, "compile");
  const root = source.clean ? join(dir, "checkout") : ".";
  try {
    if (source.clean) {
      mkdirSync(root);
      const archive = execFileSync(
        "/usr/bin/git",
        [
          "archive",
          "--format=tar",
          source.revision,
          "src",
          "test",
          "scripts/ses",
          "scripts/rollout",
          "scripts/integration",
          "scripts/staff",
          "staff",
          "scripts/explorer",
          "contracts",
          "db",
          "tsconfig.json",
          ...metadata.slice(0, 3),
        ],
        { stdio: "pipe", maxBuffer: 32 * 1024 * 1024 },
      );
      execFileSync("/usr/bin/tar", ["-xf", "-", "-C", root], {
        stdio: "pipe",
        input: archive,
      });
    }
    if (source.clean) {
      phase = "offline compiler installation";
      // Recreate the compiler and declaration tree from locked inputs. Never
      // execute the working checkout's compiler for a release candidate.
      offlineCompiler(root);
    }
    phase = "TypeScript compilation";
    execFileSync(
      process.execPath,
      [
        join(root, "node_modules/typescript/bin/tsc"),
        "-p",
        root,
        "--outDir",
        output,
        "--newLine",
        "lf",
      ],
      { env: { PATH: "/usr/bin:/bin" }, stdio: "pipe", timeout: 120000 },
    );
    const files = {};
    phase = "artifact manifest";
    function add(key, path = join(root, key)) {
      check(lstatSync(path).isFile());
      files[key] = readFileSync(path, "utf8");
    }
    for (const name of readdirSync(join(output, "src"), { recursive: true })) {
      if (name.endsWith(".js"))
        add("dist/src/" + name.split(sep).join("/"), join(output, "src", name));
    }
    for (const name of readdirSync(join(root, "db"))) {
      if (/^\d+\.sql$/.test(name)) add("db/" + name);
    }
    for (const key of panelAssets) add(key);
    for (const name of metadata) add(name);
    for (const file of examples(files)) add(file);
    manifest(files);
    phase = "lock inventory";
    return Buffer.from(canonicalize({ files, inventory: inventory(files) }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const publicBytes = (key) => key.export({ format: "der", type: "spki" });
const fingerprint = (key) => sha(publicBytes(key));
function attest(statement, role, pair) {
  return {
    publicKey: publicBytes(pair.publicKey).toString("base64url"),
    signature: sign(
      null,
      Buffer.from(canonicalize({ role, statement })),
      pair.privateKey,
    ).toString("base64url"),
  };
}

function validate(bytes, proof, expected, now, reference) {
  phase = "policy, revision, digest and time";
  const s = proof.statement;
  check(
    s.policy === policy &&
      s.decision === "synthetic-only" &&
      s.revision === expected.revision &&
      s.clean === expected.clean &&
      s.artifact === expected.artifact &&
      sha(bytes) === s.artifact &&
      Number.isSafeInteger(s.created) &&
      s.created <= now &&
      now < s.created + lifetime &&
      expected.builder !== expected.reviewer,
  );
  for (const role of ["builder", "reviewer"]) {
    phase = role + " signature";
    const entry = proof[role];
    check(
      entry &&
        typeof entry.publicKey === "string" &&
        typeof entry.signature === "string",
    );
    const key = createPublicKey({
      key: Buffer.from(entry.publicKey, "base64url"),
      format: "der",
      type: "spki",
    });
    const signature = Buffer.from(entry.signature, "base64url");
    check(
      key.asymmetricKeyType === "ed25519" &&
        fingerprint(key) === expected[role] &&
        s[role] === expected[role] &&
        publicBytes(key).toString("base64url") === entry.publicKey &&
        signature.toString("base64url") === entry.signature &&
        verify(
          null,
          Buffer.from(canonicalize({ role, statement: s })),
          key,
          signature,
        ),
    );
  }
  phase = "verified manifest";
  const artifact = JSON.parse(bytes);
  manifest(artifact.files);
  phase = "comparison with revision build";
  check(bytes.equals(reference));
  phase = "fixture and inventory checks";
  const { paths, info, webhooks } = JSON.parse(
    artifact.files["contracts/v2.openapi.json"],
  );
  const staffContract = JSON.parse(
    artifact.files["contracts/staff.openapi.json"],
  );
  const capabilities =
    paths["/v2/capabilities"].get.responses[200].content["application/json"]
      .schema.properties;
  check(
    staffContract.components.schemas.Inventory.properties.messaging.properties.senders.items.properties.class.enum.includes(
      "marketing",
    ) &&
      staffContract.components.schemas.Inventory.properties.oneClickOrigins
        .maxItems === 16 &&
      staffContract.paths["/staff/v1/command"].post.responses[423].content[
        "application/json"
      ].example.field === "publication" &&
      capabilities.senders.items.properties.class.enum.includes("marketing") &&
      capabilities.oneClickOrigins.maxItems === 16 &&
      staffContract.components.schemas.ProfileResponse.properties.commercial
        .const === true,
  );
  check(
    info.version === "2.2.0" &&
      staffContract.info.version === "1.7.0" &&
      paths["/v2/extensions"]?.get?.operationId === "extensions" &&
      paths["/v2/submissions/batch"]?.post?.operationId === "batch" &&
      webhooks?.deliveryEvent?.post?.operationId === "receiveNotification" &&
      webhooks.deliveryEvent.head?.operationId === "preflightNotification" &&
      JSON.stringify(
        webhooks.deliveryEvent.post["x-hodeconnect-signature"].vector,
      ) ===
        JSON.stringify(
          JSON.parse(artifact.files["contracts/notification-vector.json"]),
        ),
  );
  check(
    paths["/v2/messages"]?.post &&
      Object.keys(paths).every((path) => path.startsWith("/v2/")),
  );
  for (const file of examples(artifact.files))
    check(JSON.parse(artifact.files[file])?.template?.key);
  check(
    canonicalize(artifact.inventory) ===
      canonicalize(inventory(artifact.files)),
  );
  return artifact.inventory.length;
}

function read(dir) {
  return [
    readFileSync(join(dir, "artifact.json")),
    JSON.parse(readFileSync(join(dir, "proof.json"), "utf8")),
  ];
}

function rehearse(allowDirty) {
  phase = "clean checkout";
  const source = current();
  check(source.clean || (allowDirty && process.env.GITHUB_ACTIONS !== "true"));
  const bytes = build(source);
  phase = "local signing";
  const dir = mkdtempSync(".local/release-");
  const builder = generateKeyPairSync("ed25519"),
    reviewer = generateKeyPairSync("ed25519");
  const expected = {
    ...source,
    artifact: sha(bytes),
    builder: fingerprint(builder.publicKey),
    reviewer: fingerprint(reviewer.publicKey),
  };
  const statement = {
    ...expected,
    policy,
    decision: "synthetic-only",
    created: Date.now(),
    node: process.version,
  };
  const signed = (statement) => ({
    statement,
    builder: attest(statement, "builder", builder),
    reviewer: attest(statement, "reviewer", reviewer),
  });
  const proof = signed(statement);
  const save = (name, data) =>
    writeFileSync(join(dir, name), data, { flag: "wx", mode: 0o400 });
  save("artifact.json", bytes);
  save("proof.json", canonicalize(proof));
  const [stored, record] = read(dir);
  const now = Date.now();
  assert.deepEqual(current(), source);
  const packages = validate(stored, record, expected, now, bytes);
  let rejections = 0;
  const rejected = (...args) => {
    assert.throws(() => validate(...args, bytes));
    rejections++;
  };
  rejected(Buffer.concat([stored, Buffer.from("x")]), record, expected, now);
  rejected(stored, { ...record, reviewer: null }, expected, now);
  rejected(stored, { ...record, reviewer: record.builder }, expected, now);
  rejected(
    stored,
    { ...record, statement: { ...statement, node: "changed" } },
    expected,
    now,
  );
  rejected(stored, record, { ...expected, reviewer: expected.builder }, now);
  rejected(stored, record, { ...expected, revision: "other" }, now);
  rejected(stored, record, expected, now + lifetime);
  rejected(stored, record, expected, statement.created - 1);
  rejected(
    stored,
    signed({ ...statement, decision: "production" }),
    expected,
    now,
  );
  for (const key of [
    ...notificationFiles,
    ...platformFiles,
    "contracts/templates.openapi.yaml",
    "db/004.sql",
    "db/staff/001.sql",
    "db/staff/002.sql",
    "db/staff/003.sql",
    "db/staff/004.sql",
    "staff/portal.js",
    "staff/shell.js",
    "staff/tasks.js",
    "staff/usage.js",
    "staff/studio.js",
    "staff/applications.js",
    "staff/providers.js",
    "staff/dashboard.js",
    "dist/src/staff/main.js",
    "contracts/staff.openapi.json",
    "contracts/v2.openapi.json",
    "contracts/notification-vector.json",
    "dist/src/messaging/submission.js",
    "dist/src/messaging/commercial.js",
    "dist/src/access/commercial.js",
    "dist/src/staff/usage.js",
    "db/010.sql",
    "dist/src/delivery/zoho/send.js",
    "dist/src/delivery/zoho/connection.js",
    "dist/src/staff/providers.js",
    "db/011.sql",
    "db/012.sql",
    "db/013.sql",
    "db/014.sql",
    "db/015.sql",
    "db/reports.sql",
    "dist/src/main.js",
    "dist/src/api/http.js",
    "contracts/catalog/console.json",
    "contracts/examples/ses-test-route.json",
    "contracts/examples/ses-sandbox-route.json",
    "contracts/examples/ses-observation.json",
  ]) {
    const changed = JSON.parse(stored);
    const remove = key.startsWith("db/") || key === "dist/src/staff/usage.js";
    if (remove) delete changed.files[key];
    else changed.files[key] += "\n// changed";
    const altered = Buffer.from(canonicalize(changed));
    const artifact = sha(altered);
    rejected(
      altered,
      signed({ ...statement, artifact }),
      { ...expected, artifact },
      now,
    );
    assert.equal(
      phase,
      remove ? "verified manifest" : "comparison with revision build",
    );
  }
  console.log(
    JSON.stringify({
      policy,
      dir,
      ...expected,
      packages,
      rejections,
      expiresAt: new Date(statement.created + lifetime).toISOString(),
    }),
  );
}

try {
  if (process.argv.length === 3 && process.argv[2] === "--help") {
    console.log(
      "Usage: node scripts/release.mjs rehearse [--allow-dirty] | verify DIR ARTIFACT BUILDER REVIEWER",
    );
    process.exit(0);
  }
  const [action, dir, artifact, builder, reviewer, ...extra] =
    process.argv.slice(2);
  if (
    action === "rehearse" &&
    (dir === undefined || (dir === "--allow-dirty" && artifact === undefined))
  )
    rehearse(dir === "--allow-dirty");
  else {
    check(
      action === "verify" &&
        !extra.length &&
        [artifact, builder, reviewer].every((v) => /^[a-f0-9]{64}$/.test(v)),
    );
    phase = "clean checkout";
    const source = current();
    check(source.clean);
    phase = "reading proof";
    const [bytes, proof] = read(dir);
    const reference = build(source);
    assert.deepEqual(current(), source);
    const packages = validate(
      bytes,
      proof,
      { ...source, artifact, builder, reviewer },
      Date.now(),
      reference,
    );
    console.log(
      JSON.stringify({ policy, packages, artifact, revision: source.revision }),
    );
  }
} catch {
  console.error(`Local release check failed at ${phase}.`);
  process.exitCode = 1;
}
