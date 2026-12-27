// Synthetic release shape shared by the offline package and database checks.
import { randomUUID } from "node:crypto";
import { syntheticCapacity } from "../dist/src/access/capacity.js";
import { fingerprint } from "../dist/src/platform/plan.js";

export function productFixture(rootPlan) {
  const address = "alerts@notify." + randomUUID() + ".org";
  const app = {
    organization: "sample",
    project: "project",
    app: "service",
    environment: "production",
    enabled: true,
    workload: fingerprint("peer"),
    capacity: syntheticCapacity,
    sharedSafety: true,
    from: { alerts: address },
    route: {
      type: "ses-production",
      account: "123456789012",
      region: "eu-north-1",
      version: 1,
      queue: "queue",
      topic: "topic",
      configurationSet: "set",
      from: { alerts: address },
    },
    messaging: {
      revision: 1,
      copies: false,
      managed: false,
      schedule: false,
      senders: [
        {
          profile: "service",
          class: "notification",
          address,
          transport: "alerts",
        },
      ],
    },
    credentials: [
      {
        sha256: fingerprint("credential"),
        scopes: ["messages.write"],
        apiVersion: 2,
        expiresAt: "2099-01-01T00:00:00Z",
      },
    ],
  };
  const { onboarding: _onboarding, ...root } = rootPlan;
  const scope = "sample/project/service/production";
  const plan = {
    ...root,
    domain: "service.example.org",
    client: "service",
    generation: randomUUID(),
    scopes: [scope],
    route: "ses-production",
    registry: fingerprint([app]),
  };
  const { environment, project, image, database, trustRoot, secretsVersion } =
    plan;
  const identity = {
    environment,
    project,
    image,
    database,
    trustRoot,
    secretsVersion,
    plan: fingerprint(plan),
  };
  const wiring = {
    port: 3410,
    peer: "10.238.20.6",
    metrics: { api: 4006, worker: 5006, intake: 6006 },
  };
  const products = {
    products: [{ plan, registry: [app], ...wiring }],
    assignments: [{ identity, ...wiring }],
  };
  const network = {
    endpoint: "192.0.2.3",
    publicKey: Buffer.alloc(32, 1).toString("base64"),
    peers: [
      {
        scope,
        peer: wiring.peer,
        address: "198.51.100.2",
        publicKey: Buffer.alloc(32, 2).toString("base64"),
      },
    ],
  };
  return { products, scope, network, plan, wiring, identity };
}
