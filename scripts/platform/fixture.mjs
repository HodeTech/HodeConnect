import { randomUUID, generateKeyPairSync, sign } from "node:crypto";
import { canonicalize } from "json-canonicalize";
import { productFixture } from "../product-fixture.mjs";
import { fingerprint } from "../../dist/src/platform/plan.js";
import { productSubnet } from "./vpn.mjs";
import { pin } from "./inventory.mjs";
export function alarmNetwork(pair) {
  const key = (n) => Buffer.alloc(32, n).toString("base64");
  const input = structuredClone(pair);
  input.relay = {
    profile: "alarm-v1",
    host: "hc-pair-alerts.synthetic.workers.dev",
    ipv4: ["1.1.1.1", "1.0.0.1"],
    keys: { a: key(9), b: key(10) },
  };
  for (const side of ["a", "b"]) input[side].users.alarm = 50;
  return input;
}

export function fixture() {
  const { privateKey, publicKey: key } = generateKeyPairSync("ed25519");
  const owner = pin(key);
  const root = {
    version: 1,
    placement: "single",
    environment: "production",
    region: "hel1",
    domain: "panel.example.org",
    project: "42",
    scopes: ["sample/project/management/production"],
    issuer: "https://login.example.org/realms/staff",
    client: "staff",
    acr: "hc-webauthn",
    monitor: "metrics.example.org",
    generation: randomUUID(),
    registry: fingerprint([]),
    image: fingerprint("one"),
    trustRoot: fingerprint("root"),
    secretsVersion: 1,
    route: "management",
    database: "stage",
    schema: { service: 15, staff: 4 },
    onboarding: { second: 1, day: 2, monthlyMicros: 3 },
    solo: {
      ownerId: 7,
      adminSubject: fingerprint("admin"),
      releaseKey: owner,
      recoveryKey: fingerprint("recovery"),
    },
  };
  const release = fingerprint("installed");
  const trust = {
    root,
    owner,
    key,
    release,
    witnessPin: pin(generateKeyPairSync("ed25519").publicKey),
    available: { connections: 28, memoryMiB: 1000, scopes: 2 },
  };
  const signed = (decision) => ({
    decision,
    signature: sign(
      null,
      Buffer.from(canonicalize(decision)),
      privateKey,
    ).toString("base64url"),
  });
  const data = [0, 1].map((i) => {
    const f = structuredClone(productFixture(root));
    const first = f.products.products[0];
    for (const group of ["organization", "project", "provider", "sender"])
      for (const k of ["second", "day", "concurrent", "monthlyMicros"])
        first.registry[0].capacity[group][k] *= 2;
    f.plan.registry = fingerprint(first.registry);
    f.identity.plan = fingerprint(f.plan);
    if (i) {
      const p = f.products.products[0],
        app = p.registry[0];
      app.app = "serviceb";
      app.workload = fingerprint("workload2");
      app.credentials[0].sha256 = fingerprint("credential2");
      for (const k of ["queue", "topic", "configurationSet"])
        app.route[k] += "b";
      f.scope = "sample/project/serviceb/production";
      Object.assign(f.plan, {
        client: "serviceb",
        domain: "serviceb.example.org",
        scopes: [f.scope],
        registry: fingerprint(p.registry),
      });
      Object.assign(f.identity, { plan: fingerprint(f.plan) });
      for (const v of [p, f.products.assignments[0]])
        Object.assign(v, {
          port: 3411,
          peer: productSubnet(7),
          metrics: { api: 4007, worker: 5007, intake: 6007 },
        });
      Object.assign(f.network.peers[0], {
        scope: f.scope,
        peer: p.peer,
        publicKey: Buffer.alloc(32, 4).toString("base64"),
      });
    }
    return f;
  });
  const build = (count, previous, epoch = 1, rotate = false) => {
    const items = structuredClone(data.slice(0, count));
    if (rotate)
      for (const f of items) {
        const product = f.products.products[0];
        const app = product.registry[0];
        app.workload = fingerprint(randomUUID());
        app.credentials[0].sha256 = fingerprint(randomUUID());
        f.network.peers[0].publicKey = Buffer.from(
          fingerprint(randomUUID()),
          "hex",
        ).toString("base64");
        f.plan.registry = fingerprint(product.registry);
        f.identity.plan = fingerprint(f.plan);
      }
    const decision = {
      type: "hc.inventory.1",
      environment: "production",
      release,
      root: fingerprint(root),
      generation: (previous?.decision.generation ?? 0) + 1,
      previous: previous?.digest ?? null,
      operation: randomUUID(),
      issued: Date.now() - 1000,
      until: Date.now() + 300000,
      applications: items.map(({ scope }) => ({
        scope,
        epoch,
        memoryMiB: 500,
        vault: fingerprint({ release, scope, epoch }),
      })),
      products: items.map((x) => x.products.products[0]),
      assignments: items.map((x) => x.products.assignments[0]),
      network: count
        ? { ...data[0].network, peers: items.map((x) => x.network.peers[0]) }
        : null,
    };
    return signed(decision);
  };
  const genesis = build(0);
  trust.genesis = fingerprint(genesis.decision);
  return { trust, build, genesis, signed };
}
