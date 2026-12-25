import {
  digest,
  randomToken,
  registry,
  scope,
} from "../src/access/registry.js";
import { X509Certificate, sign, generateKeyPairSync } from "node:crypto";
import { canonicalize } from "json-canonicalize";
import { fingerprint } from "../src/platform/plan.js";
import { installBinding, publishBinding } from "../src/access/binding.js";
import { iso } from "../src/messages/model.js";

import assert from "node:assert/strict";
import { dispatch } from "../src/delivery/worker.js";
import { Sink } from "../src/delivery/sink.js";
import {
  platform,
  scoped,
  worker,
  services,
  gate,
  root as lookup,
  material,
} from "./private-fixture.js";
import { certificateStatus, type Work } from "../src/staff/work.js";
import { type TestContext } from "node:test";
import { once } from "node:events";
import { Pool } from "pg";
import { fork } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import {
  readFileSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
  mkdirSync,
  chmodSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { server } from "../src/api/http.js";
import { certificates } from "./tls-fixture.js";
import { createMailClient } from "../scripts/integration/email.js";
import { control, credentialId, certificateId } from "../src/access/control.js";
const token = randomToken();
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
          sha256: digest(token),
          scopes: ["messages.write"],
          expiresAt: iso(Date.now() + 3600000),
        },
      ],
    },
  ])[0]!;
  return {
    app,
    entitlements: () =>
      Promise.resolve({
        live: [{ id: "sample-alerts-1", base: "sample-alerts-1", active: 1 }],
        rights: ["messages.write", "messages.read"],
      }),
  } as unknown as Work;
}
export async function switchRoute(
  t: TestContext,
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
  const rootDir = mkdtempSync(join(tmpdir(), "hc-probe-"));
  let dir = rootDir;
  const db = new Pool({ connectionString: process.env.HC_CONTROL_DB! });
  t.after(async () => {
    rmSync(rootDir, { recursive: true, force: true });
    await db.end();
  });
  certificates(dir);
  const file = (name: string) => readFileSync(join(dir, name));
  app.workload = new X509Certificate(file("client.pem")).fingerprint256
    .replaceAll(":", "")
    .toLowerCase();
  const { write, send, caller, body } = services(app);
  const client = { ...caller, peer: app.workload! };
  await write.ready(app);
  await assert.rejects(write.ready(app, true), /already initialized/);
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
    trust = digest(file("ca.pem").toString());
  const save = (name: string, text: string) =>
    writeFileSync(join(dir, name), text, { mode: 0o600 });
  chmodSync(join(dir, "ca.pem"), 0o600);
  save("registry", JSON.stringify([app]));
  save("issuer.pem", pem(issuer));
  save("root.pem", pem(root));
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
      leaf.generation++;
      const binding = {
        policy,
        leaf,
        signature: signature(issuer, leaf),
        approval: signature(root, policy),
      };
      installBinding(app, binding, pem(root), pem(issuer), 1, trust);
      save("binding.json", JSON.stringify(binding));
      await publishBinding(platform, app);
      await request(5, spec, false);
      await assert.rejects(publishBinding(platform, app), /archived request/);
    }
  }
  await publish(4, "sink");
  await send.ready(app);
  const s = scope(app),
    key = credentialId(caller.key.sha256),
    cert = certificateId(client.peer);
  const op = (action: string, ...args: string[]) =>
    control(db, [app], [action, s, ...args]);
  const valid = certificateStatus(file("client.pem"), cert);
  assert(
    valid && valid.issued < valid.renewAt && valid.renewAt < valid.expires,
  );
  assert.equal(certificateStatus(file("client.pem"), key), null);
  const https = server([app], write, undefined, dir);
  t.after(() => {
    https.close();
    https.closeAllConnections();
  });
  https.listen(0, "127.0.0.1");
  await once(https, "listening");
  const address = https.address();
  assert(address && typeof address !== "string");
  const mail = createMailClient({
    origin: "https://127.0.0.1:" + address.port,
    scope: s,
    token,
    tls: {
      ca: file("ca.pem"),
      cert: file("client.pem"),
      key: file("client-key.pem"),
    },
  });
  await assert.rejects(mail.probe());
  const requestCheck = () => op("probe", "0", "LAB-1", key);
  const race = await Promise.allSettled([requestCheck(), requestCheck()]);
  assert.equal(race.filter((x) => x.status === "fulfilled").length, 1);
  const receipt = await mail.probe();
  const check = (await op("status")).checks[0]!;
  assert.equal(check.id, receipt.receipt);
  assert(check.completed);
  await assert.rejects(write.probe(client, check.id, true));
  await assert.rejects(mail.probe());
  assert.equal(
    (
      await scoped(
        worker,
        app,
        "select from hm_ledger where scope=$1 union all select from hm_message where scope=$1 union all select from hm_event where scope=$1",
        [s],
      )
    ).length,
    0,
  );
  await mail.capabilities();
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
  assert.notEqual(first.id, second.id);
  await mountedProcesses(
    dir,
    (mailPort) =>
      createMailClient({
        origin: "https://127.0.0.1:" + mailPort,
        scope: s,
        token,
        tls: {
          ca: file("ca.pem"),
          cert: file("client.pem"),
          key: file("client-key.pem"),
        },
      }).capabilities(),
    async () =>
      (
        await scoped(
          worker,
          app,
          "select from hm_message where state='delivered'",
        )
      ).length === 2,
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
    reason: "budget",
    retryAfter: 30,
  });
  const revoked = await op("certificate", "0", "LAB-2", cert);
  assert(revoked.peers[0]?.revoked);
  await assert.rejects(mail.capabilities());
  const stopped = await op("stop", revoked.revision, "LAB-3");
  assert(
    stopped.stopped && stopped.paused && stopped.keys.every((k) => k.revoked),
  );
  assert.equal(stopped.latestStop, stopped.revision);
  assert(stopped.peers.every((p) => p.revoked));
  await assert.rejects(write.ready(app), /forbidden/);
  await assert.rejects(op("resume", stopped.revision, "LAB-4"));
  await assert.rejects(services(app).write.describe(client));
  assert.equal(await dispatch(send, app, new Sink()), false);
  await assert.rejects(publishBinding(platform, app), /Stopped identity/);
  // An independent higher trust generation may recover read-only discovery.
  const replacement = structuredClone(app),
    readerToken = randomToken();
  dir = mkdtempSync(join(rootDir, "recovery-"));
  certificates(dir);
  replacement.workload = new X509Certificate(file("client.pem")).fingerprint256
    .replaceAll(":", "")
    .toLowerCase();
  const reader = {
    ...replacement.credentials[0]!,
    scopes: ["messages.read" as const],
    sha256: digest(readerToken),
  };
  replacement.credentials = [reader];
  const spec = {
    name: "Worker",
    purpose: "Alerts",
    team: "Team",
    backup: "Backup",
    keys: ["messages.read"],
    grants: [],
    copies: false,
    second: 1,
    day: 2,
    monthlyMicros: 5000,
    route: "sink",
  };
  const r = await request(7, spec);
  await archive();
  const recover = async (
    mode: string,
    n: number,
    afterStop = stopped.revision,
    ca = trust,
  ) => {
    const policy = {
      scope: s,
      registry: fingerprint(replacement),
      epoch: 2,
      trust: ca,
      afterStop,
      issuer: fingerprint(
        issuer.publicKey
          .export({ type: "spki", format: "der" })
          .toString("base64"),
      ),
      validUntil: iso(now + 600000),
      revision: 8,
      mode,
      proposal: r.digest,
      request: { generation, operation: r.operation, spec },
    };
    const leaf = {
      policy: fingerprint(policy),
      generation: n,
      notBefore: iso(now - 1000),
      expires: iso(now + 300000),
      certificate: replacement.workload,
      credential: reader.sha256,
    };
    installBinding(
      replacement,
      {
        policy,
        leaf,
        signature: signature(issuer, leaf),
        approval: signature(root, policy),
      },
      pem(root),
      pem(issuer),
      2,
      ca,
    );
    await publishBinding(platform, replacement);
  };
  await assert.rejects(recover("check", 5, "1"), /Stale stop/);
  await assert.rejects(recover("active", 5), /Stopped identity/);
  await recover("check", 5);
  await assert.rejects(recover("active", 6), /Unverified recovery/);
  await recover("check", 5);
  assert.equal(await dispatch(send, replacement, new Sink()), false);
  const recovery = server([replacement], write, undefined, dir);
  t.after(() => {
    recovery.close();
    recovery.closeAllConnections();
  });
  recovery.listen(0, "127.0.0.1");
  await once(recovery, "listening");
  const host = recovery.address();
  assert(host && typeof host !== "string");
  const readonly = createMailClient({
    origin: "https://127.0.0.1:" + host.port,
    scope: s,
    token: readerToken,
    tls: {
      ca: file("ca.pem"),
      cert: file("client.pem"),
      key: file("client-key.pem"),
    },
  });
  await readonly.capabilities();
  await new Promise((resolve) =>
    setTimeout(resolve, Math.max(0, +check.completed + 5100 - Date.now())),
  );
  await control(
    db,
    [replacement],
    ["probe", s, stopped.revision, "LAB-4", credentialId(reader.sha256)],
  );
  assert.equal((await readonly.probe()).right, "messages.read");
  await assert.rejects(
    recover("active", 6, stopped.revision, digest("other CA")),
    /Unverified recovery/,
  );
  await recover("active", 6);
  await readonly.capabilities();
  await assert.rejects(mail.capabilities());
}

// A real process must reconstruct the signed generation from its restricted mount.
async function mountedProcesses(
  dir: string,
  discover: (port: number) => Promise<unknown>,
  delivered: () => Promise<boolean>,
) {
  const children: { role: string; mount: string }[] = [];
  for (const role of ["api", "worker"] as const) {
    const mount = join(dir, role);
    mkdirSync(mount, { mode: 0o700 });
    for (const name of [
      "ca.pem",
      "issuer.pem",
      "root.pem",
      "binding.json",
      "registry",
      ...(role === "api" ? ["cert.pem", "key.pem"] : []),
    ])
      writeFileSync(join(mount, name), readFileSync(join(dir, name)), {
        mode: 0o600,
      });
    const save = (name: string, text: string) =>
      writeFileSync(join(mount, name), text, { mode: 0o600 });
    save("database", process.env["HC_" + role.toUpperCase() + "_DB"]!);
    save("lookup", lookup.toString("base64url"));
    save(
      "payload.json",
      JSON.stringify({
        current: 1,
        keys: { "1": material.toString("base64url") },
      }),
    );
    children.push({ role, mount });
  }
  const run = ({ role, mount }: (typeof children)[number]) => {
    const child = fork("dist/src/main.js", [], {
      execArgv: [],
      silent: true,
      timeout: 20000,
      env: {
        HC_MODE: role,
        HC_PRIVATE: "yes",
        HC_PORT: "0",
        HC_EPOCH: "1",
        HC_REGISTRY: join(mount, "registry"),
        HC_SECRETS_DIR: mount,
        HC_BINDING_DIR: mount,
        ...(role === "api" ? { HC_API_TLS_DIR: mount } : {}),
      },
    });
    return { child, done: once(child, "exit") };
  };
  const running = children.map(run);
  try {
    const [msg] = await once(running[0]!.child, "message", {
      signal: AbortSignal.timeout(10000),
    });
    assert.equal(msg.event, "listening");
    await discover(msg.port);
    for (let i = 0; i < 100; i++) {
      if (await delivered()) return;
      await delay(80);
    }
    assert.fail("No receipts from the bound worker");
  } finally {
    for (const { child } of running) child.kill("SIGTERM");
    const exits = await Promise.all(running.map(({ done }) => done));
    for (const [code] of exits) assert.equal(code, 0);
  }
}
