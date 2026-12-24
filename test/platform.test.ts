import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import {
  bind,
  isolate,
  permitted,
  validatePlan,
  fingerprint,
  staffRole,
} from "../src/platform/plan.js";
import { scope, type App } from "../src/access/registry.js";
const apps: App[] = JSON.parse(
  readFileSync("contracts/catalog/examples.json", "utf8"),
).map((app: App, i: number) => ({
  ...app,
  credentials: [
    {
      sha256: fingerprint(i),
      scopes: ["messages.write"],
      expiresAt: "2099-01-01T00:00:00Z",
    },
  ],
}));
const p = validatePlan({
  environment: "development",
  version: 1,
  project: "123",
  domain: "dev.example.org",
  issuer: "https://login.dev.example.org/realms/dev",
  client: "dev",
  acr: "hc-webauthn",
  region: "hel1",
  trustRoot: "a".repeat(64),
  scopes: apps.map(scope),
  registry: fingerprint(apps),
  route: "sink",
  monitor: "observe.dev.example.org",
  database: "dev",
  secretsVersion: 1,
  generation: randomUUID(),
  schema: { service: 10, staff: 1 },
  image: "b".repeat(64),
});
test("M4c-02 binds installation, secret rotation, registry and artifact independently", () => {
  const node = {
    environment: p.environment,
    project: p.project,
    database: p.database,
    plan: fingerprint(p),
    image: p.image,
    secretsVersion: 1,
    trustRoot: p.trustRoot,
  };
  assert.throws(() =>
    bind(
      p,
      node,
      apps.map((a) => ({ ...a, credentials: [] })),
    ),
  );
  assert.throws(() =>
    isolate([p, { ...p, generation: p.generation.toUpperCase() }]),
  );
  assert.equal(permitted("admin", "members", ""), false);
  assert.equal(permitted("editor", "save", "/development"), false);
  assert.deepEqual(bind(p, node, apps), p);
  for (const patch of [
    { extra: 1 },
    { image: p.trustRoot },
    { project: "789" },
    { secretsVersion: 2 },
    { database: "other" },
    { environment: "production" },
    { trustRoot: p.image },
  ])
    assert.throws(() => bind(p, { ...node, ...patch }, apps));
  assert.throws(() => bind(p, node, apps.slice(1)));
  for (const patch of [
    { route: "ses-canary" },
    { scopes: [] },
    { origin: "local" },
    { issuer: "http://example.org" },
    { schema: { service: 9, staff: 1 } },
  ])
    assert.throws(() => validatePlan({ ...p, ...patch }));
  const other = {
    ...p,
    environment: "staging",
    project: "456",
    scopes: ["hodetech/sample/demo/staging"],
    client: "stage",
    issuer: "https://login.stage.example.org/realms/stage",
    trustRoot: "f".repeat(64),
    registry: "c".repeat(64),
    generation: randomUUID(),
    database: "stage",
    domain: "stage.example.org",
    monitor: "observe.stage.example.org",
  };
  assert.equal(isolate([p, other]).length, 2);
  assert.throws(() =>
    isolate([p, { ...other, generation: p.generation.toUpperCase() }]),
  );
  for (const key of [
    "client",
    "issuer",
    "database",
    "registry",
    "trustRoot",
    "project",
    "generation",
    "monitor",
  ] as const)
    assert.throws(() => isolate([p, { ...other, [key]: p[key] }]));
});
test("M4c-01 separates six task surfaces and keeps publishing in development", () => {
  for (const role of staffRole.options) {
    const s = p.scopes[0]!;
    for (const action of ["send", "resume", "grant"])
      assert.equal(permitted(role, action, s), false);
    assert.equal(permitted(role, "decide", s), role === "approver");
    assert.equal(permitted(role, "members", s), role === "admin");
    assert.equal(
      permitted(role, "find", s),
      ["operations", "support"].includes(role),
    );
    assert.equal(
      permitted(role, "report", s),
      ["operations", "finance"].includes(role),
    );
    assert.equal(permitted(role, "pause", s), role === "operations");
    assert.equal(permitted(role, "publish", s), role === "editor");
    assert.equal(permitted(role, "publish", "a/b/c/staging"), false);
  }
});
import { inventory, stateBinding } from "../src/platform/plan.js";
test("M4c-02 daily drift requires a complete budget and full locked refresh", () => {
  const installation = {
    environment: "staging",
    project: "123",
    location: "hel1",
    snapshot: "123",
    network: "10.2.0.0/16",
    owner: "ops",
    monthly_cents: 100,
    ceiling_cents: 110,
    approval_until: "2099-01-01T00:00:00Z",
    sizes: {
      panel: "cx23",
      gateway: "cx23",
      application: "cx23",
      database: "cx33",
    },
  };
  assert.ok(inventory.parse({ installation }));
  for (const patch of [
    { monthly_cents: 111 },
    { secret: "x" },
    { monthly_cents: "100" },
    { approval_until: "2020-01-01T00:00:00Z" },
  ])
    assert.throws(() =>
      inventory.parse({ installation: { ...installation, ...patch } }),
    );
  const env = {
    TF_ENCRYPTION: "fixture",
    HCLOUD_TOKEN: "fixture",
    TF_HTTP_ADDRESS: "https://state.example.org/a",
    TF_HTTP_LOCK_ADDRESS: "https://state.example.org/b",
    TF_HTTP_UNLOCK_ADDRESS: "https://state.example.org/b",
  };
  assert.ok(stateBinding(env));
  for (const patch of [
    { TF_CLI_ARGS_plan: "-refresh=false" },
    { TOFU_CLI_ARGS: "-target=x" },
    { TF_HTTP_ADDRESS: "http://example.org" },
    { TF_HTTP_UNLOCK_ADDRESS: "" },
  ])
    assert.throws(() => stateBinding({ ...env, ...patch }));
});
