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
);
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
