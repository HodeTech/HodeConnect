import { after, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
import { render } from "../src/messages/render.js";
import { sealCatalogProfile } from "../src/storage/catalog.js";
import { Store } from "../src/storage/store.js";
import { dispatch } from "../src/delivery/worker.js";
import { Sink } from "../src/delivery/sink.js";

const pool = new Pool({
  connectionString: process.env.HM_DB!,
  statement_timeout: 5000,
});
const vault = new Vault(Buffer.from(process.env.HM_MASTER!, "base64url"));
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
  return { token, app, catalog };
}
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
  other.catalog!.brands[0]!.name = "Second Service";
  other.catalog!.brands[0]!.domain = "second.example.org";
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
