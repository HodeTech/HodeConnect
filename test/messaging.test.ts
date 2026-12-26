import { test, after, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { Pool } from "pg";
import {
  digest,
  scope,
  registry,
  randomToken,
} from "../src/access/registry.js";
import { Vault } from "../src/access/vault.js";
import { Store } from "../src/storage/store.js";
import { server } from "../src/api/http.js";
const pool = new Pool({ connectionString: process.env.HC_DB! });
after(() => pool.end());
const vault = new Vault(Buffer.from(process.env.HC_MASTER!, "base64url"));
async function setup(t: TestContext, suffix = "a") {
  const token = randomToken(),
    old = randomToken(),
    editor = randomToken();
  const address = "mail@example.org";
  const cred = (
    s: string,
    scopes = [
      "messages.write",
      "messages.cancel",
      "messages.read",
      "events.read",
    ],
  ) => ({ sha256: digest(s), scopes, expiresAt: "2090-01-01T00:00:00Z" });
  const base = {
    organization: "m-" + digest(t.name).slice(0, 12),
    project: "e",
    app: suffix,
    environment: "development",
    enabled: true,
    from: { alerts: address },
    route: { type: "sink" },
    messaging: {
      revision: 1,
      managed: true,
      schedule: true,
      copies: true,
      validitySeconds: 3600,
      senders: [
        {
          profile: "service",
          address,
          transport: "alerts",
          class: "notification",
        },
      ],
    },
    credentials: [
      { ...cred(token), apiVersion: 2 },
      { ...cred(editor, ["templates.manage"]), apiVersion: 2 },
    ],
  };
  const app = registry([base])[0]!;
  const store = new Store(pool, vault);
  await store.ready(app);
  const api = server([app], store);
  api.listen(0, "127.0.0.1");
  await once(api, "listening");
  t.after(() => {
    api.closeAllConnections();
    api.close();
  });
  const url = "http://127.0.0.1:" + (api.address() as { port: number }).port;
  const call = async (
    path: string,
    data?: unknown,
    key?: string,
    auth = token,
    expected = scope(app),
  ) =>
    fetch(url + path, {
      headers: {
        "X-HodeConnect-Expected-Scope": expected,
        Authorization: "Bearer " + auth,
        ...(key ? { "Idempotency-Key": key } : {}),
      },
      ...(data === undefined
        ? {}
        : {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-HodeConnect-Expected-Scope": expected,
              Authorization: "Bearer " + auth,
              ...(key ? { "Idempotency-Key": key } : {}),
            },
            body: JSON.stringify(data),
          }),
    });
  return { store, app, editor, token, old, base, cred, call };
}
test("v2 opt-in and scoped discovery work with no catalog or quota", async (t) => {
  const a = await setup(t),
    b = await setup(t, "b");
  const path = "/v2/capabilities";
  const cap = await (await a.call(path)).json();
  assert.equal(cap.scope, scope(a.app));
  assert.equal(cap.quota.mode, "off");
  assert.deepEqual(cap.content, ["direct", "template"]);
  assert.equal(
    (await a.call(path, undefined, undefined, a.token, scope(b.app))).status,
    403,
  );
  assert.equal((await a.call("/v1/capabilities")).status, 403);
  assert.throws(() => registry([{ ...a.base, credentials: [a.cred(a.old)] }]));
  assert.throws(() =>
    registry([{ ...a.base, from: { alerts: "other@example.org" } }]),
  );
  assert.throws(() => registry([{ ...a.base, messaging: undefined }]));
});
import {
  completeAdmission,
  createMailClient,
} from "../scripts/integration/email.js";
test("client keeps partial copy receipts uncertain and negotiates v2 explicitly", async (t) => {
  const a = await setup(t);
  const api = await a.call("/v2/capabilities");
  const client = createMailClient({
    origin: new URL(api.url).origin,
    scope: scope(a.app),
    token: a.token,
  });
  assert.deepEqual(await client.v2.capabilities(), await api.json());
  const now = "2027-01-01T00:00:00Z",
    m = {
      id: "msg_abcdef0123456789",
      acceptedAt: now,
      updatedAt: now,
      expiresAt: now,
      revision: 1,
      state: "queued",
    };
  assert(!completeAdmission(m, 1, 0));
  assert(!completeAdmission({ ...m, copies: { cc: [m], bcc: [] } }, 1, 0));
  assert(
    completeAdmission(
      { ...m, copies: { cc: [{ ...m, id: m.id + "2" }], bcc: [] } },
      1,
      0,
    ),
  );
});
