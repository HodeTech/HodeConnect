// Offline fixture rehearsal. No registry path, database or provider access.
import {
  closeSync,
  constants,
  fstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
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
const hash = (value) => digest(canonicalize(value));
function requireCondition(condition) {
  if (!condition) throw Error("Catalog evidence mismatch");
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
  mkdirSync(".local", { recursive: true, mode: 0o700 });
  const file = join(mkdtempSync(resolve(".local/catalog-release-")), name);
  writeFileSync(file, canonicalize(value) + "\n", { mode: 0o600, flag: "wx" });
  console.log(file);
}

function readArchive(path) {
  const fd = openSync(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const file = fstatSync(fd);
    requireCondition(file.isFile() && file.size <= 65536);
    return decode(readFileSync(fd));
  } finally {
    closeSync(fd);
  }
}

function main([mode, path, generation, ...extra]) {
  requireCondition(!extra.length);
  // Never read the current profile on restore. Trust the reviewed lock from
  // the separate build, never hashes supplied by an archive.
  if (mode === "restore") {
    const lock = decode(
      readFileSync("contracts/catalog/uptimefinch.lock.json"),
    );
    const archive = readArchive(path);
    requireCondition(
      lock.openapiDigest === runtimeContractDigest &&
        hash(archive) === hash({ profile: archive.profile, manifest: lock }) &&
        hash(archive.profile) === lock.profileDigest &&
        hash(evidence(archive.profile)) === hash(lock),
    );
    const current = Number(generation);
    requireCondition(
      /^[1-9][0-9]{0,9}$/.test(generation) &&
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
  const examples = decode(readFileSync("contracts/catalog/examples.json"));
  const profiles = examples.filter((p) => scope(p) === candidate);
  requireCondition(profiles.length === 1);
  const [profile] = profiles;
  const manifest = evidence(profile);
  if (mode === "inspect") {
    console.log(JSON.stringify(manifest, null, 2));
    return;
  }
  const lock = decode(readFileSync("contracts/catalog/uptimefinch.lock.json"));
  requireCondition(
    lock.openapiDigest === runtimeContractDigest &&
      hash(lock) === hash(manifest),
  );
  write("archive.json", { profile, manifest });
}

try {
  main(process.argv.slice(2));
} catch {
  console.error(
    "Local catalog release refused. Check the fixture, evidence, archive and generation.",
  );
  process.exitCode = 1;
}
