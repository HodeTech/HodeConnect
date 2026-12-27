import { test } from "node:test";
import { validAdmins } from "../src/staff/sync.js";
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
  workload: fingerprint("workload" + i),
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
  schema: { service: 15, staff: 4 },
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
  for (const bad of [
    apps.map((a) => ({ ...a, credentials: [] })),
    apps.map((a) => ({ ...a, workload: undefined })),
  ]) {
    const wrong = { ...p, registry: fingerprint(bad) };
    assert.throws(() =>
      bind(wrong, { ...node, plan: fingerprint(wrong) }, bad),
    );
  }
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
    { schema: { service: 9, staff: 4 } },
    { schema: { service: 13, staff: 4 } },
    { schema: { service: 15, staff: 3 } },
    { schema: { service: 15, staff: 1 } },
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
    assert.equal(
      permitted(role, "decide", s),
      ["approver", "admin"].includes(role),
    );
    for (const action of ["stop", "probe", "certificate"])
      assert.equal(
        permitted(role, action, s),
        role === "operations" || role === "admin",
      );
    assert.equal(permitted(role, "members", s), role === "admin");
    assert.equal(permitted(role, "assign", s), role === "admin");
    assert.equal(
      permitted(role, "requestRole", s),
      !["admin", "approver"].includes(role),
    );
    assert.equal(
      permitted(role, "find", s),
      ["admin", "operations", "support"].includes(role),
    );
    assert.equal(
      permitted(role, "report", s),
      ["admin", "operations", "finance"].includes(role),
    );
    assert.equal(
      permitted(role, "pause", s),
      ["admin", "operations"].includes(role),
    );
    assert.equal(
      permitted(role, "publish", s),
      ["admin", "editor"].includes(role),
    );
    assert.equal(permitted(role, "publish", "a/b/c/staging"), false);
  }
});
import { inventory, stateBinding } from "../src/platform/plan.js";
test("M4d-04 | single-node peers use individual addresses outside reserved ranges", () => {
  const installation = {
    mode: "adopt",
    server_id: 123,
    name: "local",
    size: "cx23",
    environment: "production",
    project: "123",
    location: "hel1",
    owner: "ops",
    monthly_cents: 100,
    ceiling_cents: 110,
    approval_until: "2099-01-01T00:00:00Z",
    network: "10.2.0.0/16",
    staff: "192.0.2.1/32",
    admin: "192.0.2.4/32",
    link: "192.0.2.5/32",
    product: "198.51.100.1/32",
    egress: "203.0.113.1/32",
  };
  const permits = (patch: Partial<typeof installation>) =>
    inventory.safeParse({ installation: { ...installation, ...patch } })
      .success;
  assert.equal(permits({}), true);
  assert.equal(permits({ network: "10.238.0.0/16" }), false);
  for (const host of [
    "0.0",
    "10.1",
    "127.0",
    "169.254",
    "172.16",
    "172.31",
    "192.168",
    "100.64",
    "100.127",
    "224.0",
    "239.255",
    "240.1",
    "255.0",
  ]) {
    const value = host + ".0.1/32";
    for (const key of ["staff", "admin", "link", "product", "egress"])
      assert.equal(permits({ [key]: value }), false, value);
  }
  for (const host of ["172.15", "172.32", "100.63", "100.128"])
    assert.equal(permits({ staff: host + ".0.1/32" }), true, host);
  for (const key of ["staff", "admin", "link", "product"]) {
    assert.equal(permits({ [key]: "192.0.2.0/24" }), false);
    assert.equal(permits({ [key]: undefined }), false);
  }
  const closed = { ...installation, product: null };
  assert(inventory.safeParse({ installation: closed }).success);
  assert(
    !inventory.safeParse({
      installation: { ...closed, environment: "staging" },
    }).success,
  );
  assert(
    !inventory.safeParse({ installation: { ...closed, staff: null } }).success,
  );
  assert(
    !inventory.safeParse({ installation: { ...closed, product: undefined } })
      .success,
  );
});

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
  assert.notEqual(
    stateBinding(env),
    stateBinding({ ...env, TF_ENCRYPTION: "changed" }),
  );
  assert.throws(() => stateBinding({ ...env, TF_ENCRYPTION: " " }));
  for (const patch of [
    { TF_CLI_ARGS_plan: "-refresh=false" },
    { TOFU_CLI_ARGS: "-target=x" },
    { TF_HTTP_ADDRESS: "http://example.org" },
    { TF_HTTP_UNLOCK_ADDRESS: "" },
  ])
    assert.throws(() => stateBinding({ ...env, ...patch }));
});
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
test("M4c-02 offline drift CLI separates changes, failure and clean plans", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "hc-plan-"));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  const save = (name: string, data: object) => {
    const path = join(dir, name);
    writeFileSync(path, JSON.stringify(data), { mode: 0o600 });
    return path;
  };
  const env = {
    PATH: dir,
    TF_ENCRYPTION: "fixture",
    HCLOUD_TOKEN: "fixture",
    TF_HTTP_ADDRESS: "https://state.example.org/a",
    TF_HTTP_LOCK_ADDRESS: "https://state.example.org/b",
    TF_HTTP_UNLOCK_ADDRESS: "https://state.example.org/b",
  };
  const cfg = {
    installation: {
      environment: p.environment,
      project: p.project,
      location: p.region,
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
    },
  };
  const args = [
    "scripts/platform-plan.mjs",
    save("node", {
      project: p.project,
      environment: p.environment,
      inventory: fingerprint(cfg),
      plan: fingerprint(p),
      state: stateBinding(env),
    }),
    save("inventory.tfvars.json", cfg),
    save("dev", p),
    save("stage", {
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
    }),
  ];
  // Intercept at the OS boundary so the real runner can pin PATH.
  const stub = join(dir, "tofu.mjs");
  writeFileSync(
    stub,
    `
    import cp from "node:child_process";
    import {syncBuiltinESMExports} from "node:module";
    import assert from "node:assert/strict";
    import fs from "node:fs";
    const {existsSync,realpathSync,lstatSync}=fs;
    const tool="/usr/bin/tofu";
    fs.existsSync=path=>path===tool||existsSync(path);
    fs.realpathSync=Object.assign(path=>path===tool?tool:realpathSync(path),realpathSync);
    fs.lstatSync=path=>path===tool?{isFile:()=>true,uid:0,mode:0o755}:lstatSync(path);
    cp.execFileSync=(command,args,{env})=>{
      assert.ok(["/usr/local/bin/tofu","/usr/bin/tofu"].includes(command));
      assert.equal(env.PATH,"/usr/local/bin:/usr/bin:/bin");
      assert.equal(env.TF_WORKSPACE,"default");
      assert.equal(env.TF_CLI_CONFIG_FILE,undefined);
      assert.equal(env.TF_PLUGIN_CACHE_DIR,undefined);
      assert.equal(env.RESULT,undefined);
      assert.equal(env.HCLOUD_TOKEN,"fixture");
      if(args[1]==="init")return;
      assert.equal(args[1],"plan");
      const status=Number(process.env.RESULT);
      if(status) throw Object.assign(new Error("NEVER_PRINT"),{status});
    };
    syncBuiltinESMExports();
  `,
  );
  for (const result of [0, 1, 2]) {
    const run = spawnSync(process.execPath, ["--import", stub, ...args], {
      env: {
        ...env,
        TF_WORKSPACE: "other",
        TF_CLI_CONFIG_FILE: "other",
        TF_PLUGIN_CACHE_DIR: "other",
        RESULT: String(result),
      },
      encoding: "utf8",
    });
    assert.equal(run.status, result, run.stderr);
    assert.equal(
      run.stdout.includes("No infrastructure changes"),
      result === 0,
    );
    assert.equal(run.stderr.includes("require review"), result === 2);
    assert.doesNotMatch(run.stdout + run.stderr, /NEVER_PRINT/);
  }
});

test("M4d-03 | content permission pins live ID, version and role ceiling", async () => {
  const { inventory, validatePolicy } =
    await import("../src/staff/applications.js");
  const app = apps.find((a) =>
    a.catalog?.grants.some((g) => g.state === "active"),
  )!;
  const base = app.catalog!.grants.find((g) => g.state === "active")!.template;
  const access = {
    live: [{ base, id: base, active: 2 }],
    rights: ["messages.write" as const],
  };
  const inv = inventory(app, access);
  const spec = {
    name: "Service",
    team: "Ops",
    backup: "Data",
    purpose: "Notify",
    grants: [inv.grants[0]!.id],
    keys: access.rights,
    route: "sink" as const,
    copies: false,
    second: 1,
    day: 1,
    monthlyMicros: 1,
  };
  validatePolicy(app, spec, true, access);
  assert.throws(() => validatePolicy(app, spec, true, { ...access, live: [] }));
  assert.throws(() =>
    validatePolicy(app, spec, true, { ...access, rights: [] }),
  );
  access.live[0]!.active = 3;
  assert.throws(() => validatePolicy(app, spec, true, access));
  const missing = {
    ...app,
    capacity: undefined,
    route: { ...app.route, type: "ses-test" },
  } as App;
  assert.equal(inventory(missing, access).tariff, null);
});

test("M4d-12 | a signed management plan binds only an empty single-host production inventory", () => {
  const management = {
    ...p,
    route: "management",
    environment: "production",
    placement: "single",
    scopes: ["owner/project/management/production"],
    registry: fingerprint([]),
    onboarding: { second: 1, day: 100, monthlyMicros: 1000000 },
  };
  const node = {
    environment: management.environment,
    project: p.project,
    database: p.database,
    plan: fingerprint(management),
    image: p.image,
    secretsVersion: p.secretsVersion,
    trustRoot: p.trustRoot,
  };
  assert.deepEqual(bind(management, node, []), management);
  assert.throws(() => bind(management, node, apps));
  assert.throws(() => bind(management, { ...node, plan: p.registry }, []));
  for (const change of [
    { onboarding: undefined },
    { placement: "private" },
    { environment: "staging" },
    { scopes: ["owner/project/app/production"] },
    { registry: p.registry },
    { route: "ses-production" },
    { onboarding: { ...management.onboarding, day: 0 } },
  ])
    assert.throws(() => validatePlan({ ...management, ...change }));
});

test("M4c-03/08 | single owner requires a pinned subject and separate recovery and release keys", () => {
  const issuer = "https://kimlik.hodeconnect.internal/realms/hc";
  const solo = {
    ownerId: 123,
    adminSubject: fingerprint({ issuer, sub: "owner" }),
    releaseKey: fingerprint("release"),
    recoveryKey: fingerprint("recovery"),
  };
  const host = {
    ...p,
    placement: "single",
    route: "management",
    environment: "production",
    registry: fingerprint([]),
    domain: "panel.hodeconnect.internal",
    monitor: "monitor.hodeconnect.internal",
    scopes: ["owner/project/management/production"],
    issuer,
    solo,
    onboarding: { second: 1, day: 100, monthlyMicros: 1000000 },
  };
  const boundary = validatePlan(host);
  assert(validAdmins(boundary, ["owner"]));
  assert(!validAdmins(boundary, ["different"]));
  assert(!validAdmins(boundary, ["owner", "backup"]));
  assert(!validAdmins({ ...boundary, issuer: p.issuer }, ["owner"]));
  const normal = validatePlan({ ...host, solo: undefined });
  assert(!validAdmins(normal, ["owner"]));
  assert(validAdmins(normal, ["owner", "backup"]));
  assert.throws(() =>
    validatePlan({ ...host, solo: { ...solo, recoveryKey: solo.releaseKey } }),
  );
  assert.throws(() =>
    validatePlan({ ...host, solo: { ...solo, releaseKey: p.trustRoot } }),
  );
  assert.throws(() => validatePlan({ ...p, solo }));
});
import { fleet } from "../src/platform/fleet.js";
test("M4e-14 | independent product plans compile to stable private TLS passthrough with strict peer ownership", () => {
  const items = [2, 3, 4].map((i) => {
    const address = "sender@example.org";
    const app = {
      organization: "org",
      project: "demo",
      app: "app-" + i,
      environment: "development",
      enabled: true,
      workload: fingerprint("node" + i),
      from: { alerts: address },
      route: { type: "sink" },
      messaging: {
        revision: 1,
        managed: false,
        copies: false,
        schedule: false,
        senders: [
          {
            profile: "default",
            address,
            class: "notification",
            transport: "alerts",
          },
        ],
      },
      credentials: [
        {
          sha256: fingerprint("key" + i),
          apiVersion: 2,
          scopes: ["messages.write"],
          expiresAt: "2090-01-01T00:00:00Z",
        },
      ],
    };
    const plan = {
      ...p,
      domain: "api-" + i + ".test.internal",
      scopes: ["org/demo/app-" + i + "/development"],
      registry: fingerprint([app]),
      generation: randomUUID(),
      client: "app-" + i,
    };
    return {
      plan,
      registry: [app],
      peer: "10.238.20." + i,
      port: 3100 + i,
      metrics: { api: 9500 + 2 * i, worker: 9501 + 2 * i },
    };
  });
  const observed = items.map(({ plan, peer, port, metrics }) => ({
    peer,
    port,
    metrics,
    identity: {
      environment: p.environment,
      project: p.project,
      database: p.database,
      plan: fingerprint(plan),
      image: p.image,
      secretsVersion: 1,
      trustRoot: p.trustRoot,
    },
  }));
  const result = fleet(items, observed);
  const baseline = readFileSync("infra/host/haproxy.cfg", "utf8");
  const combined = baseline.replace(
    /^# BEGIN product$[\s\S]*?^# END product$/m,
    result.tcp,
  );
  assert.match(combined, /^frontend hc_products$/m);
  assert.doesNotMatch(combined, /^listen application$/m);
  assert.equal(combined.match(/^  bind /gm)?.length, 2);
  // The optional host check parses this exact synthetic configuration.
  assert.match(combined, /tcp-request connection track-sc0 src/);
  if (process.env.HC_FLEET_FIXTURE)
    writeFileSync(process.env.HC_FLEET_FIXTURE, combined, {
      flag: "wx",
      mode: 0o600,
    });
  assert.equal(result.entries.length, 3);
  const { revision, ...config } = result;
  assert.equal(revision, fingerprint(config));
  // A third product must leave the existing assignments intact.
  assert.deepEqual(
    fleet(items.slice(0, 2), observed.slice(0, 2)).entries,
    result.entries.slice(0, 2),
  );
  for (const { peer, host, id, port } of result.entries) {
    assert(result.tcp.includes("acl " + id + "_peer src " + peer + "\n"));
    assert(
      result.tcp.includes("acl " + id + "_host req.ssl_sni -i " + host + "\n"),
    );
    assert(
      result.tcp.includes(
        "use_backend " + id + " if " + id + "_peer " + id + "_host\n",
      ),
    );
    assert(
      result.tcp.includes(
        "backend " +
          id +
          "\n  mode tcp\n  server local-api 127.0.0.1:" +
          port +
          " check",
      ),
    );
  }
  assert.match(result.tcp, /tcp-request content reject/);
  assert.equal(
    result.revision,
    fleet([...items].reverse(), [...observed].reverse()).revision,
  );
  assert.throws(() => fleet(items, [...observed].reverse()));
  assert.throws(() =>
    fleet(
      items,
      observed.map(({ identity }) => identity),
    ),
  );
  // Even free addresses or ports require an independent, matching observation.
  for (const patch of [
    { peer: "10.238.20.250" },
    { port: 3199 },
    { metrics: { api: 9900, worker: 9901 } },
  ]) {
    const changed = [{ ...items[0], ...patch }, ...items.slice(1)];
    assert.throws(() => fleet(changed, observed), /Invalid product boundary/);
    assert.notEqual(
      fleet(changed, [{ ...observed[0], ...patch }, ...observed.slice(1)])
        .revision,
      revision,
    );
  }
  for (const patch of [
    { peer: items[1]!.peer },
    { port: items[1]!.port },
    { port: items[1]!.metrics.worker },
    { metrics: { api: 3102, worker: 9505 } },
    { metrics: { api: 9560, worker: 9560 } },
    { metrics: { api: 9560, worker: 9561, intake: 9562 } },
    { port: 8443 },
    { peer: "10.238.10.2" },
  ])
    assert.throws(() =>
      fleet(
        [{ ...items[0], ...patch }, ...items.slice(1)],
        [{ ...observed[0], ...patch }, ...observed.slice(1)],
      ),
    );
  const conflict = { ...items[1]!.plan, monitor: result.entries[0]!.host };
  assert.throws(
    () =>
      fleet(
        [items[0], { ...items[1], plan: conflict }, items[2]],
        [
          observed[0],
          {
            ...observed[1],
            identity: { ...observed[1]!.identity, plan: fingerprint(conflict) },
          },
          observed[2],
        ],
      ),
    /control hostname/,
  );
});

import { poolBudget } from "../src/platform/resources.js";
import { nextDelay } from "../src/runtime.js";
test("M4f-02 | database budget and dispatch cadence", () => {
  for (const n of [2, 5, 10])
    assert.equal(
      poolBudget(Array(n).fill(["api", "worker", "intake"]).flat()).maximum,
      n * 14,
    );
  const a = {
    route: { type: "ses-production" },
  } as import("../src/access/registry.js").App;
  assert.equal(nextDelay("dispatch", a, true, 1100, 1100), 0);
  assert.equal(nextDelay("dispatch", a, false, 1100, 0), 100);
  assert.equal(nextDelay("dispatch", a, false, 1100, 900), 1100);
  assert.equal(nextDelay("feedback", a, true, 1000, 0), 1000);
});

import { portfolio } from "../src/platform/portfolio.js";
import { assertAllocations } from "../src/access/domains.js";
import { syntheticCapacity } from "../src/access/capacity.js";
test("M4f-03 | staff inventory pins independent products without reusing the directory for runtime identity", () => {
  const solo = {
    ownerId: 1,
    adminSubject: fingerprint("admin"),
    releaseKey: fingerprint("release"),
    recoveryKey: fingerprint("recovery"),
  };
  const common = { ...p, placement: "single", environment: "production", solo };
  const products = [2, 3].map((i) => {
    const address = "mail@notify." + randomUUID() + ".org";
    const app = {
      organization: "org",
      project: "group",
      app: "product-" + i,
      environment: "production",
      workload: fingerprint("node" + i),
      enabled: true,
      capacity: {
        ...syntheticCapacity,
        application: {
          second: 450,
          day: 490000,
          concurrent: 45,
          authSlots: 3,
          monthlyMicros: 450000000,
        },
      },
      sharedSafety: true,
      from: { alerts: address },
      route: {
        type: "ses-production",
        account: "123456789012",
        region: "eu-north-1",
        version: 1,
        topic: "topic-" + i,
        configurationSet: "set-" + i,
        queue: "queue-" + i,
        from: { alerts: address },
      },
      credentials: [
        {
          apiVersion: 2,
          sha256: fingerprint(i),
          scopes: ["messages.write"],
          expiresAt: "2099-01-01T00:00:00Z",
        },
      ],
      messaging: {
        revision: 1,
        copies: false,
        managed: false,
        schedule: false,
        senders: [
          {
            profile: "news",
            class: "notification",
            address,
            transport: "alerts",
          },
        ],
      },
    };
    const plan = {
      ...common,
      route: "ses-production",
      scopes: ["org/group/product-" + i + "/production"],
      destinations: [
        {
          scope: "org/group/product-" + i + "/staging",
          domain: "stage-" + i + ".example.org",
        },
      ],
      client: "product-" + i,
      domain: "product-" + i + ".example.org",
      registry: fingerprint([app]),
      generation: randomUUID(),
    };
    return {
      plan,
      registry: [app],
      port: 3400 + i,
      peer: "10.238.20." + i,
      metrics: { api: 4000 + i, worker: 5000 + i, intake: 6000 + i },
    };
  });
  const assignments = products.map(({ plan, port, peer, metrics }) => ({
    identity: {
      environment: plan.environment,
      project: p.project,
      database: p.database,
      plan: fingerprint(plan),
      image: p.image,
      secretsVersion: 1,
      trustRoot: p.trustRoot,
    },
    port,
    peer,
    metrics,
  }));
  const input = { products, assignments };
  const root = validatePlan({
    ...common,
    route: "management",
    registry: fingerprint([]),
    scopes: ["org/group/management/production"],
    onboarding: { second: 1, day: 50, monthlyMicros: 1 },
    products: fingerprint(input),
  });
  const result = portfolio(root, input);
  assert.equal(result.staff.generation, root.generation);
  assert.equal(result.apps.length, 2);

  // The network and process preflight must enforce the same capacity
  // boundary as the staff installation. Two 500/s slices fit the 1000/s
  // absolute ceiling, but leave no room for the five reserved identity slots.
  const packed = structuredClone(input);
  for (const [i, product] of packed.products.entries()) {
    const slice = product.registry[0]!.capacity.application;
    slice.second = 500;
    slice.authSlots = 0;
    product.plan.registry = fingerprint(product.registry);
    packed.assignments[i]!.identity.plan = fingerprint(product.plan);
  }
  assert.throws(
    () => fleet(packed.products, packed.assignments),
    /Shared capacity allocation exceeded: organization\/second/,
  );
  assert.throws(
    () => portfolio({ ...root, products: fingerprint(packed) }, packed),
    /Shared capacity/,
  );
  assert.throws(
    () =>
      assertAllocations(
        result.apps.map((x) => ({ ...x, capacity: syntheticCapacity })),
      ),
    /Shared capacity/,
  );
  assert.equal(result.staff.scopes.length, 3);
  assert.deepEqual(
    result.staff.destinations,
    products.flatMap(({ plan }) => plan.destinations),
  );
  for (const { plan, port } of products)
    assert.deepEqual(result.targets.get(plan.scopes[0]!), {
      hostname: "127.0.0.1",
      servername: "api." + plan.domain,
      port,
    });
  const altered = structuredClone(input);
  altered.products[0]!.plan.destinations[0]!.domain = root.domain;
  altered.assignments[0]!.identity.plan = fingerprint(
    altered.products[0]!.plan,
  );
  assert.throws(
    () => portfolio({ ...root, products: fingerprint(altered) }, altered),
    /Invalid product destination/,
  );
  assert.throws(() => portfolio({ ...root, products: undefined }, input));
  assert.throws(() => portfolio({ ...root, database: "elsewhere" }, input));
  assert.throws(
    () => portfolio({ ...root, monitor: "db." + root.domain }, input),
    /Invalid management database hostname/,
  );
  assert.throws(
    () => portfolio({ ...root, monitor: products[0]!.plan.domain }, input),
    /Product outside installation/,
  );
  assignments.reverse();
  assert.throws(() => portfolio(root, input));
});
