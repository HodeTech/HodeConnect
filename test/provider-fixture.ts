import {
  digest,
  randomToken,
  registry,
  scope,
} from "../src/access/registry.js";
import { sign, generateKeyPairSync } from "node:crypto";
import { canonicalize } from "json-canonicalize";
import { fingerprint } from "../src/platform/plan.js";
import { installBinding, publishBinding } from "../src/access/binding.js";
import { iso } from "../src/messages/model.js";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { dispatch } from "../src/delivery/worker.js";
import { Sink } from "../src/delivery/sink.js";
import { platform, scoped, worker, services, gate } from "./private-fixture.js";
import type { Work } from "../src/staff/work.js";
export function installedWork(subject: string) {
  const data = JSON.parse(
    readFileSync("contracts/catalog/console.json", "utf8"),
  );
  data.catalog.scope = subject;
  for (const x of data.catalog.products) x.owner = subject;
  const app = registry([
    {
      ...data,
      app: "worker",
      workload: digest(randomToken()),
      credentials: [
        {
          sha256: digest(randomToken()),
          scopes: ["messages.write"],
          expiresAt: iso(Date.now() + 3600000),
        },
      ],
    },
  ])[0]!;
  return {
    app,
    entitlements: async () => ({
      live: [{ id: "sample-alerts-1", base: "sample-alerts-1", active: 1 }],
      rights: ["messages.write"],
    }),
  } as unknown as Work;
}
export async function switchRoute(
  work: Work,
  generation: string,
  request: (
    revision: number,
    spec: object,
    submit?: boolean,
  ) => Promise<{ operation: string; digest: string }>,
  archive: () => Promise<unknown>,
) {
  const { app } = work;
  const { write, send, caller, body } = services(app);
  const client = { ...caller, peer: app.workload! };
  await write.ready(app);
  await gate(app);
  const root = generateKeyPairSync("ed25519"),
    issuer = generateKeyPairSync("ed25519");
  const pem = (k: typeof root) =>
    k.publicKey.export({ type: "spki", format: "pem" }).toString();
  const signature = (k: typeof root, value: unknown) =>
    sign(null, Buffer.from(canonicalize(value)), k.privateKey).toString(
      "base64url",
    );
  const now = Date.now(),
    trust = digest("root");
  async function publish(revision: number, route: string) {
    const spec = {
      name: "Worker",
      purpose: "Alerts",
      team: "Team",
      backup: "Backup",
      keys: ["messages.write"],
      grants: ["sample-1/sample-alerts-1/1/en-US/sample-alerts-1/1"],
      copies: false,
      second: 5,
      day: 2,
      monthlyMicros: revision === 7 ? 1 : 1000000,
      route,
    };
    const r = await request(revision - 1, spec);
    const policy = {
      scope: scope(app),
      registry: fingerprint(app),
      epoch: 1,
      trust,
      issuer: fingerprint(
        issuer.publicKey
          .export({ type: "spki", format: "der" })
          .toString("base64"),
      ),
      validUntil: iso(now + 600000),
      revision,
      mode: "active",
      proposal: r.digest,
      request: { generation, operation: r.operation, spec },
    };
    const leaf = {
      policy: fingerprint(policy),
      generation: revision - 3,
      notBefore: iso(now - 1000),
      expires: iso(now + 300000),
      certificate: client.peer,
      credential: client.key.sha256,
    };
    installBinding(
      app,
      {
        policy,
        leaf,
        signature: signature(issuer, leaf),
        approval: signature(root, policy),
      },
      pem(root),
      pem(issuer),
      1,
      trust,
    );
    await assert.rejects(publishBinding(platform, app), /archived request/);
    await archive();
    await publishBinding(platform, app);
    if (revision === 5) {
      await request(5, spec, false);
      leaf.generation++;
      installBinding(
        app,
        {
          policy,
          leaf,
          signature: signature(issuer, leaf),
          approval: signature(root, policy),
        },
        pem(root),
        pem(issuer),
        1,
        trust,
      );
      await publishBinding(platform, app);
    }
  }
  await publish(4, "sink");
  await send.ready(app);
  assert.equal((await write.templates(client)).templates.length, 1);
  const foreign = structuredClone(body);
  foreign.template.locale = "tr-TR";
  await assert.rejects(write.submit(client, foreign, randomToken()), {
    status: 403,
  });
  const id = randomToken(),
    first = await write.submit(client, body, id);
  await publish(5, "sink-secondary");
  assert.deepEqual(await write.submit(client, body, id), first);
  const second = await write.submit(client, body, randomToken());
  for (const message of [first, second])
    assert.equal(
      await dispatch(send, app, new Sink(), undefined, message.id),
      true,
    );
  const rows = await scoped(
    worker,
    app,
    "select state,receipt,policy_revision from hm_message where scope=$1 order by policy_revision",
    [scope(app)],
  );
  assert.deepEqual(
    rows.map((x) => x.state),
    ["delivered", "delivered"],
  );
  assert.match(rows[0].receipt, /^fake_/);
  assert.match(rows[1].receipt, /^other_/);
  await write.submit(client, body, randomToken());
  assert.equal(await dispatch(send, app, new Sink()), false);
  await publish(7, "sink");
  assert.equal((await write.submit(client, body, id)).id, first.id);
  await assert.rejects(write.submit(client, body, randomToken()), {
    status: 503,
  });
}
