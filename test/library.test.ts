import { previousScopeHeader, scopeHeader } from "../src/shared/protocol.js";
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { Ajv2020 } from "ajv/dist/2020.js";
import { parse } from "yaml";
import {
  digest,
  randomToken,
  registry,
  scope,
  type App,
} from "../src/access/registry.js";
import { server } from "../src/api/http.js";
import { submission, validTemplateList } from "../src/api/openapi.js";
import { Store } from "../src/storage/store.js";
import {
  api,
  worker,
  intake,
  legacy,
  scoped,
  gate,
  services,
  vault,
} from "./private-fixture.js";

const contract = parse(
  readFileSync("contracts/templates.openapi.yaml", "utf8"),
);
const ajv = new Ajv2020({ strict: false, validateFormats: false });
const check = Object.fromEntries(
  ["Head", "List", "History", "Version", "Rendered"].map((name) => [
    name,
    ajv.compile({
      components: contract.components,
      $ref: "#/components/schemas/" + name,
    }),
  ]),
);
const draft = contract.components.schemas.Create.examples[0];
const preview = contract.components.schemas.Preview.examples[0];
const path = "/" + draft.id;
const original = () =>
  JSON.parse(readFileSync("contracts/examples/incident.json", "utf8"));
const now = () => Date.parse("2027-02-01T10:00:00Z");
function fixture(project: string) {
  const entry = JSON.parse(
    readFileSync("contracts/catalog/console.json", "utf8"),
  );
  const token = randomToken(),
    writer = randomToken();
  const owner = "library/" + project + "/backend/development";
  entry.organization = "library";
  entry.project = project;
  entry.catalog.scope = owner;
  for (const product of entry.catalog.products) product.owner = owner;
  const expiresAt = "2027-03-01T00:00:00Z";
  const app = registry([
    {
      ...entry,
      credentials: [
        {
          sha256: digest(writer),
          scopes: ["messages.write", "messages.read"],
          expiresAt,
        },
        { sha256: digest(token), scopes: ["templates.manage"], expiresAt },
      ],
    },
  ])[0]!;
  const caller = { app, key: app.credentials[0]! };
  const editor = { app, key: app.credentials[1]! };
  return { token, writer, app, caller, editor };
}
async function setup(t: TestContext, name: string) {
  const f = fixture(name);
  const { app, token, writer } = f;
  const store = new Store(legacy, vault, now);
  await store.ready(app);
  const http = server([app], store);
  http.listen(0, "127.0.0.1");
  await once(http, "listening");
  t.after(() => {
    http.close();
    http.closeAllConnections();
  });
  const address = http.address();
  assert(address && typeof address !== "string");
  const url = "http://127.0.0.1:" + address.port + "/v1/";
  async function call(
    suffix: string,
    opts: {
      body?: unknown;
      match?: number | string;
      method?: string;
      user?: string;
      owner?: string;
      previous?: boolean;
      status?: number;
      schema?: string;
      intent?: string;
      concurrent?: boolean;
    } = {},
  ) {
    const {
      body,
      match,
      method = body ? "POST" : "GET",
      user = token,
      owner = scope(app),
      status = 200,
      schema,
      intent,
    } = opts;
    const res = await fetch(
      url +
        (suffix.startsWith("@")
          ? suffix.slice(1)
          : "template-library" + suffix),
      {
        method,
        headers: {
          Authorization: "Bearer " + user,
          ...(owner && {
            [opts.previous ? previousScopeHeader : scopeHeader]: owner,
          }),
          ...(body !== undefined && { "Content-Type": "application/json" }),
          ...(match !== undefined && {
            "If-Match": typeof match === "string" ? match : '"' + match + '"',
          }),
          ...(intent && { "Idempotency-Key": intent }),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      },
    );
    const data = await res.json();
    if (opts.concurrent) return res.status;
    assert.equal(
      res.status,
      status,
      method + " " + suffix + " " + (data.code ?? ""),
    );
    if (schema) assert(check[schema]!(data));
    if (schema === "Head")
      assert.equal(res.headers.get("etag"), '"' + data.revision + '"');
    return data;
  }
  const send = async (
    version: number,
    status = 202,
    intent = randomToken(),
  ) => {
    const body = original();
    body.sender = {
      organization: app.organization,
      project: app.project,
      application: app.app,
      environment: app.environment,
      profile: "alerts",
    };
    body.template.content = { id: draft.id, version };
    body.template.variables = preview.variables;
    body.template.locale = preview.locale;
    return call("@messages", { body, status, user: writer, intent });
  };
  return { ...f, store, call, send };
}

test("M2c-09 | authenticated library, unsaved preview, two languages, immutable history and HTTP concurrency", async (t) => {
  const { call, writer, app, send, store, caller } = await setup(t, "editor");
  await call("", { user: writer, status: 403 });
  await call("", { owner: "", status: 403 });
  await call("", { previous: true, status: 403 });
  await call("", { owner: "library/other/backend/development", status: 403 });
  await call("@templates", { status: 403 });
  await call("@messages", {
    body: original(),
    intent: randomToken(),
    status: 403,
  });
  assert.equal((await call("", { schema: "List" })).items.length, 3);
  const base = await call("/" + draft.base + "/versions/1", {
    schema: "Version",
  });
  assert.equal(base.owner, scope(app));
  assert.deepEqual(base.definition.variables.required, [
    "monitor",
    "state",
    "incidentId",
  ]);
  assert.deepEqual(base.definition.placeholders, [
    "monitor",
    "state",
    "incidentId",
  ]);
  assert.equal(base.definition.allowCopies, true);
  for (const body of [
    { ...draft, owner: scope(app) },
    { ...draft, allowCopies: true },
    { ...draft, id: draft.base },
    { ...draft, copy: { "tr-TR": draft.copy["tr-TR"] } },
  ])
    await call("", { body, status: 422 });
  for (const text of [
    "{{monitor}}",
    "{{monitor}} {{monitor}} {{incidentId}}",
    "<img>",
    "www.example.org",
    "{{monitor}}.com {{state}} {{incidentId}}",
    "{{x}}",
    "\n",
  ]) {
    const body = structuredClone(draft);
    body.copy["en-US"].body = text;
    await call("", { body, status: 422 });
  }
  await call("", { body: { ...draft, base: "unavailable" }, status: 403 });
  const first = await call("", { body: draft, schema: "Head" });
  assert.equal(first.state, "draft");
  await call("", { body: draft, status: 409 });
  await send(1, 403);
  const changed = structuredClone(draft.copy);
  changed["en-US"].subject = "Another alert";
  const rendered = await call(path + "/preview", {
    schema: "Rendered",
    body: {
      ...preview,
      locale: "en-US",
      variables: { ...preview.variables, monitor: "A & B" },
      copy: changed,
    },
  });
  assert.equal(rendered.subject, "Another alert");
  assert.match(rendered.html, /A &amp; B/);
  assert.match(rendered.text, /A & B/);
  assert.equal(
    (await call(path + "/versions/1", { schema: "Version" })).definition.copy[
      "en-US"
    ].subject,
    "Service alert",
  );
  await call(path + "/preview", {
    body: { ...preview, variables: { ...preview.variables, state: "invalid" } },
    status: 422,
  });
  await call(path + "/preview", {
    body: { ...preview, to: "ignored" },
    status: 422,
  });
  assert.equal(await store.claim(app), undefined);
  await call(path + "/publish", { body: { version: 1 }, status: 428 });
  await call(path + "/publish", {
    body: { version: 2 },
    match: 1,
    status: 404,
  });
  await call(path + "/publish", {
    body: { version: 1 },
    match: 1,
    schema: "Head",
  });
  const requests = await Promise.all(
    [1, 2].map(() =>
      call(path + "/versions", {
        body: { copy: changed },
        match: 2,
        concurrent: true,
      }),
    ),
  );
  assert.deepEqual(requests.sort(), [200, 412]);
  await call(path + "/versions", {
    body: { copy: changed },
    match: 2,
    status: 412,
  });
  const current = await call(path, { schema: "Head" });
  assert.equal(current.active, 1);
  assert.equal(current.latest, 2);
  assert.equal(
    (await call(path + "/versions/2", { schema: "Version" })).definition.copy[
      "en-US"
    ].subject,
    "Another alert",
  );
  assert.deepEqual(
    (await call(path + "/history?before=3", { schema: "History" })).items.map(
      (v: { action: string }) => v.action,
    ),
    ["publish", "create"],
  );
  await call(path + "/history?before=1&before=2", { status: 400 });
  const discover = await call("@templates", { user: writer });
  assert.equal(validTemplateList(discover), true);
  assert.equal(discover.templates.length, 8);
  await send(2, 403);
  const short = original();
  short.template.content = { id: draft.id, version: 1 };
  await call("@messages", {
    body: short,
    intent: randomToken(),
    user: writer,
    status: 403,
  });
  await assert.rejects(store.library(caller, { action: "list" }), {
    status: 403,
  });
});

test("M2c-09 | publish, scoped send, pinned queue on restart, rollback, disable before handoff and terminal deletion", async (t) => {
  const { app, store, call, send, caller } = await setup(t, "publish");
  await call("", { body: draft });
  await call(path + "/publish", { body: { version: 1 }, match: 1 });
  const rendered = await call(path + "/preview", { body: preview });
  const key = randomToken(),
    job = await send(1, 202, key);
  const copy = structuredClone(draft.copy);
  copy["tr-TR"].subject = "İkinci sürüm";
  await call(path + "/versions", { body: { copy }, match: 2 });
  await call(path + "/publish", { body: { version: 2 }, match: 3 });
  await send(1, 403);
  assert.equal((await send(1, 202, key)).id, job.id);
  const restarted = new Store(legacy, vault, now);
  await restarted.ready(app);
  const first = await restarted.claim(app);
  assert(first);
  assert.equal(first.html, rendered.html);
  assert.equal(first.subject, rendered.subject);
  await restarted.settleSink(app, first, randomToken());
  const next = await send(2);
  await call(path + "/publish", { body: { version: 1 }, match: 4 });
  const second = await restarted.claim(app);
  assert(second);
  assert.equal(second.subject, "İkinci sürüm");
  const pending = await send(1);
  await call(path, { method: "DELETE", match: 5, status: 409 });
  await call(path + "/disable", { method: "POST", match: 5, schema: "Head" });
  await send(1, 403);
  await call(path + "/publish", { body: { version: 1 }, match: 6 });
  await assert.rejects(
    restarted.fence(app, second.attemptId),
    /Stale dispatch/,
  );
  await restarted.releaseUnsent(app, second.attemptId);
  assert.equal(await restarted.claim(app), undefined);
  for (const item of [next, pending])
    assert.equal((await store.get(caller, item.id)).state, "failed");
  await call(path + "/disable", { method: "POST", match: 7 });
  assert.equal(
    (await call(path, { method: "DELETE", match: 8, schema: "Head" })).state,
    "deleted",
  );
  await store.ready(app);
  await call(path, { status: 404 });
  await call(path + "/versions/1", { status: 404 });
  await call("", { body: draft, status: 409 });
  await send(1, 403);
  assert.equal((await send(1, 202, key)).id, job.id);
  assert.equal((await call("", { schema: "List" })).items.length, 3);
});

test("M2c-09 | default edition survives a catalog generation, withdrawal cannot restore jobs, deletion survives import", async (t) => {
  const { app, store, call, caller, editor } = await setup(t, "defaults");
  const id = draft.base;
  await call("/" + id + "/versions", { body: { copy: draft.copy }, match: 1 });
  await call("/" + id + "/publish", { body: { version: 2 }, match: 2 });
  const body = submission(original());
  await store.submit(caller, body, randomToken());
  const next = structuredClone(app);
  next.catalog!.generation++;
  await store.ready(next);
  const job = await store.claim(next);
  assert.equal(job?.subject, "Service alert");
  const updated = { app: next, key: next.credentials[0]! },
    manager = { app: next, key: next.credentials[1]! };
  const pending = await store.submit(updated, body, randomToken());
  await assert.rejects(store.library(editor, { action: "list" }), {
    status: 503,
  });
  next.catalog!.generation++;
  next.catalog!.grants = next.catalog!.grants.filter((g) => g.template !== id);
  await store.ready(next);
  await assert.rejects(
    store.library(manager, {
      action: "save",
      id,
      copy: draft.copy,
      expected: 3,
    }),
    { status: 403 },
  );
  const restored = structuredClone(app);
  restored.catalog!.generation = next.catalog!.generation + 1;
  await store.ready(restored);
  assert.equal(await store.claim(restored), undefined);
  const live = { app: restored, key: restored.credentials[0]! },
    admin = { app: restored, key: restored.credentials[1]! };
  assert.equal((await store.get(live, pending.id)).state, "failed");
  await store.library(admin, { action: "disable", id, expected: 3 });
  await store.library(admin, { action: "delete", id, expected: 4 });
  await store.ready(restored);
  assert(
    !(await store.describe(live)).templates.some((v) => v.sender === "alerts"),
  );
  assert(
    !(await store.templates(live)).templates.some(
      (v) => v.sender.profile === "alerts",
    ),
  );
  await assert.rejects(store.submit(live, body, randomToken()), {
    status: 403,
  });
});

test("M2c-09 | isolated SQL grants, immutable rows, scoped data and separate credentials", async () => {
  const { app, editor } = fixture("roles");
  const other = fixture("other");
  for (const principal of [app, other.app])
    for (const key of principal.credentials)
      key.expiresAt = new Date(Date.now() + 3600000).toISOString();
  const { write: store, send, body, caller } = services(app);
  await store.ready(app);
  await store.ready(other.app);
  await send.ready(app);
  await store.library(editor, { action: "create", ...draft });
  await store.library(editor, {
    action: "publish",
    id: draft.id,
    version: 1,
    expected: 1,
  });
  body.template.content = { id: draft.id, version: 1 };
  body.expectedScope = scope(app);
  const accepted = await store.submit(caller, body, randomToken());
  await gate(app);
  const claimed = await send.claim(app);
  assert(claimed);
  assert.equal(claimed.subject, "Service alert");
  await store.library(editor, { action: "disable", id: draft.id, expected: 2 });
  await assert.rejects(send.fence(app, claimed.attemptId), /Stale dispatch/);
  await send.releaseUnsent(app, claimed.attemptId);
  assert.equal(await send.claim(app), undefined);
  assert.equal((await store.get(caller, accepted.id)).state, "failed");
  await assert.rejects(
    store.library(other.editor, { action: "get", id: draft.id }),
    { status: 404 },
  );
  assert.equal(
    (
      await scoped(
        worker,
        app,
        "select id from hm_template_version where id=$1",
        [draft.id],
      )
    ).length,
    1,
  );
  assert.equal(
    (
      await scoped(
        worker,
        other.app,
        "select id from hm_template_version where id=$1",
        [draft.id],
      )
    ).length,
    0,
  );
  for (const [pool, sql] of [
    [api, "update hm_template_version set definition=definition"],
    [api, "delete from hm_template_change"],
    [worker, "select * from hm_template_change"],
    [worker, "select actor from hm_template_version"],
    [worker, "delete from hm_template_version"],
    [intake, "select * from hm_template_version"],
  ] as const)
    await assert.rejects(pool.query(sql), { code: "42501" });
  for (const override of [
    { environment: "staging" },
    { catalog: undefined },
    {
      credentials: [
        { ...editor.key, scopes: ["messages.write", "templates.manage"] },
      ],
    },
  ] satisfies Partial<App>[])
    assert.throws(() => registry([{ ...app, ...override }]));
});

test("M2c-09 | pre-008 pins render unchanged and cannot revive on disable and republish", async () => {
  const { app, caller, editor } = fixture("legacy");
  const store = new Store(legacy, vault, now);
  await store.ready(app);
  const id = draft.base;
  const legacyJob = async () => {
    const job = await store.submit(
      caller,
      submission(original()),
      randomToken(),
    );
    await scoped(
      legacy,
      app,
      "update hm_message set template_id=null,template_version=null,base_pin=null where id=$1",
      [job.id],
    );
    return job;
  };
  await legacyJob();
  await store.library(editor, {
    id,
    action: "save",
    expected: 1,
    copy: draft.copy,
  });
  await store.library(editor, {
    id,
    action: "publish",
    expected: 2,
    version: 2,
  });
  const old = await store.claim(app);
  assert.equal(old?.subject, "Sample monitor update");
  await store.library(editor, {
    id,
    action: "publish",
    expected: 3,
    version: 1,
  });
  const pending = await legacyJob();
  // Cross the withdrawal page boundary with pre-008 pins. Keep the real
  // job first in the dispatch queue and expire the synthetic copies later.
  await scoped(
    legacy,
    app,
    `insert into hm_message(scope,id,intent,fingerprint,recipient,route,profile,priority,state,revision,admitted,changed,due,deadline,content_pin)
  select scope,'page-'||n,'intent-'||n,fingerprint,recipient,route,profile,priority,'scheduled',revision,admitted,changed,due+interval '1 minute',deadline,content_pin
  from hm_message cross join generate_series(1,500) n where id=$1`,
    [pending.id],
  );
  await store.library(editor, { id, action: "disable", expected: 4 });
  assert.deepEqual(
    await scoped(
      legacy,
      app,
      "select count(*)::int as n from hm_message where content_revoked and (id=$1 or id like 'page-%')",
      [pending.id],
    ),
    [{ n: 501 }],
  );
  await store.library(editor, {
    id,
    action: "publish",
    expected: 5,
    version: 1,
  });
  assert.equal(await store.claim(app), undefined);
  assert.equal((await store.get(caller, pending.id)).state, "failed");
});

test("M2c-09 | sign-in and billing previews distinguish submitted variables from derived placeholders", async (t) => {
  const { call } = await setup(t, "contracts");
  const code = await call("/sample-accounts-1/preview", {
    body: {
      version: 1,
      locale: "en-US",
      variables: { code: "123456", validMinutes: 5 },
    },
    schema: "Rendered",
  });
  assert.match(code.text, /123456/);
  const input = {
    version: 1,
    locale: "tr-TR",
    variables: {
      accountPage: "billing",
      plan: "Test",
      renewalDate: "2027-01-01",
    },
  };
  const billing = await call("/sample-billing-1/preview", {
    body: input,
    schema: "Rendered",
  });
  assert.match(billing.text, /https:\/\/app\.example\.org\/billing/);
  await call("/sample-billing-1/preview", {
    body: {
      ...input,
      variables: { ...input.variables, billingUrl: "replaced" },
    },
    status: 422,
  });
});

test("M2c-09 | management preconditions, publication independence, pagination and capacity", async (t) => {
  const { call, send, writer } = await setup(t, "bounds");
  await call("", { body: draft, intent: randomToken(), status: 400 });
  await call("?before=1", { status: 400 });
  for (const resource of [
    "/custom.notify/history?before=2?extra",
    "/notify/versions/1/extra",
    "/notify/preview/1",
    "/notify/",
  ]) {
    await call(resource, { status: 400 });
  }
  await call("", { body: draft });
  await call(path, { method: "DELETE", body: {}, match: 1, status: 400 });
  await call(path + "/disable", { method: "POST", match: 1, status: 409 });
  const validMatch = ajv.compile(contract.components.parameters.Match.schema);
  assert(validMatch('"2147483647"'));
  for (const match of [0, 2147483648, '"01"', 'W/"1"', "*", "1", '"1","2"']) {
    assert.equal(
      validMatch(typeof match === "number" ? '"' + match + '"' : match),
      false,
    );
    await call(path + "/publish", { body: { version: 1 }, match, status: 400 });
  }
  await call(path + "/publish", { body: { version: 1 }, match: 1 });
  await call(path + "/publish", {
    body: { version: 1 },
    match: 2,
    status: 409,
  });
  await call(path, { method: "DELETE", match: 2, status: 409 });
  for (const [suffix, method, body] of [
    ["", "DELETE", undefined],
    ["/disable", "POST", undefined],
    ["/publish", "POST", { version: 1 }],
  ] as const)
    await call(path + suffix, { method, match: 1, body, status: 412 });
  await call("/" + draft.base + "/disable", { method: "POST", match: 1 });
  const discovered = await call("@templates", { user: writer });
  assert.equal(
    discovered.templates.filter(
      (v: { content: { id: string } }) => v.content.id === draft.id,
    ).length,
    2,
  );
  assert(
    !discovered.templates.some(
      (v: { content: { id: string } }) => v.content.id === draft.base,
    ),
  );
  assert(
    !(await call("@capabilities", { user: writer })).templates.some(
      (v: { sender: string }) => v.sender === "alerts",
    ),
  );
  await send(1);
  await call("@messages", {
    body: original(),
    intent: randomToken(),
    user: writer,
    status: 403,
  });
  for (let i = 2; i <= 50; i++)
    await call(path + "/versions", { match: i, body: { copy: draft.copy } });
  const page = await call(path + "/history", { schema: "History" });
  assert.equal(page.items.length, 50);
  assert.equal(page.nextBefore, 2);
  const end = await call(path + "/history?before=2", { schema: "History" });
  assert.equal(end.items.length, 1);
  assert.equal(end.items[0].revision, 1);
  assert.equal(end.nextBefore, null);
  for (let i = 1; i < 64; i++)
    await call("", { body: { ...draft, id: "custom.extra" + i } });
  await call("", { body: { ...draft, id: "custom.limit" }, status: 409 });
  await call(path + "/disable", { method: "POST", match: 51 });
  await call(path, { method: "DELETE", match: 52 });
  await call(path + "/preview", { body: preview, status: 404 });
  await call(path + "/history", { status: 404 });
  await call("", { body: { ...draft, id: "custom.limit" } });
});

test("M2c-09 | incompatible pinned version fails only its job and preserves the next claim", async (t) => {
  const { app, call, send, caller, store } = await setup(t, "incompatible");
  await call("", { body: draft });
  await call(path + "/publish", { match: 1, body: { version: 1 } });
  const job = await send(1);
  const args = [scope(app), draft.id];
  await scoped(
    legacy,
    app,
    `insert into hm_template_version(scope,id,version,base,definition,actor)
   select scope,id,2,base,jsonb_set(definition,'{engine}','"retired"'),actor from hm_template_version
   where scope=$1 and id=$2 and version=1`,
    args,
  );
  await scoped(
    legacy,
    app,
    "update hm_message set template_version=2 where id=$1",
    [job.id],
  );
  await call(path + "/publish", {
    body: { version: 2 },
    match: 2,
    status: 503,
  });
  assert.equal(await store.claim(app), undefined);
  assert.equal((await store.get(caller, job.id)).state, "failed");
  await send(1);
  assert(await store.claim(app));
  await assert.rejects(
    scoped(
      legacy,
      app,
      `insert into hm_template_version(scope,id,version,base,definition,actor)
   values($1,$2,3,'invalid','{}','registry')`,
      args,
    ),
    { code: "23514" },
  );
});

test("M2c-09 | imported versions tolerate documentation edits but reject a different contract", async () => {
  const { compatible, definition } = await import("../src/messages/library.js");
  const { app } = fixture("compatibility");
  const source = definition(app.catalog!.products[0]!);
  assert(
    compatible(source, {
      ...source,
      variables: { ...source.variables, description: "New prose" },
    }),
  );
  assert(
    !compatible(source, {
      ...source,
      variables: { ...source.variables, required: [] },
    }),
  );
  assert(!compatible(source, { ...source, engine: "next" }));
  const store = new Store(legacy, vault, now);
  await store.ready(app);
  const modified = structuredClone(app);
  modified.catalog!.products[0]!.copy["en-US"].subject = "Replacement";
  const { importTemplates } = await import("../src/storage/library.js");
  const db = await legacy.connect();
  try {
    await db.query("begin");
    await db.query("select set_config('hodeconnect.scope',$1,true)", [
      scope(app),
    ]);
    await assert.rejects(
      importTemplates(
        { db, s: scope(app) } as import("../src/storage/transaction.js").Tx,
        modified.catalog!,
      ),
      /Drain and migrate/,
    );
  } finally {
    await db.query("rollback");
    db.release();
  }
});
