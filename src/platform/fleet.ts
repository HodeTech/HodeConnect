import { assertSeparateSenders } from "../access/commercial.js";
import { poolBudget } from "./resources.js";
import { z } from "zod";
import { bind, fingerprint } from "./plan.js";
import { registry, type App } from "../access/registry.js";
import { assertAllocations, profileLimits } from "../access/domains.js";

const port = z.int().min(1024).max(65535);
const wiring = {
  port,
  metrics: z.strictObject({ api: port, worker: port, intake: port.optional() }),
  peer: z
    .string()
    .regex(/^10\.238\.20\.(?:[2-9]|[1-9]\d|1\d\d|2[0-4]\d|25[0-4])$/),
};
const product = z.strictObject({
  plan: z.unknown(),
  registry: z.unknown(),
  ...wiring,
});
// The deployment authority pins the network assignment to a bound plan.
// Neither the product registry nor its plan covers listener ports or VPN peers.
const observation = z.strictObject({ identity: z.unknown(), ...wiring });
export function fleet(raw: unknown, observations: unknown) {
  const inputs = z.array(product).nonempty().parse(raw);
  const actual = z.array(observation).length(inputs.length).parse(observations);
  const used = new Set<string>();
  const reserved = new Map<string, string>();
  const reserve = (host: string, role: string) => {
    if (reserved.has(host) && reserved.get(host) !== role)
      throw new Error("Installation collision: control hostname");
    reserved.set(host, role);
  };
  const capacity = new Map<string, string>();
  const applications: App[] = [];
  const unique = (k: string, x: string | number) => {
    const id = k + "/" + x;
    if (used.has(id)) throw new Error("Installation collision: " + k);
    used.add(id);
  };
  for (const n of [8443, 18443, 18444, 18445, 5432]) unique("port", n);
  function registerCapacity(limits: ReturnType<typeof profileLimits>) {
    for (const policy of Object.values(limits))
      for (const [bucket, values] of Object.entries(
        policy as Record<string, unknown>,
      )) {
        const digest = fingerprint(values);
        if (capacity.has(bucket) && capacity.get(bucket) !== digest)
          throw new Error("Conflicting shared capacity");
        capacity.set(bucket, digest);
      }
  }
  function reserveAgent(app: App) {
    if (app.zoho) {
      unique("agent", app.zoho.agent);
      unique("port", app.zoho.webhookPort);
      unique("credential", app.zoho.sendDigest);
      unique("credential", app.zoho.signatureDigest);
      if (app.zoho.previousSignature)
        unique("credential", app.zoho.previousSignature.digest);
    }
  }
  const entries = inputs
    .map(({ plan, registry: input, ...assignment }, i) => {
      const { identity, ...approved } = actual[i]!;
      const planData = bind(plan, identity, input);
      const { port, peer, metrics } = assignment;
      if (
        planData.route === "management" ||
        planData.scopes.length !== 1 ||
        fingerprint(assignment) !== fingerprint(approved) ||
        (planData.route === "sink") !== (metrics.intake === undefined)
      )
        throw new Error("Invalid product boundary");
      const [app] = registry(input);
      if (!app?.messaging || !app.workload)
        throw new Error("Missing product identity");
      const scope = planData.scopes[0]!;
      const host = "api." + planData.domain;
      if (host.length > 253) throw new Error("Invalid product hostname");
      reserve(planData.domain, "domain");
      reserve(planData.monitor, "monitor");
      reserve(new URL(planData.issuer).hostname, "issuer");
      for (const d of planData.destinations ?? []) reserve(d.domain, "domain");
      for (const n of Object.values(metrics))
        if (n !== undefined) unique("port", n);
      for (const [key, value] of Object.entries({
        scope,
        port,
        host,
        client: planData.client,
        peer,
        generation: planData.generation,
        workload: app.workload,
        registry: planData.registry,
      }))
        unique(key, value);
      reserveAgent(app);
      if (app.nextWorkload) unique("workload", app.nextWorkload);
      for (const k of app.credentials) unique("credential", k.sha256);
      if (app.route.type !== "sink") {
        for (const key of ["queue", "topic", "configurationSet"] as const)
          unique(key, app.route[key]);
      }
      registerCapacity(profileLimits(app));
      applications.push(app);
      return {
        scope,
        peer,
        port,
        metrics,
        host,
        id: "hc_" + fingerprint(scope).slice(0, 20),
        plan: fingerprint(planData),
        environment: planData.environment,
        project: planData.project,
        region: planData.region,
        database: planData.database,
        image: planData.image,
        roles: [
          "api",
          "worker",
          ...(app.route.type === "sink" ? [] : ["intake"]),
        ],
      };
    })
    .sort((a, b) => {
      if (a.scope === b.scope) return 0;
      return a.scope < b.scope ? -1 : 1;
    });
  assertSeparateSenders(applications);
  assertAllocations(applications);
  if (entries.some(({ host }) => reserved.has(host)))
    throw new Error("Installation collision: control hostname");
  for (const k of [
    "project",
    "environment",
    "region",
    "database",
    "image",
  ] as const)
    if (new Set(entries.map((x) => x[k])).size !== 1)
      throw new Error("Independent installations required");
  const acl = entries.flatMap(({ id, peer, host }) => [
    "  acl " + id + "_peer src " + peer,
    "  acl " + id + "_host req.ssl_sni -i " + host,
    "  tcp-request content accept if { req.ssl_hello_type 1 } " +
      id +
      "_peer " +
      id +
      "_host",
  ]);
  const routes = entries.map(
    ({ id }) => "  use_backend " + id + " if " + id + "_peer " + id + "_host",
  );
  const servers = entries.flatMap(({ id, port }) => [
    "backend " + id,
    "  mode tcp",
    "  server local-api 127.0.0.1:" + port + " check",
  ]);
  // Shared by the fixed hc-product WireGuard address and the HAProxy listener.
  const productGateway = "10.238.20.1";
  const tcp = [
    "frontend hc_products",
    "  bind " + productGateway + ":443",
    "  mode tcp",
    "  maxconn 128",
    "  rate-limit sessions 64",
    // Leave half the listener for other VPN peers when sharing a gateway.
    // This protects sockets, independently of any product mail quotas.
    ...(entries.length > 1
      ? [
          "  stick-table type ip size 128 expire 1m store conn_cur,conn_rate(1s)",
          "  tcp-request connection track-sc0 src",
          "  tcp-request connection reject if { sc0_conn_cur gt 64 }",
          "  tcp-request connection reject if { sc0_conn_rate gt 32 }",
        ]
      : []),
    "  tcp-request inspect-delay 3s",
    ...acl,
    "  tcp-request content reject",
    ...routes,
    ...servers,
  ].join("\n");
  const config = {
    connections: poolBudget(entries.flatMap((x) => x.roles)),
    entries,
    tcp,
    dns: entries.map((x) => ({
      name: x.host,
      address: productGateway,
      peer: x.peer,
    })),
  };
  return { revision: fingerprint(config), ...config };
}
