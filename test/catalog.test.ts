import { after, test } from "node:test";
import assert from "node:assert/strict";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
  statSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { dirname, basename, join, resolve } from "node:path";
import { once } from "node:events";
import { Pool } from "pg";
import { z } from "zod";
import {
  digest,
  randomToken,
  registry,
  scope,
  capabilities,
  type App,
} from "../src/access/registry.js";
import { Vault } from "../src/access/vault.js";
import { decode } from "../src/shared/json.js";
import { iso } from "../src/messages/model.js";
import {
  submission,
  validCapabilities,
  validMessage,
} from "../src/api/openapi.js";
import { server } from "../src/api/http.js";
import { render, binding } from "../src/messages/render.js";
import { catalogDigest, edition } from "../src/messages/catalog.js";
import { compose, translations } from "../src/messages/engine.js";
import { sealCatalogProfile } from "../src/storage/catalog.js";
import { Store } from "../src/storage/store.js";
import { dispatch } from "../src/delivery/worker.js";
import { Sink } from "../src/delivery/sink.js";

const pool = new Pool({
  connectionString: process.env.HC_DB!,
  statement_timeout: 5000,
});
const vault = new Vault(Buffer.from(process.env.HC_MASTER!, "base64url"));
after(() => pool.end());
const profiles = z
  .array(z.record(z.string(), z.unknown()))
  .parse(decode(readFileSync("contracts/catalog/examples.json")));
const credential = (token: string) => ({
  sha256: digest(token),
  expiresAt: iso(Date.now() + 3600000),
  scopes: ["messages.write", "messages.read", "events.read"],
});
function fixture(name: string, index = 0) {
  const token = randomToken();
  const app = registry([
    { ...profiles[index], credentials: [credential(token)] },
  ])[0]!;
  const catalog = app.catalog!;
  app.app = name;
  catalog.scope = scope(app);
  for (const product of catalog.products) product.owner = catalog.scope;
  return { token, app, catalog };
}
test("M4d-13 | catalog sender addresses meet the public mailbox constraints", () => {
  const { app } = fixture("address-limit");
  const suffix = "@relavium.example.org";
  const sink = (primary: string, alias: string) =>
    registry([
      {
        ...app,
        from: { accounts: primary },
        route: { type: "sink", aliases: { accounts: [alias] } },
      },
    ]);
  const valid = "a".repeat(64) + suffix;
  const invalid = "a" + valid;
  assert.doesNotThrow(() => sink(app.from.accounts!, valid));
  assert.throws(() => sink(app.from.accounts!, invalid));
  assert.throws(() => sink(invalid, valid));
});
const principal = (app: App) => ({ app, key: app.credentials[0]! });
const message = (example = "sign-in") =>
  submission(decode(readFileSync("contracts/examples/" + example + ".json")));
const code = () => ({ ...message(), expiresAt: iso(Date.now() + 240000) });
function upgrade(app: App) {
  const next = structuredClone(app);
  const c = next.catalog!;
  c.generation++;
  const old = c.grants[0]!;
  old.state = "draining";
  const brand = {
    ...c.brands[0]!,
    name: "Second & Co",
    accent: "#222299",
    revision: "brand-b",
  };
  const product = structuredClone(c.products[0]!);
  product.revision = "copy-b";
  product.copy["tr-TR"].subject = "Yeni kodunuz";
  c.brands.push(brand);
  c.products.push(product);
  c.grants.push({
    ...old,
    brand: brand.revision,
    template: product.revision,
    state: "active",
  });
  return registry([next])[0]!;
}

test("M2c-01/02/06 | three scopes and two languages yield separate deterministic HTML and text", () => {
  for (const [i, name] of ["sign-in", "incident", "renewal"].entries()) {
    const { app, catalog } = fixture("locales", i);
    const brand = catalog.brands[0]!;
    const caps = capabilities(principal(app));
    assert(validCapabilities(caps));
    assert.equal(caps.templates.length, 1);
    assert.deepEqual(caps.templates[0]?.locales, ["en-US", "tr-TR"]);
    for (const locale of ["tr-TR", "en-US"] as const) {
      const body = message(name);
      body.template.locale = locale;
      const first = render(app, body, "preview");
      const second = render(
        registry([structuredClone(app)])[0]!,
        body,
        "preview",
      );
      assert.deepEqual(first, second);
      assert.equal(first.subject, catalog.products[0]!.copy[locale].subject);
      assert(first.html.includes(brand.accent));
      assert(first.text.startsWith(brand.name + "\n\n"));
      assert(first.html.includes('lang="' + locale + '"'));
      assert.doesNotMatch(first.html, /\{\{|<script|<img|javascript:/i);
      assert.equal(first.from.address, app.from[body.sender]);
      if (name === "renewal") {
        assert.match(first.html, /Sample &amp; Co/);
        assert(first.text.includes("https://app.sample.example.org/billing"));
        assert.equal(first.replyTo?.address, app.support);
      }
      if (name === "sign-in") {
        assert(!first.subject.includes("000000"));
        assert(first.text.includes("000000"));
      }
    }
  }
});

test("M2c-01/02 | reject arbitrary tokens, missing required fields, unsafe content, ambiguous grants and foreign scopes", () => {
  const { app, catalog } = fixture("reject");
  const product = catalog.products[0]!;
  const brand = catalog.brands[0]!;
  const grant = catalog.grants[0]!;
  for (const body of [
    "{{code}} {{url}}",
    "{{code}}{{code}}",
    "{{code}} {{",
    "{{constructor}}",
    "{{code}} https://example.org",
    "{{code}} example.org",
    "{{code}} javascript:alert(1)",
    "{{code}} a@example.org",
    "<img> {{code}}",
    "{{code}}\nHeader",
    "{{code}}\u202e",
    "missing",
  ]) {
    const copy = { ...product.copy, "tr-TR": { subject: "Onay", body } };
    assert.throws(() =>
      registry([
        { ...app, catalog: { ...catalog, products: [{ ...product, copy }] } },
      ]),
    );
  }
  for (const change of [
    { scope: "other/project/app/development" },
    { brands: [{ ...brand, domain: "example.org" }] },
    { brands: [{ ...brand, accent: "#444;display:none" }] },
    { brands: [{ ...brand, logoUrl: "https://example.org/mark.png" }] },
    { products: [{ ...product, version: 2 }] },
    { products: [{ ...product, copy: { "tr-TR": product.copy["tr-TR"] } }] },
    {
      products: [
        {
          ...product,
          copy: {
            ...product.copy,
            "en-US": { subject: "{{code}}", body: "{{code}}" },
          },
        },
      ],
    },
    { brands: [brand, brand] },
    { grants: [grant, grant] },
    { grants: [{ ...grant, template: "absent" }] },
    { grants: [{ ...grant, locales: ["tr-TR", "tr-TR"] }] },
  ])
    assert.throws(() =>
      registry([{ ...app, catalog: { ...catalog, ...change } }]),
    );
});

test("M2c-01/02 | validate full-size catalogs, overlapping grants and escaped text nodes", () => {
  const { app, catalog } = fixture("maxima");
  const grant = catalog.grants[0]!;
  const body = "{{code}}".padEnd(1000, "界");
  const copy = { subject: "a".repeat(120), body };
  catalog.brands = Array.from({ length: 16 }, (_, i) => ({
    ...catalog.brands[0]!,
    revision: "brand-" + i,
    name: "a".repeat(60),
  }));
  catalog.products = Array.from({ length: 32 }, (_, i) => ({
    ...catalog.products[0]!,
    revision: "product-" + i,
    copy: { "en-US": copy, "tr-TR": copy },
  }));
  catalog.grants = Array.from({ length: 64 }, (_, i) => ({
    ...grant,
    brand: "brand-" + Math.floor(i / 32),
    template: "product-" + (i % 32),
    state: i === 0 ? "active" : "draining",
  }));
  assert(Buffer.byteLength(JSON.stringify(app)) > 65536);
  registry([app]);
  for (const field of ["brands", "products", "grants"] as const)
    assert.throws(() =>
      registry([
        {
          ...app,
          catalog: {
            ...catalog,
            [field]: [...catalog[field], catalog[field][0]],
          },
        },
      ]),
    );
  catalog.grants[1]!.state = "active";
  assert.throws(() => registry([app]), /Ambiguous grant/);

  // Exercise the renderer independently of the stricter wire schema.
  const { template } = message("incident");
  assert(template.key === "monitor-change");
  template.variables.monitor = '<b title="x">& {{state}}</b>';
  const rendered = compose(template, undefined);
  assert(rendered.text.includes(template.variables.monitor));
  assert(
    rendered.html.includes('&lt;b title="x"&gt;&amp; {{state}}&lt;/b&gt;'),
  );
});

test("M2c-03 | REST discovery, language grants, idempotency and worker agree", async () => {
  const { token, app, catalog } = fixture("http");
  catalog.grants[0]!.locales = ["tr-TR"];
  app.from.alerts = "alerts@relavium.example.org";
  const apps = registry([app]);
  const store = new Store(pool, vault);
  await store.ready(apps[0]!);
  const api = server(apps, store);
  api.listen(0, "127.0.0.1");
  await once(api, "listening");
  try {
    const address = api.address();
    assert(address && typeof address !== "string");
    const url = "http://127.0.0.1:" + address.port + "/v1/";
    const headers = {
      authorization: "Bearer " + token,
      "content-type": "application/json",
    };
    const caps: unknown = await (
      await fetch(url + "capabilities", { headers })
    ).json();
    assert(validCapabilities(caps));
    const found = z
      .object({
        templates: z.array(
          z.object({ locales: z.array(z.string()), sender: z.string() }),
        ),
      })
      .parse(caps);
    assert.deepEqual(found.templates, [
      { sender: "accounts", locales: ["tr-TR"] },
    ]);
    const post = (b: unknown, key = randomToken()) =>
      fetch(url + "messages", {
        method: "POST",
        headers: { ...headers, "idempotency-key": key },
        body: JSON.stringify(b),
      });
    const body = code();
    assert.equal((await post({ ...body, brand: "override" })).status, 422);
    assert.equal(
      (await post({ ...body, template: { ...body.template, locale: "en-US" } }))
        .status,
      403,
    );
    assert.equal(
      (await post({ ...message("incident"), expiresAt: body.expiresAt }))
        .status,
      403,
    );
    const key = randomToken();
    const first = await post(body, key);
    assert.equal(first.status, 202);
    const receipt: unknown = await first.json();
    assert(validMessage(receipt));
    assert.equal((await post(body, key)).status, 202);
    const worker = new Store(pool, vault);
    assert(await dispatch(worker, apps[0]!, new Sink()));
    assert(!(await dispatch(worker, apps[0]!, new Sink())));
    assert.equal(
      (await store.get(principal(apps[0]!), receipt.id)).state,
      "delivered",
    );
  } finally {
    api.closeAllConnections();
    await new Promise<void>((done) => api.close(() => done()));
  }
});

test("M2c-04 | restart, stale writer, drained copy and exact replay across a generation change", async () => {
  const { app } = fixture("publish");
  const api = new Store(pool, vault);
  const worker = new Store(pool, vault);
  await api.ready(app);
  const prior = principal(app);
  const body = code();
  const key = randomToken();
  const first = await api.submit(prior, body, key);
  const next = upgrade(app);
  await worker.ready(next);
  await assert.rejects(api.ready(app), { status: 503 });
  await assert.rejects(api.describe(prior), { status: 503 });
  await assert.rejects(api.claim(app), { status: 503 });
  await assert.rejects(api.submit(prior, code(), randomToken()), {
    status: 503,
  });
  assert.equal((await api.submit(principal(next), body, key)).id, first.id);
  await assert.rejects(
    api.submit(principal(next), { ...body, reference: "other" }, key),
    { status: 409 },
  );
  const job = await worker.claim(next);
  assert(job);
  assert.equal(job.subject, "Relavium giriş kodunuz");
  assert(!job.html.includes("Second"));
  await worker.settle(next, job, { outcome: "accepted", receiptId: "proof" });
  await api.submit(principal(next), body, randomToken());
  const current = await worker.claim(next);
  assert.equal(current?.subject, "Yeni kodunuz");
  assert(current.html.includes("Second &amp; Co"));
  assert(
    await worker.feedback(next, {
      attemptId: job.attemptId,
      kind: "delivered",
      eventKey: "delivery",
      receiptId: "proof",
      destination: body.to.address,
      occurredAt: null,
    }),
  );
  assert.equal((await api.get(principal(next), first.id)).state, "delivered");
});

test("M2c-04 | removal stops a pending job, never downgrades, preserves replay and sibling scopes", async () => {
  const { app } = fixture("revoke");
  const sibling = fixture("sibling").app;
  const store = new Store(pool, vault);
  await store.ready(app);
  await store.ready(sibling);
  const key = randomToken(),
    body = code();
  const first = await store.submit(principal(app), body, key);
  await store.submit(principal(sibling), body, key);
  const next = structuredClone(app);
  next.catalog!.grants = [];
  await assert.rejects(store.ready(next), { status: 503 });
  next.catalog!.generation++;
  await store.ready(next);
  assert.deepEqual((await store.describe(principal(next))).templates, []);
  await assert.rejects(store.submit(principal(next), body, randomToken()), {
    status: 403,
  });
  assert.equal(await store.claim(next), undefined);
  assert.equal(
    (await store.submit(principal(next), body, key)).state,
    "failed",
  );
  assert.equal((await store.get(principal(next), first.id)).revision, 2);
  await assert.rejects(store.get(principal(sibling), first.id), {
    status: 404,
  });
  assert(await store.claim(sibling));
  const legacy = { ...app, catalog: undefined };
  await assert.rejects(store.ready(legacy), { status: 503 });
  await assert.rejects(store.claim(legacy), { status: 503 });
});

test("M2c-04 | activation withdraws every page of a large pending queue", async () => {
  const { app } = fixture("withdraw-pages");
  const store = new Store(pool, vault);
  await store.ready(app);
  const s = scope(app);
  const db = await pool.connect();
  try {
    await db.query("begin");
    await db.query("select set_config('hodeconnect.scope',$1,true)", [s]);
    // Only activation reads these synthetic rows. No recipient payload is required.
    await db.query(
      `insert into hm_message
      (scope,id,intent,fingerprint,recipient,route,profile,priority,state,revision,admitted,changed,due,deadline,content_pin)
      select $1,'row-'||i,'intent-'||i,'f','r','sink','accounts',1,'queued',1,
        now(),now(),now(),now()+interval '1 minute',$2 from generate_series(1,501) i`,
      [s, edition(app.catalog!, code())!.pin],
    );
    await db.query("commit");
    const next = structuredClone(app);
    next.catalog!.generation++;
    next.catalog!.grants = [];
    await store.ready(next);
    await db.query("begin");
    await db.query("select set_config('hodeconnect.scope',$1,true)", [s]);
    const result = await db.query(
      "select count(*)::int n from hm_message where scope=$1 and content_revoked",
      [s],
    );
    assert.equal(result.rows[0].n, 501);
  } finally {
    db.release(true);
  }
});

test("M2c-04 | a combined worker cannot send a claimed edition after locale withdrawal and reinstatement", async (t) => {
  const { app } = fixture("withdraw-claimed");
  const publisher = new Store(pool, vault);
  const worker = new Store(pool, vault);
  await publisher.ready(app);
  const original = await publisher.submit(
    principal(app),
    code(),
    randomToken(),
  );
  const restricted = structuredClone(app);
  restricted.catalog!.generation++;
  restricted.catalog!.grants[0]!.locales = ["en-US"];
  const restored = structuredClone(app);
  restored.catalog!.generation += 2;
  const claim = worker.claim.bind(worker);
  t.mock.method(worker, "claim", async () => {
    const job = await claim(app);
    assert(job);
    assert.equal(
      (await publisher.get(principal(app), original.id)).state,
      "dispatching",
    );
    await publisher.ready(restricted);
    await publisher.ready(restored);
    // Even a current worker must honor the persisted revocation.
    await assert.rejects(
      publisher.fence(restored, job.attemptId),
      /Stale dispatch/,
    );
    return job;
  });
  const sink = new Sink();
  const send = t.mock.method(sink, "sendOnce");
  await assert.rejects(dispatch(worker, app, sink), { status: 503 });
  assert.equal(send.mock.callCount(), 0);
  assert.equal(await publisher.claim(restored), undefined);
  assert.equal(
    (await publisher.get(principal(restored), original.id)).state,
    "failed",
  );
});

test("M2c-04 | pilot migration requires an empty active queue, content changes cannot rewrite pending work", async () => {
  const { app } = fixture("migrate");
  const legacy = { ...app, catalog: undefined };
  const store = new Store(pool, vault);
  await store.ready(legacy);
  await store.submit(principal(legacy), code(), randomToken());
  await assert.rejects(store.ready(app), /Drain pending/);
  assert(await dispatch(store, legacy, new Sink()));
  await store.ready(app);
  const m = await store.submit(principal(app), code(), randomToken());
  const altered = structuredClone(app);
  altered.catalog!.generation++;
  altered.catalog!.products[0]!.copy["tr-TR"].subject = "Changed";
  await assert.rejects(store.ready(altered), /revision content changed/);
  const renamed = structuredClone(app);
  renamed.catalog!.generation++;
  renamed.catalog!.brands[0]!.name = "New Brand";
  await assert.rejects(store.ready(renamed), /revision content changed/);
  assert.equal((await store.get(principal(app), m.id)).state, "queued");
  const original = await store.claim(app);
  assert.equal(original?.subject, "Relavium giriş kodunuz");
  await assert.rejects(
    pool.query("update hm_catalog_revision set digest=digest"),
    { code: "42501" },
  );
});

test("M2c-04 | concurrent activation serializes, rollback is a newer generation and does not alter admitted jobs", async () => {
  const { app } = fixture("recovery");
  const worker = new Store(pool, vault);
  await worker.ready(app);
  const next = upgrade(app);
  const rival = structuredClone(next);
  rival.catalog!.brands[1]!.name = "Other approved candidate";
  const results = await Promise.allSettled([
    worker.ready(next),
    worker.ready(rival),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  const winner = results[0]?.status === "fulfilled" ? next : rival;
  const body = code();
  await worker.submit(principal(winner), body, randomToken());
  const restored = structuredClone(winner);
  restored.catalog!.generation++;
  restored.catalog!.grants[1]!.state = "draining";
  restored.catalog!.grants[0]!.state = "active";
  await worker.ready(restored);
  assert.equal((await worker.claim(restored))?.subject, "Yeni kodunuz");
  await worker.submit(principal(restored), body, randomToken());
  assert.equal(
    (await worker.claim(restored))?.subject,
    "Relavium giriş kodunuz",
  );
});

test("M2c-06 | same product copy, isolated brand, template grants and delivery credentials", async () => {
  const { app } = fixture("shared-a", 1);
  const other = structuredClone(app);
  other.project = "example-two";
  other.catalog!.scope = scope(other);
  for (const product of other.catalog!.products)
    product.owner = other.catalog!.scope;
  other.catalog!.brands[0]!.name = "Second Service";
  for (const brand of other.catalog!.brands)
    brand.domain = "second.example.org";
  other.from.alerts = "notify@second.example.org";
  other.credentials[0]!.sha256 = digest(randomToken());
  const apps = registry([app, other]);
  const store = new Store(pool, vault);
  const messageBody = {
    ...message("incident"),
    expiresAt: iso(Date.now() + 480000),
  };
  const sameKey = randomToken();
  for (const service of apps) {
    await store.ready(service);
    await store.submit(principal(service), messageBody, sameKey);
  }
  const a = await store.claim(apps[0]!);
  const b = await store.claim(apps[1]!);
  assert(a && b);
  assert(a.text.startsWith("UptimeFinch"));
  assert(b.text.startsWith("Second Service"));
  assert.notEqual(a.from.address, b.from.address);
  assert.notEqual(a.attemptId, b.attemptId);
});

test("M2c-04 | a throttled retry uses the original frozen edition and a new attempt", async () => {
  const { app } = fixture("retry");
  let now = Date.now();
  const store = new Store(pool, vault, () => now);
  sealCatalogProfile(app);
  assert.throws(() => {
    app.catalog!.products[0]!.copy["tr-TR"].body = "modified";
  }, TypeError);
  assert.throws(() => {
    app.from.accounts = "changed@relavium.example.org";
  }, TypeError);
  await store.ready(app);
  const original = await store.submit(principal(app), code(), randomToken());
  const mail = await store.claim(app);
  assert(mail);
  await store.settle(app, mail, {
    outcome: "not_accepted",
    reason: "throttled",
    retryAfterSeconds: 10,
  });
  const next = upgrade(app);
  sealCatalogProfile(next);
  await store.ready(next);
  assert.equal(
    (await store.get(principal(next), original.id)).state,
    "retry_wait",
  );
  assert.equal(await store.claim(next), undefined);
  now += 11000;
  await assert.rejects(store.claim(app), { status: 503 });
  const retried = await store.claim(next);
  assert(retried);
  assert.notEqual(retried.attemptId, mail.attemptId);
  assert.equal(retried.text, mail.text);
  assert.equal(retried.html, mail.html);
  assert.equal(retried.subject, mail.subject);
  await store.settle(next, retried, { outcome: "unknown", reason: "timeout" });
  assert.equal(
    (await store.get(principal(next), original.id)).state,
    "unknown",
  );
  assert.equal(await store.claim(next), undefined);
});

test("M2c-04 | scheduled work keeps its brand, and a changed billing destination stops handoff", async () => {
  const { app } = fixture("scheduled", 2);
  let now = Date.now();
  const store = new Store(pool, vault, () => now);
  await store.ready(app);
  const renewal = {
    ...message("renewal"),
    sendAt: iso(now + 60000),
    expiresAt: iso(now + 240000),
  };
  const first = await store.submit(principal(app), renewal, randomToken());
  assert.equal(first.state, "scheduled");
  const next = upgrade(app);
  await store.ready(next);
  assert.equal(await store.claim(next), undefined);
  now += 61000;
  const mail = await store.claim(next);
  assert(mail);
  assert(mail.text.includes("Sample & Co"));
  assert(!mail.text.includes("Second & Co"));
  await store.settle(next, mail, {
    outcome: "accepted",
    receiptId: "first-renewal",
  });
  const second = await store.submit(
    principal(next),
    { ...renewal, sendAt: iso(now + 60000) },
    randomToken(),
  );
  const changed = structuredClone(next);
  changed.catalog!.generation++;
  changed.accountOrigin = "https://new.sample.example.org";
  await store.ready(changed);
  now += 61000;
  assert.equal(await store.claim(changed), undefined);
  assert.equal(
    (await store.get(principal(changed), second.id)).state,
    "failed",
  );
  assert.equal(
    (await store.get(principal(changed), first.id)).state,
    "submitted",
  );
});

test("M2c-05/07 | decorative pulse, readable copy and V1 clients in both languages", () => {
  const { app, catalog } = fixture("review-copy", 1);
  const brand = catalog.brands[0]!;
  const variant = structuredClone(app);
  variant.catalog!.brands[0]!.accent = "#112233";
  const variantHTML = render(variant, message("incident"), "preview").html;
  assert.match(variantHTML, /border-top:4px solid #112233/);
  assert.equal(variantHTML.match(/background:#007660/g)?.length, 5);
  for (const change of [
    { logo: "other" },
    { logo: "https://example.org/x" },
    { mark: "UF" },
  ]) {
    const bad = structuredClone(app);
    bad.catalog!.brands[0] = { ...brand, ...change } as typeof brand;
    assert.throws(() => registry([bad]));
  }
  const grants = capabilities(principal(app)).templates;
  assert.deepEqual(grants, [
    {
      key: "monitor-change",
      sender: "alerts",
      version: 1,
      schedule: false,
      replyProfiles: [],
      locales: ["en-US", "tr-TR"],
    },
  ]);
  const states = {
    down: "erişilemiyor",
    degraded: "performans düştü",
    recovered: "düzeldi",
  } as const;
  for (const locale of ["tr-TR", "en-US"] as const) {
    for (const state of ["down", "degraded", "recovered"] as const) {
      const body = message("incident");
      assert(body.template.key === "monitor-change");
      body.template.locale = locale;
      body.template.variables = {
        monitor: "A & B",
        state,
        incidentId: "x".repeat(96),
      };
      const { subject, text, html } = render(app, submission(body), "preview");
      assert.equal(
        subject,
        locale === "tr-TR"
          ? "UptimeFinch durum güncellemesi"
          : "UptimeFinch monitor update",
      );
      assert(text.includes(locale === "tr-TR" ? states[state] : state));
      assert(text.includes(body.template.variables.incidentId));
      assert.match(html, /<strong[^>]*><span aria-hidden="true"[^>]*>/);
      assert.match(html, /overflow-wrap:anywhere/);
      assert.match(html, /color:#202124/);
      assert.match(html, /background:#ffffff/);
      assert.doesNotMatch(html, /<img|href=|src=|url\(|https?:|<svg|<script/i);
      // Removing all presentation and CSS leaves the same reading order.
      assert.equal(
        html
          .replace("<p>", "\n\n")
          .replace(/<[^>]*>/g, "")
          .replaceAll("&amp;", "&"),
        text,
      );
    }
  }
});

test("M2c-05/07 | generation 1 bindings and queued HTML survive the logo rollout", async () => {
  const token = randomToken();
  const current = registry([
    { ...profiles[1], credentials: [credential(token)] },
  ])[0]!;
  const old = structuredClone(current);
  const c = old.catalog!;
  c.generation = 1;
  c.brands.shift();
  c.products.shift();
  c.grants.shift();
  c.grants[0]!.state = "active";
  const legacy = registry([old])[0]!;
  const body = { ...message("incident"), expiresAt: iso(Date.now() + 600000) };
  // Captured against 2de3f3e before adding the optional logo field.
  assert.equal(
    catalogDigest(c, legacy.from, undefined, undefined, legacy.route),
    "1e76d83c575e77acf30993407f13ee6dd7b759b76425410f18c196a624189c11",
  );
  assert.equal(
    binding(legacy, body),
    "7fc3916dad3834266850aec9b486864a3f1fc7cece564feaf8b03267719389bf",
  );
  assert.equal(
    edition(c, body)?.pin,
    "152351ad39a0323992a79f35818ae85e4d56da278752e6b5087c226e6d1e3a35",
  );
  for (const app of [legacy, current]) {
    app.app = "logo-upgrade";
    app.catalog!.scope = scope(app);
    for (const product of app.catalog!.products)
      product.owner = app.catalog!.scope;
  }
  const store = new Store(pool, vault);
  await store.ready(legacy);
  await store.submit(principal(legacy), body, randomToken());
  await store.ready(current);
  const retained = await store.claim(current);
  assert(retained);
  assert.equal(
    digest(retained.html),
    "e3d1a3fe05735df48eeddcafb5cfbb68de712d5aacfbe8731f1117c948266f80",
  );
  await store.settle(current, retained, {
    outcome: "accepted",
    receiptId: "retained",
  });
  await store.submit(principal(current), body, randomToken());
  const fresh = await store.claim(current);
  assert(fresh);
  assert.equal(fresh.html, render(current, body, "new").html);
  assert.notEqual(fresh.html, retained.html);
  await store.settle(current, fresh, {
    outcome: "accepted",
    receiptId: "fresh",
  });
});

const runRelease = (cwd: string, ...args: string[]) =>
  execFileSync(
    process.execPath,
    [resolve("scripts/catalog-release.mjs"), ...args],
    {
      cwd,
      encoding: "utf8",
      stdio: "pipe",
    },
  ).trim();
const release = (...args: string[]) => runRelease(process.cwd(), ...args);

test("M2c-05/08 | a parameter-only OpenAPI change blocks archive and restore", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "hodeconnect-contract-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const path of [
    "contracts/catalog/examples.json",
    "contracts/catalog/uptimefinch.lock.json",
    "contracts/examples/incident.json",
    "contracts/openapi.yaml",
  ]) {
    const target = join(dir, path);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(path, target);
  }
  const archive = runRelease(dir, "archive");
  const original = JSON.parse(runRelease(dir, "inspect"));
  const path = join(dir, "contracts/openapi.yaml");
  const spec = readFileSync(path, "utf8");
  const edited = spec.replace(
    "name: Idempotency-Key",
    "name: Revised-Idempotency-Key",
  );
  assert.notEqual(edited, spec);
  writeFileSync(path, edited);
  const changed = JSON.parse(runRelease(dir, "inspect"));
  assert.notEqual(changed.openapiDigest, original.openapiDigest);
  assert.deepEqual(
    { ...changed, openapiDigest: original.openapiDigest },
    original,
  );
  assert.throws(() => runRelease(dir, "archive"), { status: 1 });
  assert.throws(() => runRelease(dir, "restore", archive, "3"), { status: 1 });
  // Even a matching working directory lock must agree with the compiled runtime.
  writeFileSync(
    join(dir, "contracts/catalog/uptimefinch.lock.json"),
    JSON.stringify(changed),
  );
  const source = JSON.parse(readFileSync(archive, "utf8"));
  writeFileSync(archive, JSON.stringify({ ...source, manifest: changed }));
  assert.throws(() => runRelease(dir, "archive"), { status: 1 });
  assert.throws(() => runRelease(dir, "restore", archive, "3"), { status: 1 });

  // Keep OpenAPI intact while changing the profile, archive and input lock together.
  writeFileSync(path, spec);
  source.profile.catalog.brands[0].name = "Changed";
  writeFileSync(
    join(dir, "contracts/catalog/examples.json"),
    JSON.stringify([source.profile]),
  );
  const altered = JSON.parse(runRelease(dir, "inspect"));
  assert.equal(altered.openapiDigest, original.openapiDigest);
  assert.notEqual(altered.profileDigest, original.profileDigest);
  writeFileSync(
    join(dir, "contracts/catalog/uptimefinch.lock.json"),
    JSON.stringify(altered),
  );
  writeFileSync(archive, JSON.stringify({ ...source, manifest: altered }));
  assert.throws(() => runRelease(dir, "archive"), { status: 1 });
  assert.throws(() => runRelease(dir, "restore", archive, "3"), { status: 1 });
});

test("M2c-08 | archive validation, disabled restore, scoped reauthorization and independent third service", async (t) => {
  const file = (path: string) => {
    const dir = dirname(path);
    assert.equal(dirname(dir), resolve(".local"));
    assert.match(basename(dir), /^catalog-release-[a-zA-Z0-9]+$/);
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    assert.equal(statSync(path).mode & 0o077, 0);
    return readFileSync(path, "utf8");
  };
  const archivePath = release("archive");
  const contents = file(archivePath);
  assert.doesNotMatch(
    contents,
    /credential|recipient@|oncall@|inc_01ABC|sha256|HC_/i,
  );
  assert.deepEqual(
    JSON.parse(contents).manifest,
    JSON.parse(release("inspect")),
  );
  const damaged = join(dirname(archivePath), "damaged.json");
  const link = join(dirname(archivePath), "link.json");
  symlinkSync(archivePath, link);
  assert.throws(() => release("restore", link, "3"), { status: 1 });
  const limit = 512 * 1024;
  const padded = contents + " ".repeat(limit - Buffer.byteLength(contents));
  writeFileSync(damaged, padded, { mode: 0o600 });
  file(release("restore", damaged, "3"));
  writeFileSync(damaged, padded + " ");
  assert.throws(() => release("restore", damaged, "3"), { status: 1 });
  writeFileSync(damaged, contents.replace("pulse-1", "pulse-2"), {
    mode: 0o600,
  });
  for (const [path, generation] of [
    [damaged, "3"],
    [archivePath, "1"],
    [archivePath, "2147483646"],
    [archivePath, "2147483647"],
  ] as const)
    assert.throws(() => release("restore", path, generation));
  const last = file(release("restore", archivePath, "2147483645"));
  assert.equal(JSON.parse(last).catalog.generation, 2147483646);
  const restored = file(release("restore", archivePath, "3"));
  assert.doesNotMatch(restored, /credential/i);
  const fromFixture = (raw: string) =>
    registry([
      {
        ...z.record(z.string(), z.unknown()).parse(decode(Buffer.from(raw))),
        credentials: [credential(randomToken())],
      },
    ])[0]!;
  const third = fromFixture(
    readFileSync("contracts/catalog/third.json", "utf8"),
  );
  const disabled = fromFixture(restored);
  assert.equal(disabled.enabled, false);
  assert.deepEqual(disabled.catalog!.grants, []);
  assert.equal(disabled.catalog!.generation, 4);
  const base = registry([
    { ...profiles[1], credentials: [credential(randomToken())] },
  ])[0]!;
  assert.equal(scope(base), scope(disabled));
  const revoked = structuredClone(base);
  revoked.catalog!.generation = 3;
  revoked.catalog!.grants = [];
  // Keep the offline admission and immediate claim on one clock. The
  // container's primary clock may trail the host by a few milliseconds.
  const now = Date.now();
  const clock = () => now;
  const store = new Store(pool, vault, clock);
  const key = randomToken();
  const body = { ...message("incident"), expiresAt: iso(now + 600000) };
  await store.ready(base);
  await store.ready(third);
  const first = await store.submit(principal(base), body, key);
  const waiting = [first.id];
  for (let i = 0; i < 16; i++) {
    const queued = await store.submit(
      principal(base),
      { ...body, to: { address: "member" + i + "@example.org" } },
      randomToken(),
    );
    waiting.push(queued.id);
  }
  const independent = await store.submit(principal(third), body, key);
  assert.notEqual(first.id, independent.id);
  await assert.rejects(store.get(principal(third), first.id), { status: 404 });
  await store.ready(revoked);
  await assert.rejects(store.claim(base), { status: 503 });
  assert.equal(await store.claim(revoked), undefined);
  const states = await Promise.all(
    waiting.map((id) => store.get(principal(revoked), id)),
  );
  assert.equal(states.filter((m) => m.state === "failed").length, 16);
  assert.equal(states.filter((m) => m.state === "queued").length, 1);
  const separateMail = await store.claim(third);
  assert(separateMail);
  assert(separateMail.text.startsWith("Sample Operations"));
  assert(!separateMail.html.includes("UptimeFinch"));
  await store.settle(third, separateMail, {
    outcome: "accepted",
    receiptId: "independent",
  });

  await store.ready(disabled);
  await assert.rejects(store.claim(revoked), { status: 503 });
  assert.equal(await store.claim(disabled), undefined);
  await assert.rejects(store.submit(principal(disabled), body, randomToken()), {
    status: 403,
  });

  // A new synthetic approval authorizes only English, independently of the archive.
  const recovered = registry([
    {
      ...disabled,
      enabled: true,
      catalog: {
        ...disabled.catalog,
        generation: 5,
        grants: [
          {
            brand: "uptimefinch-brand-2",
            template: "uptimefinch-copy-2",
            locales: ["en-US"],
            state: "active",
          },
        ],
      },
    },
  ])[0]!;
  const worker = new Store(pool, vault, clock);
  await worker.ready(recovered);
  await assert.rejects(store.ready(disabled), { status: 503 });
  assert.deepEqual(
    (await worker.describe(principal(recovered))).templates[0]?.locales,
    ["en-US"],
  );
  const unapproved = structuredClone(body);
  unapproved.template.locale = "tr-TR";
  await assert.rejects(
    worker.submit(principal(recovered), unapproved, randomToken()),
    { status: 403 },
  );
  assert.equal(
    (await worker.submit(principal(recovered), body, key)).id,
    first.id,
  );
  assert.equal(await worker.claim(recovered), undefined);
  for (const id of waiting)
    assert.equal((await worker.get(principal(recovered), id)).state, "failed");
  await worker.submit(principal(recovered), body, randomToken());
  const mail = await worker.claim(recovered);
  assert(mail);
  assert.equal(mail.html, render(base, body, "preview").html);
  await worker.settle(recovered, mail, {
    outcome: "accepted",
    receiptId: "recovered",
  });
});

test("M2-09 | localized copy preserves punctuation and rejects embedded links", () => {
  function valid(body: string) {
    const copy = { subject: "Update", body };
    return translations.safeParse({ "en-US": copy, "tr-TR": copy }).success;
  }
  for (const body of [
    "Status: ready",
    "Saat 13:45",
    "a".repeat(1000),
    "Durum (v2.1)",
  ])
    assert(valid(body));
  for (const body of [
    "a+1.2-test:next",
    "mailto: ",
    "www.example",
    "örnek.şirket",
    "a@b",
    "https: adres",
    "see //host",
  ])
    assert(!valid(body));
});
