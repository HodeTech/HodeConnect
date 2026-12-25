// Offline fixture rehearsal. No registry path, database or provider access.
import {
  closeSync,
  constants,
  fstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  readSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { canonicalize } from "json-canonicalize";
import { parse } from "yaml";
import {
  digest,
  registry,
  randomToken,
  scope,
  capabilities,
} from "../dist/src/access/registry.js";
import {
  runtimeContractDigest,
  submission,
  validCapabilities,
} from "../dist/src/api/openapi.js";
import { engineRevision } from "../dist/src/messages/engine.js";
import { artifacts } from "../dist/src/messages/catalog.js";
import { render } from "../dist/src/messages/render.js";
import { decode } from "../dist/src/shared/json.js";

const candidate = "hodetech/uptimefinch/notifier/development";
// Reviewed with the tool, independently of the input directory. The trusted
// tool itself still needs separate custody for a real recovery.
const referenceDigest =
  "293a0cb0e5de2d6e1259549c668bdaf90934cae4aa23c5cbc3fca21da16487dd";
const archiveLimit = 512 * 1024;
let stage = "arguments";
const hash = (value) => digest(canonicalize(value));
function requireCondition(condition) {
  if (!condition) throw new Error("Catalog evidence mismatch");
}

function validate(profile) {
  requireCondition(!Object.hasOwn(profile, "credentials"));
  const [app] = registry([
    {
      ...profile,
      credentials: [
        {
          sha256: digest(randomToken()),
          expiresAt: "2030-01-01T00:00:00Z",
          scopes: ["messages.write"],
        },
      ],
    },
  ]);
  requireCondition(
    scope(app) === candidate &&
      app.route.type === "sink" &&
      app.from.alerts === "alerts@uptimefinch.example.org",
  );
  return app;
}

function evidence(profile) {
  const app = validate(profile);
  const caps = capabilities({ app, key: app.credentials[0] });
  const [grant] = caps.templates;
  requireCondition(
    app.enabled &&
      validCapabilities(caps) &&
      caps.templates.length === 1 &&
      grant.sender === "alerts" &&
      grant.key === "monitor-change" &&
      grant.version === 1 &&
      !grant.schedule &&
      !grant.replyProfiles.length &&
      grant.locales.join(",") === "en-US,tr-TR",
  );
  const outputs = {};
  const example = decode(readFileSync("contracts/examples/incident.json"));
  for (const locale of grant.locales) {
    for (const state of ["degraded", "down", "recovered"]) {
      example.template.locale = locale;
      example.template.variables.state = state;
      const { subject, text, html } = render(app, submission(example), "local");
      outputs[locale + "/" + state] = hash({ subject, text, html });
    }
  }
  const spec = parse(readFileSync("contracts/openapi.yaml", "utf8"));
  return {
    scope: candidate,
    generation: app.catalog.generation,
    profileDigest: hash(profile),
    openapiDigest: hash(spec),
    schemaDigest: hash(spec.components.schemas),
    engineRevision,
    artifacts: artifacts(app.catalog),
    outputs,
  };
}

function write(name, value) {
  stage = "output";
  const bytes = Buffer.from(canonicalize(value) + "\n");
  requireCondition(bytes.length <= archiveLimit);
  mkdirSync(".local", { recursive: true, mode: 0o700 });
  const file = join(mkdtempSync(resolve(".local/catalog-release-")), name);
  writeFileSync(file, bytes, { mode: 0o600, flag: "wx" });
  console.log(file);
}

function readArchive(path) {
  stage = "archive input";
  requireCondition(Boolean(constants.O_NOFOLLOW));
  const fd = openSync(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const file = fstatSync(fd);
    requireCondition(file.isFile() && file.size <= archiveLimit);
    const data = Buffer.alloc(file.size + 1);
    let n = 0;
    while (n < data.length) {
      const got = readSync(fd, data, n, data.length - n, null);
      if (!got) break;
      n += got;
    }
    requireCondition(n === file.size);
    return decode(data.subarray(0, n));
  } finally {
    closeSync(fd);
  }
}

function reference() {
  stage = "reference or OpenAPI";
  const lock = decode(readFileSync("contracts/catalog/uptimefinch.lock.json"));
  requireCondition(
    hash(lock) === referenceDigest &&
      lock.openapiDigest === runtimeContractDigest,
  );
  return lock;
}

function main([mode, path, generation, ...extra]) {
  requireCondition(!extra.length);
  if (mode === "--help" && path === undefined) {
    console.log(
      "catalog-release.mjs inspect | archive | restore FILE GENERATION",
    );
    return;
  }
  // Never read the current profile on restore. Trust the reviewed lock from
  // the separate build, never hashes supplied by an archive.
  if (mode === "restore") {
    const lock = reference();
    const archive = readArchive(path);
    stage = "archive evidence";
    requireCondition(
      hash(archive) === hash({ profile: archive.profile, manifest: lock }) &&
        hash(archive.profile) === lock.profileDigest &&
        hash(evidence(archive.profile)) === hash(lock),
    );
    stage = "generation";
    const current = Number(generation);
    requireCondition(
      /^[1-9]\d{0,9}$/.test(generation) &&
        current >= lock.generation &&
        // Leave room for both the disabled generation and a separate approval.
        current + 2 <= 2147483647,
    );
    const profile = archive.profile;
    profile.catalog.generation = current + 1;
    // Restoring content never grants permission. Reconcile separately.
    profile.enabled = false;
    profile.catalog.grants = [];
    validate(profile);
    write("disabled.json", profile);
    return;
  }
  requireCondition(
    path === undefined && (mode === "archive" || mode === "inspect"),
  );
  stage = "fixture";
  const examples = decode(readFileSync("contracts/catalog/examples.json"));
  const profiles = examples.filter((p) => scope(p) === candidate);
  requireCondition(profiles.length === 1);
  const [profile] = profiles;
  const manifest = evidence(profile);
  if (mode === "inspect") {
    console.log(JSON.stringify(manifest, null, 2));
    return;
  }
  const lock = reference();
  stage = "profile or output mismatch";
  requireCondition(hash(lock) === hash(manifest));
  write("archive.json", { profile, manifest });
}

try {
  main(process.argv.slice(2));
} catch {
  console.error("Local catalog release refused at", stage);
  process.exitCode = 1;
}
