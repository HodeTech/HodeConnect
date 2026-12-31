import { tx } from "../dist/src/staff/common.js";
import assert from "node:assert/strict";
import { effectiveRights } from "../staff/applications.js";
import {
  readFileSync,
  existsSync,
  realpathSync,
  lstatSync,
  readdirSync,
  writeFileSync,
  chmodSync,
  rmSync,
} from "node:fs";
import { execFileSync, fork } from "node:child_process";
import { tmpdir } from "node:os";
import { labURL, verifyLab } from "./upgrade-check.mjs";
import { basename, dirname, join } from "node:path";
import { once } from "node:events";
import { createServer } from "node:https";
import { Pool } from "pg";
import { customFetch, calculatePKCECodeChallenge } from "openid-client";
import { generateKeyPair, exportJWK, SignJWT } from "jose";
import { chromium } from "playwright-core";
import { createExplorer } from "../dist/scripts/explorer/server.js";
import { Identity, provider } from "../dist/src/staff/oidc.js";
import { status as platformStatus } from "../dist/src/platform/status.js";
import { Service } from "../dist/src/staff/service.js";
import { assets } from "../dist/src/staff/assets.js";
import { panel } from "../dist/src/staff/http.js";
import { synchronize } from "../dist/src/staff/sync.js";
import { login } from "../dist/src/staff/session.js";
import { Vault } from "../dist/src/access/vault.js";
import { Work } from "../dist/src/staff/work.js";
import {
  randomToken,
  scope as full,
  digest,
} from "../dist/src/access/registry.js";
const dir = dirname(process.env.HC_REGISTRY);
assert.equal(join(dir, "registry.json"), process.env.HC_REGISTRY);
assert.match(basename(dir), /^hodeconnect-pilot-[a-zA-Z0-9]{6}$/);
assert.equal(dirname(realpathSync(dir)), realpathSync(tmpdir()));
const labStat = lstatSync(dir);
assert(
  labStat.isDirectory() &&
    labStat.uid === process.getuid() &&
    !(labStat.mode & 0o077),
);
assert.deepEqual(readdirSync(dir), []);
const fixture = JSON.parse(
  readFileSync("contracts/catalog/console.json", "utf8"),
);
const scope = full(fixture),
  token = randomToken(),
  writer = randomToken(),
  studioToken = randomToken(),
  trialToken = randomToken(),
  app = {
    ...fixture,
    messaging: {
      revision: 1,
      copies: true,
      managed: true,
      schedule: true,
      validitySeconds: 3600,
      defaultProfile: "service",
      defaultAddress: fixture.from.alerts,
      classifications: [{ key: "report", version: "2" }],
      senders: [
        {
          profile: "service",
          class: "notification",
          address: fixture.from.alerts,
          transport: "alerts",
        },
        ...(["portal", "portal-check"].includes(process.argv[2])
          ? [
              {
                profile: "service",
                class: "notification",
                address: "notify@example.org",
                transport: "alerts",
              },
            ]
          : []),
      ],
    },
    ...(["portal", "portal-check"].includes(process.argv[2]) && {
      route: { type: "sink", aliases: { alerts: ["notify@example.org"] } },
    }),
    credentials: [
      {
        apiVersion: 2,
        sha256: digest(writer),
        batch: true,
        expiresAt: new Date(Date.now() + 3600000).toISOString(),
        scopes: [
          "messages.write",
          "messages.read",
          "messages.cancel",
          "events.read",
        ],
      },
      {
        apiVersion: 2,
        sha256: digest(token),
        expiresAt: new Date(Date.now() + 3600000).toISOString(),
        scopes: ["templates.manage"],
      },
      ...[
        [studioToken, "templates.manage"],
        [trialToken, "messages.write"],
      ].map(([value, right]) => ({
        apiVersion: 2,
        sha256: digest(value),
        scopes: [right],
        expiresAt: new Date(Date.now() + 3600000).toISOString(),
      })),
      ...[
        "messages.write",
        "messages.read",
        "messages.cancel",
        "events.read",
      ].map((right) => ({
        apiVersion: 2,
        sha256: digest(randomToken()),
        expiresAt: new Date(Date.now() + 3600000).toISOString(),
        scopes: [right],
      })),
    ],
  };
assert.equal(app.route.type, "sink");
const demo = process.argv[2] === "portal",
  bench = process.argv[2] === "portal-bench";
const products =
  demo || process.argv[2] === "portal-check"
    ? JSON.parse(readFileSync("contracts/catalog/examples.json", "utf8"))
        .filter(({ project }) => ["relavium", "uptimefinch"].includes(project))
        .map((product) => {
          assert.equal(product.route.type, "sink");
          const secret = randomToken(),
            probe = randomToken();
          const credential = { ...app.credentials[1], sha256: digest(secret) };
          return {
            app: {
              ...product,
              deliveryTest: {
                recipient: "probe@example.org",
                credential: digest(probe),
              },
              messaging: {
                revision: 1,
                managed: true,
                schedule: true,
                copies: false,
                portability: true,
                validitySeconds: 3600,
                senders: [
                  {
                    profile: "receipts",
                    address: Object.values(product.from)[0],
                    transport: Object.keys(product.from)[0],
                    class: "transactional",
                  },
                  ...Object.entries(product.from).map(
                    ([transport, address]) => ({
                      profile: transport,
                      transport,
                      address,
                      class: "notification",
                    }),
                  ),
                ],
              },
              credentials: [
                credential,
                {
                  ...credential,
                  sha256: digest(randomToken()),
                  scopes: ["events.read"],
                },
                {
                  ...credential,
                  sha256: digest(randomToken()),
                  scopes: ["events.read"],
                  notifications: digest(randomToken()),
                },
                {
                  ...credential,
                  sha256: digest(probe),
                  scopes: ["messages.write"],
                },
              ],
            },
            token: secret,
            probe,
          };
        })
    : [];
function commercialExample() {
  const token = randomToken();
  const address = "updates@news.example.org";
  const credentials = [
    "templates.manage",
    "messages.write",
    "messages.read",
    "messages.cancel",
    "events.read",
  ].map((right) => ({
    apiVersion: 2,
    scopes: [right],
    sha256: digest(right === "templates.manage" ? token : randomToken()),
    expiresAt: new Date(Date.now() + 3600000).toISOString(),
    ...(right === "messages.write" && { profiles: ["news"] }),
  }));
  return {
    token,
    app: {
      organization: app.organization,
      project: "newsletter",
      app: "updates",
      environment: "development",
      enabled: true,
      sharedSafety: true,
      from: { alerts: address },
      route: {
        type: "sink",
        commercial: true,
        oneClickOrigins: ["https://news.example.org"],
      },
      messaging: {
        revision: 1,
        managed: true,
        schedule: false,
        copies: false,
        validitySeconds: 600,
        senders: [
          { profile: "news", class: "marketing", address, transport: "alerts" },
        ],
      },
      credentials,
    },
  };
}
const applications = [
  { app, token },
  ...(products.length ? [commercialExample()] : []),
  ...products,
];
const scopes = applications.map(({ app }) => full(app));
const pools = [
  "HC_PANEL_DB",
  "HC_SYNC_DB",
  "HC_REPORTS_DB",
  "HC_CONTROL_DB",
].map((key) => new Pool({ connectionString: process.env[key], max: 20 }));
const [db, sync, reports, operator] = pools;
const labDb = new Pool({ connectionString: process.env.HC_DB });
pools.push(labDb);
async function confirmLab() {
  const endpoint = labURL(process.env.HC_DB, "hodeconnect");
  const logins = [
    "hc_panel",
    "hc_sync",
    "hm_reports",
    "hm_operator",
    "hodeconnect",
  ];
  for (const [i, pool] of pools.entries()) {
    labURL(pool.options.connectionString, logins[i], endpoint.port);
    await verifyLab(pool, process.env.HC_LAB_NONCE, logins[i]);
  }
}
const names = {
  admin: "Ece Deniz",
  backup: "Ali Işık",
  approver: "Selin Kaya",
  guest: "Can Derin",
  operations: "Zeynep Ekin",
  editor: "Aslı Pınar",
  finance: "Ada Mutlu",
  support: "Eren Uzun",
};
const subjects = Object.keys(names);
const people = subjects.map((sub) => ({
  sub,
  label: names[sub],
  factor: 1,
  scopes,
}));
if (bench)
  while (people.length < 10000)
    people.push({
      sub: "sample" + people.length,
      label: "Test " + people.length,
      factor: 1,
      scopes: [scope],
    });
const issuer = "https://login.test.example.org/realms/test",
  generation = crypto.randomUUID(),
  boundary = { issuer, generation, scopes };
const until = new Date(Date.now() + 3600000).toISOString();
let sequence = 0;
async function update() {
  const first = !sequence;
  await synchronize(sync, boundary, {
    issuer,
    generation,
    people,
    sequence: ++sequence,
    creators: scopes.map((scope) => ({ scope, sub: "admin", until })),
    at: new Date(Date.now() - 1000).toISOString(),
    reason: "LAB-1",
    ...(first
      ? {
          setup: scopes.map((s) => ({
            scope: s,
            admins: ["admin", "backup"],
            ...(s === scope ? { approver: "approver" } : {}),
          })),
        }
      : {}),
  });
  if (first) {
    const connection = await labDb.connect();
    try {
      await verifyLab(connection, process.env.HC_LAB_NONCE, "hodeconnect");
      await connection.query(
        "update staff.install set readonly=false where readonly",
      );
    } finally {
      connection.release(true);
    }
  }
  if (first)
    await db.query(
      `insert into staff.member(scope,person,role,status) select $1,id,subject::staff.staff_role,'active' from staff.person where subject=any($2)`,
      [scope, ["operations", "editor", "finance", "support"]],
    );
}
let browser, portal, idp, api, interval, explorer;
async function listen(server, port = 0, protocol = "https") {
  try {
    server.listen(port, "127.0.0.1");
    await once(server, "listening");
  } catch (error) {
    if (!port || error.code !== "EADDRINUSE") throw error;
    if (demo)
      console.warn(
        "Port " +
          port +
          " kullanımda. Bu oturum için terminaldeki adresleri ayrı bir tarayıcı profilinde açın.",
      );
    return listen(server, 0, protocol);
  }
  return protocol + "://127.0.0.1:" + server.address().port;
}
const appUI = assets();
async function run() {
  await confirmLab();
  await update();
  if (bench) {
    const service = new Service(db, boundary, new Map());
    const tokens = await Promise.all(
      Array.from({ length: 20 }, () =>
        login(db, boundary, "admin", Math.floor(Date.now() / 1000), ""),
      ),
    );
    const results = [];
    await Promise.all(
      tokens.map(async (session) => {
        for (let i = 0; i < 50; i++) {
          const started = performance.now();
          const page = await service.execute(session, {
            scope,
            command: {
              action: "members",
              search: i % 2 ? "Test" : "",
              status: "all",
            },
          });
          assert.equal(page.body.items.length, 50);
          results.push(performance.now() - started);
        }
      }),
    );
    results.sort((a, b) => a - b);
    const stream = await labDb.connect();
    try {
      await stream.query("begin");
      await stream.query("select set_config('hodeconnect.scope',$1,true)", [
        scope,
      ]);
      await stream.query(
        "insert into hm_stream(scope,key_check,safety) values($1,'bench',false)",
        [scope],
      );
      await stream.query("commit");
    } finally {
      stream.release(true);
    }
    const panelDb = await db.connect();
    try {
      await panelDb.query("begin");
      const admin = (
        await panelDb.query("select id from staff.person where subject='admin'")
      ).rows[0].id;
      await panelDb.query(
        "select set_config('hc.anchor',$1,true),set_config('hc.creator',$2,true)",
        [scope, admin],
      );
      await panelDb.query(
        `insert into staff.application(scope,anchor,creator,revision,phase)
       select 'hodetech/sample/app-'||lpad(i::text,5,'0')||'/development',$1,$2,1,'draft' from generate_series(1,10000) i`,
        [scope, admin],
      );
      await panelDb.query(
        `with ops as (insert into staff.operation(id,actor,scope,fingerprint,state,result)
       select gen_random_uuid(),creator,anchor,scope,'applied','{}'::jsonb from staff.application returning *)
       insert into staff.proposal select fingerprint,1,$1,id,'{"name":"Benchmark","route":"sink"}','draft','fixture' from ops`,
        [generation],
      );
      await panelDb.query("commit");
    } finally {
      panelDb.release(true);
    }
    const work = new Work(
      app,
      "",
      reports,
      operator,
      () => [],
      async () => {
        throw new Error("Invalid portal-check state");
      },
    );
    const listing = new Service(db, boundary, new Map([[scope, work]]));
    const times = [];
    await Promise.all(
      tokens.map(async (session) => {
        let after;
        for (let i = 0; i < 50; i++) {
          const start = performance.now();
          const page = await listing.execute(session, {
            scope,
            command: { action: "applicationStatus", after },
          });
          times.push(performance.now() - start);
          assert.equal(page.body.items.length, 20);
          after = page.body.items.at(-1).scope;
        }
      }),
    );
    times.sort((a, b) => a - b);
    console.log({
      applicationReads: times.length,
      applicationP95ms: times[949],
    });
    const before = performance.now();
    people.splice(subjects.length);
    await update();
    console.log({
      reads: results.length,
      p95ms: results[949],
      offboardingMs: performance.now() - before,
    });
    return;
  }
  interval = setInterval(
    () => update().catch(() => console.error("Synthetic sync unavailable")),
    20000,
  );
  writeFileSync(
    process.env.HC_REGISTRY,
    JSON.stringify(applications.map(({ app }) => app)),
    {
      flag: "wx",
      mode: 0o600,
    },
  );
  api = fork("dist/src/main.js", [], {
    env: {
      HC_REGISTRY: process.env.HC_REGISTRY,
      HC_DB: process.env.HC_DB,
      HC_MASTER: process.env.HC_MASTER,
      HC_PORT: "0",
      HC_MODE: "all",
    },
  });
  const ready = await Promise.race([once(api, "message"), once(api, "exit")]);
  assert.ok(ready[0]?.port);
  explorer = createExplorer(
    { ...app, credentials: app.credentials.slice(0, 2) },
    writer,
    ready[0].port,
    token,
  );
  const consoleOrigin = await listen(explorer, demo ? 3141 : 0, "http");
  const services = new Map(
    applications.map(({ app, token, probe }) => [
      full(app),
      new Work(
        app,
        "",
        reports,
        operator,
        () => [],
        (path, options) =>
          fetch("http://127.0.0.1:" + ready[0].port + path, options),
        undefined,
        undefined,
        { editor: token, trial: full(app) === scope ? trialToken : probe },
        Vault.recipientLookup(
          full(app),
          new Vault(
            Buffer.from(process.env.HC_MASTER, "base64url"),
          ).intakeMaterial(full(app)).recipient,
        ),
      ),
    ]),
  );
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const key = { ...(await exportJWK(publicKey)), alg: "RS256", kid: "demo" };
  execFileSync(
    "/usr/bin/openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-days",
      "1",
      "-subj",
      "/CN=127.0.0.1",
      "-keyout",
      join(dir, "tls.key"),
      "-out",
      join(dir, "tls.crt"),
    ],
    { stdio: "ignore", env: { PATH: "/usr/bin:/bin" } },
  );
  chmodSync(join(dir, "tls.key"), 0o600);
  const tls = {
    key: readFileSync(join(dir, "tls.key")),
    cert: readFileSync(join(dir, "tls.crt")),
  };
  rmSync(join(dir, "tls.key"));
  const codes = new Map();
  const config = provider(issuer, "portal", "synthetic");
  config[customFetch] = async (url, options) => {
    if (url.endsWith("/certs")) return Response.json({ keys: [key] });
    const form = new URLSearchParams(String(options.body)),
      code = form.get("code"),
      entry = codes.get(code);
    codes.delete(code);
    assert.ok(entry);
    assert.equal(
      await calculatePKCECodeChallenge(form.get("code_verifier")),
      entry.challenge,
    );
    const jwt = await new SignJWT({
      nonce: entry.nonce,
      acr: "hc-webauthn",
      auth_time: Math.floor(Date.now() / 1000),
    })
      .setProtectedHeader({ alg: "RS256", kid: "demo" })
      .setIssuer(issuer)
      .setAudience("portal")
      .setSubject(entry.sub)
      .setIssuedAt()
      .setExpirationTime("2m")
      .sign(privateKey);
    return Response.json({
      id_token: jwt,
      access_token: "synthetic",
      token_type: "Bearer",
    });
  };
  const flows = new Map();
  idp = createServer(tls, (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; frame-ancestors 'none'",
    );
    if (req.headers.host !== new URL(providerOrigin).host)
      return res.writeHead(403).end();
    const url = new URL(req.url, providerOrigin);
    const flow = flows.get(url.pathname);
    if (!flow || flow.until < Date.now()) return res.writeHead(404).end();
    const sub = url.searchParams.get("sub");
    if (!subjects.includes(sub)) {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      return res.end(
        "<h1>HodeConnect · Yalnızca sentetik hesaplar</h1>" +
          subjects
            .map(
              (s) =>
                '<p><a href="?sub=' +
                s +
                '">' +
                names[s] +
                " · " +
                s +
                "</a></p>",
            )
            .join(""),
      );
    }
    flows.delete(url.pathname);
    const code = randomToken();
    codes.set(code, { ...flow, sub });
    const dest = new URL(redirect);
    dest.searchParams.set("code", code);
    dest.searchParams.set("state", flow.state);
    res.writeHead(303, { location: dest.href }).end();
  });
  const providerOrigin = await listen(idp);
  let redirect;
  const handler = {
    start: async () => {
      const { handle, url } = await identity.start();
      const path = "/" + randomToken();
      const params = url.searchParams;
      flows.set(path, {
        state: params.get("state"),
        nonce: params.get("nonce"),
        challenge: params.get("code_challenge"),
        until: Date.now() + 180000,
      });
      return { handle, url: new URL(path, providerOrigin) };
    },
    finish: (...args) => identity.finish(...args),
  };
  // Allocate an ephemeral TLS listener before constructing its fixed callback.
  portal = createServer(tls);
  // In browser tests occupy the preferred port with our own IdP. Its
  // listener must survive and the callback must use the actual portal port.
  const preferred = process.argv[2] === "portal-check" ? idp.address().port : 0;
  const origin = await listen(portal, demo ? 3143 : preferred);
  assert.notEqual(origin, providerOrigin);
  redirect = origin + "/staff/v1/callback";
  const identity = new Identity(db, boundary, config, redirect);
  const PortalService =
    process.argv[2] === "portal-check"
      ? (await import("../dist/test/staff-wire.js")).CheckedService
      : Service;
  let health = null;
  const replica = () =>
    panel(
      tls,
      origin,
      handler,
      new PortalService(db, boundary, services, () =>
        platformStatus(health, "a".repeat(64), services.size),
      ),
      appUI,
    ).listeners("request")[0];
  const handlers = [replica(), replica()];
  let count = 0;
  portal.on("request", (req, res) => handlers[count++ % 2](req, res));
  if (demo) {
    // Seed disposable, loopback-only data through the normal v2 APIs.
    assert.equal(app.route.type, "sink");
    const example = async (path, token, body) => {
      const response = await fetch(
        "http://127.0.0.1:" + ready[0].port + "/v2/" + path,
        {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(5000),
          headers: {
            authorization: "Bearer " + token,
            "x-hodeconnect-expected-scope": scope,
            "content-type": "application/json",
            ...(path === "messages"
              ? { "idempotency-key": crypto.randomUUID() }
              : {}),
          },
          body: JSON.stringify(body),
        },
      );
      await response.arrayBuffer();
      assert.ok(response.ok, "Demo " + path + " failed: " + response.status);
    };
    for (const [i, address] of [
      "reader@example.org",
      "team@example.org",
      "reader@example.org",
    ].entries())
      await example("messages", writer, {
        to: [{ address }],
        content: { subject: "HodeConnect demo", text: "Synthetic example" },
        ...(i === 1 && {
          sender: { profile: "service", address: "notify@example.org" },
        }),
        ...(i === 2 && {
          sendAt: new Date(Date.now() + 1800000)
            .toISOString()
            .replace(/\.\d{3}Z$/, "Z"),
        }),
      });
    await example("template-library", token, {
      action: "draft",
      operation: crypto.randomUUID(),
      revision: 0,
      definition: {
        key: "demo_report",
        contractVersion: 1,
        name: "Haftalık rapor",
        class: "notification",
        defaultLocale: "tr",
        variables: {
          type: "object",
          properties: { title: { type: "string" } },
          required: ["title"],
          additionalProperties: false,
        },
        translations: {
          tr: { subject: "{{title}}", text: "Haftalık özet · {{title}}" },
          en: { subject: "{{title}}", text: "Weekly summary · {{title}}" },
        },
      },
    });
  }
  if (demo) {
    console.log("HodeConnect API console · synthetic sink · " + consoleOrigin);
    console.log(
      "HodeConnect · Synthetic portal · " +
        origin +
        " · temporary self-signed TLS",
    );
    await Promise.race([
      once(process, "SIGTERM"),
      once(process, "SIGINT"),
      new Promise((resolve) => setTimeout(resolve, 3600000).unref()),
    ]);
    return;
  }
  async function checkBrowser() {
    const staged = {
      scopes: ["messages.cancel"],
      expiresAt: new Date(Date.now() + 60000).toISOString(),
    };
    const rotation = {
      enabled: true,
      head: {
        mode: "active",
        matches: true,
        unexpired: true,
        expires: staged.expiresAt,
      },
      keys: [
        { ...staged, id: "current", revoked: true },
        { ...staged, id: "standby" },
        { ...staged, id: "previous" },
      ],
      peers: [
        { key: "current", revoked: true },
        { key: "previous", until: staged.expiresAt },
      ],
    };
    assert.equal(effectiveRights(rotation, Date.now()).size, 0);
    rotation.peers.push({ key: "standby" });
    assert.ok(effectiveRights(rotation, Date.now()).has("messages.cancel"));
    const combinedRights = [
      "messages.write",
      "messages.read",
      "messages.cancel",
      "events.read",
    ];
    const granted = {
      ...rotation,
      keys: combinedRights.map((scope) => ({
        ...staged,
        id: scope,
        scopes: [scope],
      })),
      peers: combinedRights.map((key) => ({ key })),
    };
    assert.ok(
      effectiveRights(granted, Date.now(), false, true).has("messages.write"),
    );
    for (const id of combinedRights.slice(1)) {
      const partial = {
        ...granted,
        peers: granted.peers.filter((x) => x.key !== id),
      };
      assert.ok(
        !effectiveRights(partial, Date.now(), false, true).has(
          "messages.write",
        ),
      );
      assert.ok(effectiveRights(partial, Date.now()).has("messages.write"));
    }
    for (const head of [
      { ...rotation.head, unexpired: false },
      undefined,
      { ...rotation.head, mode: "check" },
      { ...rotation.head, matches: false },
      { ...rotation.head, expires: new Date(0).toISOString() },
    ])
      assert.equal(effectiveRights({ ...rotation, head }, Date.now()).size, 0);
    const unsigned = { ...rotation, head: undefined, peers: [] };
    assert.equal(effectiveRights(unsigned, Date.now()).size, 0);
    assert.ok(
      effectiveRights(unsigned, Date.now(), true).has("messages.cancel"),
    );
    for (const state of [{ enabled: false }, { stopped: true }])
      assert.equal(
        effectiveRights({ ...rotation, ...state }, Date.now()).size,
        0,
      );
    const paused = {
      ...unsigned,
      paused: true,
      keys: [
        ...unsigned.keys,
        { ...staged, id: "write", scopes: ["messages.write"] },
      ],
    };
    assert.deepEqual(
      [...effectiveRights(paused, Date.now(), true)],
      ["messages.cancel"],
    );
    const executablePath = [
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
      "/usr/bin/google-chrome",
      "/usr/bin/chromium",
    ].find(existsSync);
    browser = await chromium.launch({ executablePath, headless: true });
    const errors = [];
    function trackPage(page) {
      page.setDefaultTimeout(10000);
      page.on("pageerror", (e) => {
        errors.push(e.message);
        console.error(e.message);
      });
    }
    async function visit(role, width) {
      const page = await browser.newPage({
        ignoreHTTPSErrors: true,
        viewport: { width, height: 920 },
      });
      trackPage(page);
      if (role === "guest" && width === 320)
        await page.route("**/staff/v1/command", (route) => route.abort(), {
          times: 1,
        });
      await page.goto(origin);
      if (role === "guest" && width === 320) {
        await page.getByText("Tekrar dene").click();
        await page.locator(".signin").waitFor();
        await page.locator("#language").click();
      }
      await page.locator(".signin").click();
      await page.getByText("· " + role, { exact: false }).click();
      await page.locator("nav button").first().waitFor();
      await page.waitForSelector("body:not([aria-busy])");
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
      );
      const cookie = (await page.context().cookies()).find(
        (c) => c.name === "__Host-hc",
      );
      assert.ok(cookie?.secure && cookie.httpOnly && cookie.sameSite === "Lax");
      return page;
    }
    const click = async (page, name) => {
      await page.getByRole("button", { name, exact: true }).click();
      await page.waitForSelector("body:not([aria-busy])");
    };
    const admin = await visit("admin", 1440);
    await admin.locator(".dashboard .fleet").waitFor();
    await admin
      .getByRole("heading", { name: "Yönetebildiğiniz uygulamalar" })
      .waitFor();
    assert.equal(await admin.locator(".platform-health").count(), 0);
    const productOverview = admin.waitForResponse(
      (r) =>
        r.url().endsWith("/staff/v1/command") &&
        r.request().postDataJSON().command.action === "overview",
    );
    await click(admin, "Yenile");
    assert.equal("platform" in (await (await productOverview).json()), false);
    assert.equal(
      await admin.locator(".dashboard .application-choice").count(),
      applications.length,
    );
    const fleetSearch = admin.locator(".fleet-tools input");
    await fleetSearch.fill("no-such-product");
    assert.equal(
      await admin.locator(".dashboard .application-choice:visible").count(),
      0,
    );
    await click(admin, "Filtreleri temizle");
    await admin.getByLabel("Özet dönemi").selectOption("30");
    await admin.waitForSelector("body:not([aria-busy])");
    await admin.getByLabel("Özet dönemi").selectOption("7");
    await admin.waitForSelector("body:not([aria-busy])");
    async function choose(project) {
      const card = admin
        .locator(".application-choice")
        .filter({ hasText: "/" + project + "/" });
      await card.getByRole("button", { name: "Geçiş yap" }).click();
      await Promise.all([
        admin.waitForEvent("domcontentloaded"),
        click(admin, "Uygulamayı aç"),
      ]);
      await admin.locator('nav [data-name="members"]').waitFor();
      await admin.waitForSelector("body:not([aria-busy])");
      assert.ok(
        (await admin.innerText("#scope")).includes("/" + project + "/"),
      );
    }
    if (products.length) {
      await choose("sample");
      await admin
        .locator('nav [data-name="controls"][aria-current="true"]')
        .waitFor();
    }
    if (process.argv[2] === "portal-perf") {
      const { measure } = await import("./portal-perf.mjs");
      await measure(browser, origin, await admin.context().storageState());
      assert.deepEqual(errors, []);
      return;
    }
    let profileFailure = false;
    await admin.locator('nav [data-name="members"]').click();
    await admin.waitForSelector("body:not([aria-busy])");
    async function checkInvitations() {
      if (process.platform === "darwin")
        await admin.screenshot({ path: ".local/portal-members.png" });
      assert.equal(
        await admin
          .locator(".filters button")
          .first()
          .evaluate((e) => e.offsetHeight <= 48),
        true,
      );
      await click(admin, "+ Kullanıcı ekle");
      const details = admin.getByRole("button", { name: "Ekle · Can Derin" });
      await details.press("Enter");
      await admin.keyboard.press("Escape");
      assert.ok(await details.evaluate((e) => document.activeElement === e));
      await details.click();
      const until = new Date(Date.now() + 86400000).toISOString().slice(0, 16);
      await admin.locator("#drawer input[type=datetime-local]").fill(until);
      await admin.getByLabel("İş kaydı").fill("OPS-333");
      await click(admin, "Davet et");
      await click(admin, "Geri");
      await click(admin, "Davet et");
      await click(admin, "Davet oluştur");
      await admin.getByText("Bağlantıyı kopyala").waitFor();
      const guest = await visit("guest", 320);
      await click(guest, "Accept invitation");
      await click(guest, "Accept");
      await guest.getByRole("heading", { name: "Trace a message" }).waitFor();
      const phone = await visit("guest", 768);
      await click(phone, "Hesabım");
      await click(phone, "Oturumu kapat");
      await click(phone, "Oturumu sonlandır");
      await guest.reload();
      await guest.locator(".signin").waitFor();
      const applicant = await visit("guest", 390);
      await click(applicant, "Hesabım");
      await click(applicant, "Rol değişikliği iste");
      assert.equal(
        await applicant
          .locator('select[aria-label="İstenen rol"] option[value="editor"]')
          .count(),
        1,
      );
      await applicant.getByLabel("İstenen rol").selectOption("finance");
      await applicant.getByLabel("İş kaydı").fill("OPS-337");
      await click(applicant, "İncelemeye gönder");
      await applicant.getByText("Talebi geri çek").waitFor();
      const reviewer = await visit("approver", 390);
      await click(reviewer, "English");
      await click(reviewer, "Review · Can Derin");
      await reviewer.getByLabel("Decision ticket").fill("OPS-334");
      if (process.platform === "darwin")
        await reviewer.screenshot({ path: ".local/portal-decision.png" });
      await click(reviewer, "Approve");
      await applicant.reload();
      await applicant.locator(".signin").waitFor();
      await click(admin, "Temizle");
      await admin.getByRole("button", { name: "Düzenle · Can Derin" }).click();
      assert.equal(
        (
          await admin.locator("#drawer input[type=datetime-local]").inputValue()
        ).slice(0, 16),
        until,
      );
      await admin.getByLabel("İş kaydı").fill("OPS-335");
      await click(admin, "Askıya al");
      let dropSave = true,
        invalidSave = true,
        conflictSave = true,
        dropped = false,
        checked = false;
      await admin.route("**/staff/v1/command", async (route) => {
        const { action, subject } = route.request().postDataJSON().command;
        // Preserve the later lost-response drill for the ordinary app.
        if (
          action === "applicationSave" &&
          subject?.split("/")[1] === "newsletter"
        )
          return route.continue();
        if (action === "profile" && profileFailure) {
          profileFailure = false;
          await route.fulfill({ status: 503, json: { error: 503 } });
        } else if (action === "applicationSave" && dropSave) {
          dropSave = false;
          const envelope = route.request().postDataJSON();
          assert.equal(envelope.command.spec.apiVersion, 2);
          const previous = structuredClone(envelope);
          delete previous.command.spec.apiVersion;
          const closed = await route.fetch({ data: previous });
          assert.equal(closed.status(), 422);
          assert.equal((await closed.json()).field, "apiVersion");
          const answer = await route.fetch();
          assert.equal(answer.status(), 200);
          await route.fulfill({ status: 503, json: {} });
        } else if (action === "applicationSave" && invalidSave) {
          invalidSave = false;
          await route.fulfill({
            status: 422,
            json: { error: 422, field: "team" },
          });
        } else if (action === "applicationSave" && conflictSave) {
          conflictSave = false;
          await route.fulfill({ status: 409, json: {} });
        } else if (action === "suspend" && !dropped) {
          const answer = await route.fetch();
          assert.equal(answer.status(), 200);
          dropped = true;
          await route.abort();
        } else if (action === "result" && !checked) {
          checked = true;
          await route.abort();
        } else await route.continue();
      });
      await click(admin, "Askıya al");
      await admin.locator("#pending").waitFor();
      assert.ok(await admin.locator("#drawer #pending").isVisible());
      await admin.keyboard.press("Escape");
      await admin.locator("main #pending").waitFor();
      await click(admin, "Erişim geçmişi");
      await click(admin, "Sonucu kontrol et");
      await click(admin, "Sonucu kontrol et");
      assert.ok(dropped && checked);
      assert.equal(await admin.locator("#pending").isVisible(), false);
      assert.match(await admin.locator("#notice").textContent(), /Uygulandı/);
      await phone.reload();
      await phone.locator(".signin").waitFor();
    }
    await checkInvitations();
    const consolePage = await browser.newPage();
    trackPage(consolePage);
    await consolePage.goto(consoleOrigin);
    // The menu is built before discovery finishes loading the request body.
    await consolePage.waitForSelector("#run:enabled");
    await consolePage.click('[data-op="extensions"]');
    await consolePage.click("#run");
    await consolePage.waitForSelector("#metrics .success");
    assert.deepEqual(
      JSON.parse(await consolePage.textContent("#result")).batch,
      { maxItems: 8, maxBytes: 32768 },
    );
    await consolePage.click('[data-op="batch"]');
    const list = JSON.parse(await consolePage.inputValue("#json"));
    list.items[1].message.to = [];
    await consolePage.fill("#json", JSON.stringify(list));
    await consolePage.click("#run");
    await consolePage.waitForSelector("#actions .failed");
    assert.deepEqual(
      JSON.parse(await consolePage.textContent("#result")).results.map(
        (r) => r.status,
      ),
      [202, 422],
    );
    await consolePage.click('[data-op="submit"]');
    const typed = JSON.parse(await consolePage.inputValue("#json"));
    typed.classification = { key: "report", version: "2" };
    await consolePage.fill("#json", JSON.stringify(typed));
    const accepted = consolePage.waitForResponse(
      consoleOrigin + "/v2/messages",
    );
    await consolePage.click("#run");
    const response = await accepted;
    assert.equal(response.status(), 202);
    const id = (await response.json()).recipients[0].messageId;
    await consolePage.close();
    const explorerPage = await browser.newPage({
      viewport: { width: 390, height: 900 },
    });
    trackPage(explorerPage);
    await explorerPage.goto(consoleOrigin);
    await explorerPage.waitForSelector("#run:enabled");
    const senderChoice = explorerPage.getByLabel("Gönderen adresi");
    const sender = JSON.stringify({
      profile: "service",
      address: "notify@example.org",
    });
    for (const width of [320, 390, 1280]) {
      await explorerPage.setViewportSize({ width, height: 900 });
      await senderChoice.selectOption(sender);
      assert.equal(await senderChoice.inputValue(), sender);
      assert(
        await explorerPage.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
    }

    assert.equal(
      JSON.parse(await explorerPage.inputValue("#json")).sender.address,
      "notify@example.org",
    );
    const aliasResponse = explorerPage.waitForResponse(
      consoleOrigin + "/v2/messages",
    );
    await explorerPage.click("#run");
    assert.equal((await aliasResponse).status(), 202);
    await explorerPage.close();
    async function checkProducts() {
      await admin.locator("nav [data-name=studio]").click();
      assert.equal(
        await admin
          .locator('button[aria-pressed="true"]')
          .filter({ hasText: "Kendi içeriğimi gönder" })
          .count(),
        1,
      );
      await click(admin, "Göndermeden doğrula");
      await admin.getByRole("heading", { name: "Doğrulama geçti" }).waitFor();
      await admin
        .getByRole("button", { name: "Kutuda dene", exact: true })
        .click();
      async function confirmLocal() {
        await admin.fill("#confirm [name=scope]", scope);
        await admin.fill("#confirm [name=reason]", "LAB-392");
        await click(admin, "Onayla");
      }
      await confirmLocal();
      await admin.getByRole("heading", { name: "Kabul makbuzu" }).waitFor();
      const mailbox = admin.locator("details[data-submission]");
      await mailbox
        .getByText("TO · reader@example.org", { exact: true })
        .waitFor();
      for (let step = 0; step < 10; step++) {
        await click(admin, "Durumu yenile");
        if (
          await mailbox.getByText("Teslim edildi", { exact: true }).isVisible()
        )
          break;
        await admin.waitForTimeout(150);
      }
      await mailbox.getByText("Teslim edildi", { exact: true }).waitFor();
      const accepted = await mailbox.getAttribute("data-submission");
      await click(admin, "Şablonlarım");
      await click(admin, "Kendi içeriğimi gönder");
      assert.equal(await mailbox.getAttribute("data-submission"), accepted);
      await click(admin, "Yeni şablon");
      await click(admin, "Önizle");
      await admin.getByRole("heading", { name: "Yeni rapor" }).waitFor();
      const title = admin.locator(".example-fields input").first();
      await title.fill("Yıllık rapor");
      await click(admin, "Önizle");
      await admin.getByRole("heading", { name: "Yıllık rapor" }).waitFor();
      await title.fill("Yeni rapor");
      assert.equal(
        await admin.getByRole("heading", { name: "Yıllık rapor" }).count(),
        0,
      );
      await click(admin, "Önizle");
      await admin.getByRole("heading", { name: "Yeni rapor" }).waitFor();
      await admin.locator("[data-field=studio-language]").fill("fr");
      await click(admin, "Çeviri ekle");
      assert.equal(
        await admin.locator("[data-field=studio-locale]").inputValue(),
        "fr",
      );
      await admin
        .getByRole("button", { name: "Taslağı kaydet", exact: true })
        .click();
      await confirmLocal();
      await admin.getByRole("button", { name: "Yayımla", exact: true }).click();
      await confirmLocal();
      await admin
        .locator(".hc-studio .tag")
        .getByText("Yayında")
        .or(admin.getByText("Yayında", { exact: true }))
        .first()
        .waitFor();
      for (const width of [320, 390, 1024]) {
        await admin.setViewportSize({ width, height: 900 });
        assert(
          await admin.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          "studio " + width,
        );
      }
      await admin.setViewportSize({ width: 1440, height: 920 });
      await click(admin, "Şablonlarım");
      const localFilter = admin.locator(".hc-studio .fleet-tools input");
      await localFilter.fill("no-such-template");
      await admin.getByText("Eşleşme yok", { exact: true }).waitFor();
      await localFilter.fill("");
      await admin
        .getByRole("button", { name: "Kopyadan oluştur" })
        .first()
        .click();
      assert.equal(
        await admin.locator(".hc-studio [data-field=key]").inputValue(),
        "",
      );
      admin.once("dialog", (d) => d.accept());
      await admin.locator("nav [data-name=usage]").click();
      await admin.locator(".hc-stats:visible:not(.hc-health)").waitFor();
      await admin.getByRole("heading", { name: "Uygulama sağlığı" }).waitFor();
      const typeFilter = admin.locator('[data-field="category"]');
      const versionFilter = admin.locator('[data-field="variant"]');
      const csv = admin.getByRole("button", { name: "CSV indir", exact: true });
      await admin
        .getByRole("button", { name: /Şablonsuz · report · v2 · service/ })
        .click();
      await admin.waitForSelector("body:not([aria-busy])");
      assert.equal(await typeFilter.inputValue(), "report");
      assert.equal(await versionFilter.inputValue(), "2");
      assert.equal(
        await admin.locator('[data-field="senderProfile"]').inputValue(),
        "service",
      );
      const download = admin.waitForEvent("download");
      await csv.click();
      const exported = await download;
      const text = readFileSync(await exported.path(), "utf8");
      assert.match(text, /"notification","variant"/);
      assert.match(text, /"direct","report","2"/);
      await exported.delete();
      await versionFilter.fill("0");
      assert.equal(await csv.isDisabled(), true);
      await click(admin, "Uygula");
      assert.equal(await versionFilter.getAttribute("aria-invalid"), "true");
      await click(admin, "Filtreleri temizle");
      assert.equal(await versionFilter.getAttribute("aria-invalid"), null);
      assert.equal(await typeFilter.inputValue(), "");
      await admin.getByText("Kural ekle veya düzenle", { exact: true }).click();
      const ruleScope = admin
        .locator("#view form.hc-fields")
        .getByRole("combobox", { name: "Kapsam", exact: true });
      const ruleType = admin.getByLabel("Bildirim türü anahtarı", {
        exact: true,
      });
      const ruleVersion = admin.getByLabel("Tür sürümü · boşsa tümü", {
        exact: true,
      });
      await ruleScope.selectOption("classified");
      await ruleType.fill("report");
      await ruleVersion.fill("2");
      await admin.getByLabel("Kural adı", { exact: true }).fill("daily");
      await admin.getByLabel("Eşik", { exact: true }).fill("3");
      // An incomplete report filter must not prevent refreshing a saved rule.
      await versionFilter.fill("0");
      await click(admin, "Güncel kullanımı hesapla");
      await admin
        .getByRole("button", { name: "Kuralı ekle", exact: true })
        .click();
      await confirmLocal();
      await admin
        .getByText(/daily · \d+ \/ 3/)
        .first()
        .waitFor();
      assert.equal(await versionFilter.inputValue(), "0");
      assert.equal(await csv.isDisabled(), true);
      await click(admin, "Filtreleri temizle");
      await click(admin, "Düzenle");
      assert.equal(await ruleScope.inputValue(), "classified");
      assert.equal(await ruleType.inputValue(), "report");
      assert.equal(await ruleVersion.inputValue(), "2");
      await click(admin, "Güncel kullanımı hesapla");
      await admin
        .getByRole("button", { name: "Kuralı değiştir", exact: true })
        .waitFor();
      await admin.screenshot({ path: ".local/hc-usage.png", fullPage: true });
      for (const width of [320, 390, 1024]) {
        await admin.setViewportSize({ width, height: 900 });
        assert(
          await admin.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          "usage " + width,
        );
      }
      await admin.setViewportSize({ width: 1440, height: 920 });
      for (const [name, selector] of Object.entries({
        approvals: "#view h1",
        report: "details.breakdown",
        controls: "#view h1",
        studio: ".hc-studio",
        finance: ".invoice",
        find: "#view input",
      })) {
        await admin.locator('nav [data-name="' + name + '"]').click();
        await admin.waitForSelector("body:not([aria-busy])");
        await admin.locator(selector).first().waitFor();
        if (name === "find") {
          await admin.fill(selector, id);
          await admin.press(selector, "Enter");
          await admin.getByText("Teslimat geçmişi", { exact: true }).waitFor();
          await click(admin, "Gönderici veya alıcı");
          const address = admin.getByLabel("Tam alıcı adresi");
          await address.fill(typed.to[0].address.toUpperCase());
          await click(admin, "Adresle ara");
          const hit = admin.getByRole("button", { name: "İzle · " + id });
          await hit.waitFor();
          await admin
            .getByLabel("Gönderici adresi", { exact: true })
            .selectOption(typed.sender?.address ?? fixture.from.alerts);
          await click(admin, "Adresle ara");
          await hit.click();
          await admin.getByText("Teslimat geçmişi", { exact: true }).waitFor();
          await click(admin, "Sonuçlara dön");
          await address.fill("absent@example.org");
          await click(admin, "Adresle ara");
          await admin.getByText(/Eşleşme yok/).waitFor();
          assert.equal(await hit.count(), 0);
        }
        if (process.platform === "darwin")
          await admin.screenshot({ path: ".local/portal-" + name + ".png" });
      }
      await admin.locator('nav [data-name="members"]').click();
      await click(admin, "+ Kullanıcı ekle");
      await click(admin, "Ekle · Can Derin");
      await admin.getByLabel("İş kaydı").fill("OPS-390");
      await click(admin, "Doğrudan ekle");
      await click(admin, "Erişim ver");
      await admin
        .getByRole("button", { name: "Düzenle · Can Derin" })
        .waitFor();
      const resumed = await visit("guest", 390);
      await resumed
        .getByRole("heading", { name: "Maliyet ve mutabakat" })
        .waitFor();
      await click(admin, "Ürün değiştir");
      await choose("newsletter");
      await admin.locator('nav [data-name="controls"]').click();
      await admin
        .locator('.application-sections [data-section="senders"]')
        .click();
      await admin.getByRole("heading", { name: "Ticari taşıma" }).waitFor();
      await admin
        .getByText("https://news.example.org", { exact: true })
        .waitFor();
      await admin.setViewportSize({ width: 320, height: 900 });
      assert.ok(
        await admin.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      if (process.platform === "darwin")
        await admin
          .locator(".app-content")
          .screenshot({ path: ".local/portal-commercial.png" });
      await admin.setViewportSize({ width: 1440, height: 900 });
      await click(admin, "Genel bakış");
      await click(admin, "Ayarları düzenle");
      for (const name of ["purpose", "team", "backup"])
        await admin.fill("#view [name=" + name + "]", "Operations");
      await click(admin, "İleri");
      assert.equal(
        await admin.locator("[name=new-class]").inputValue(),
        "marketing",
      );
      assert.equal(await admin.locator("[name=new-class] option").count(), 1);
      await click(admin, "İleri");
      for (const right of [
        "messages.write",
        "messages.read",
        "messages.cancel",
        "events.read",
      ])
        await admin
          .locator("label.permission")
          .filter({ hasText: right })
          .click();
      await click(admin, "İleri");
      await admin
        .getByRole("button", { name: "Yayın talebi kaydet", exact: true })
        .click();
      await admin.fill(
        "#confirm [name=scope]",
        full(applications.find((x) => x.app.project === "newsletter").app),
      );
      await admin.fill("#confirm [name=reason]", "LAB-717");
      // A binding published after the editor opened must surface the real
      // staff HTTP error. Only the read-side entitlement snapshot is staged.
      const newsScope = full(
        applications.find((x) => x.app.project === "newsletter").app,
      );
      const work = services.get(newsScope);
      const original = work.entitlements;
      work.entitlements = async () => ({
        ...(await original.call(work)),
        head: { mode: "check", unexpired: true },
      });
      const held = admin.waitForResponse(
        (r) => r.url().endsWith("/staff/v1/command") && r.status() === 423,
      );
      await click(admin, "Onayla");
      assert.equal((await (await held).json()).field, "publication");
      await admin
        .getByText(/Duraklatmak ayar kilidini açmaz/)
        .first()
        .waitFor();
      assert.ok(
        await admin
          .getByRole("button", { name: "Yayın talebi kaydet", exact: true })
          .isDisabled(),
      );
      work.entitlements = original;
      await click(admin, "Kilidi yeniden kontrol et");
      await admin
        .getByRole("button", { name: "Yayın talebi kaydet", exact: true })
        .click();
      await admin.fill("#confirm [name=scope]", newsScope);
      await admin.fill("#confirm [name=reason]", "LAB-718");
      await click(admin, "Onayla");
      await admin
        .getByText("Yayın bekliyor", { exact: true })
        .first()
        .waitFor();
      await admin.locator('nav [data-name="studio"]').click();
      await click(admin, "Yeni şablon");
      assert.equal(
        await admin.getByLabel("Sınıf", { exact: true }).inputValue(),
        "marketing",
      );
      await admin.setViewportSize({ width: 320, height: 900 });
      await click(admin, "Önizle");
      await admin.getByRole("heading", { name: "Yeni rapor" }).waitFor();
      assert.ok(
        await admin.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      for (const action of ["Taslağı kaydet", "Yayımla"]) {
        await admin.getByRole("button", { name: action, exact: true }).click();
        await admin.fill("#confirm [name=scope]", newsScope);
        await admin.fill("#confirm [name=reason]", "LAB-719");
        await click(admin, "Onayla");
      }
      await admin.getByText("Yayında", { exact: true }).first().waitFor();
      await admin.setViewportSize({ width: 1440, height: 900 });
      for (const { app: product } of products) {
        await click(admin, "Ürün değiştir");
        await choose(product.project);
        await admin.locator('nav [data-name="studio"]').click();
        await admin.locator(".hc-studio").waitFor();
        assert.equal(
          await admin.locator('nav [data-name="library"]').count(),
          0,
        );
      }
    }
    await checkProducts();
    const confirmAdmin = async () => {
      await admin.fill("#confirm [name=scope]", full(products.at(-1).app));
      await admin.fill("#confirm [name=reason]", "LAB-391");
      await click(admin, "Onayla");
    };
    async function checkRoutes() {
      await admin.locator('nav [data-name="controls"]').click();
      await click(admin, "Sağlayıcılar");
      const workspace = admin.locator(".provider-workspace");
      const pick = admin.getByLabel("receipts", { exact: true });
      const base = admin.getByLabel("Uygulama varsayılanı", { exact: true });
      const save = async () => {
        await admin
          .getByRole("button", { name: "Değişiklikleri uygula", exact: true })
          .click();
        await confirmAdmin();
      };
      const version = (n) =>
        workspace.getByText(new RegExp("^v" + n + " · ")).waitFor();
      await click(admin, "Bağlantıyı kontrol et");
      await workspace.getByText(/API ve rota kontrolü geçti/).waitFor();
      await click(admin, "+ Sağlayıcı ekle");
      await base.selectOption("zoho");
      await workspace.getByText(/Uyumsuz adresleri düzeltin/).waitFor();
      assert.ok(
        await admin
          .getByRole("button", { name: "Değişiklikleri uygula" })
          .isDisabled(),
      );
      await base.selectOption("primary");
      await pick.selectOption("zoho");
      await save();
      await version(1);
      await click(admin, "Bağlantıyı kontrol et");
      await workspace.getByText(/API ve rota kontrolü geçti/).waitFor();
      await admin
        .getByRole("button", { name: "Sentetik test gönder", exact: true })
        .click();
      await confirmAdmin();
      await workspace.locator(".provider-tests .mono").first().waitFor();
      const fail = async (route) =>
        route.request().postDataJSON().command.action === "providers"
          ? route.fulfill({ status: 503, json: {} })
          : route.fallback();
      await admin.route("**/staff/v1/command", fail);
      await pick.selectOption("hold");
      await save();
      await workspace.getByText(/v2.*Güncel durum okunamadı/).waitFor();
      await admin.unroute("**/staff/v1/command", fail);
      await workspace.getByRole("button", { name: "Durumu yenile" }).click();
      await version(2);
      await click(admin, "Önceki ayarları getir");
      assert.equal(await pick.inputValue(), "zoho");
      await pick.selectOption("");
      await save();
      await version(3);
      const testPath = admin.getByLabel("Test göndericisi", { exact: true });
      await testPath.selectOption({ index: 1 });
      await click(admin, "Bağlantıyı kontrol et");
      await workspace.getByText(/API ve rota kontrolü geçti/).waitFor();
      assert.equal(await pick.inputValue(), "");
      await admin.setViewportSize({ width: 390, height: 844 });
      assert.equal(
        await admin.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
      );
      await admin.setViewportSize({ width: 1440, height: 900 });
      if (process.platform === "darwin")
        await workspace.screenshot({ path: ".local/providers.png" });
      await pick.selectOption("zoho");
      // A lost response can be followed by a pending or denied receipt.
      // Only the final round here actually writes the approved operation.
      let operation,
        attempt = 0;
      const lost = async (route) => {
        const data = route.request().postDataJSON();
        if (data.command.action === "providers" && attempt === 4)
          return route.fulfill({ status: 503, json: {} });
        if (data.command.action === "result" && attempt < 3)
          return route.fulfill({ json: { state: "pending" } });
        if (data.command.action !== "providerSave") return route.fallback();
        attempt++;
        if (attempt === 1) {
          operation = data.operation;
          return route.abort();
        }
        if (attempt < 4) {
          assert.equal(data.operation, operation);
          return route.fulfill({
            json: { state: attempt === 2 ? "pending" : "denied" },
          });
        }
        assert.notEqual(data.operation, operation);
        const answer = await route.fetch();
        assert.equal(answer.status(), 200);
        return route.abort();
      };
      await admin.route("**/staff/v1/command", lost);
      const change = async () => {
        await admin
          .getByRole("button", { name: "Değişiklikleri uygula", exact: true })
          .click();
        await confirmAdmin();
        await click(admin, "Sonucu kontrol et");
      };
      await change();
      await click(admin, "Aynı işlemi tamamla");
      assert.ok(await admin.locator("#pending").isVisible());
      await click(admin, "Aynı işlemi tamamla");
      assert.match(await admin.locator("#notice").textContent(), /Reddedildi/);
      assert.equal(await admin.locator("#pending").isVisible(), false);
      await change();
      await admin.unroute("**/staff/v1/command", lost);
      await workspace.getByText(/Güncel durum okunamadı/).waitFor();
      assert.match(await admin.locator("#notice").textContent(), /Uygulandı/);
      await workspace.getByRole("button", { name: "Durumu yenile" }).click();
      await version(4);
      assert.equal(await pick.inputValue(), "zoho");
      await click(admin, "Önceki ayarları getir");
      await save();
      await version(5);
      assert.equal(await pick.inputValue(), "");
      // Commit for real, lose the receipt, then exercise the actual replay endpoint.
      let sent;
      const replay = async (route) => {
        const data = route.request().postDataJSON();
        if (data.command.action === "result")
          return route.fulfill({ json: { state: "pending" } });
        if (data.command.action !== "providerSave") return route.fallback();
        const answer = await route.fetch();
        assert.equal(answer.status(), 200);
        assert.equal((await answer.json()).revision, 6);
        if (!sent) {
          sent = data;
          return route.abort();
        }
        assert.deepEqual(data, sent);
        return route.fulfill({ response: answer });
      };
      await admin.route("**/staff/v1/command", replay);
      await pick.selectOption("hold");
      await change();
      await click(admin, "Aynı işlemi tamamla");
      await version(6);
      await admin.unroute("**/staff/v1/command", replay);
      await click(admin, "Önceki ayarları getir");
      await save();
      await version(7);
      for (const width of [320, 390, 768, 1024, 1440]) {
        await admin.setViewportSize({ width, height: 900 });
        const section = admin.locator("select.application-section");
        for (const name of [
          "keys",
          "grants",
          "certificates",
          "senders",
          "providers",
          "history",
          "limits",
          "connection",
          "overview",
        ]) {
          if (await section.isVisible()) await section.selectOption(name);
          else
            await admin
              .locator('.application-sections [data-section="' + name + '"]')
              .click();
          await admin.waitForSelector("body:not([aria-busy])");
          assert.equal(await section.inputValue(), name);
          assert.equal(await section.isDisabled(), false);
          assert.equal(
            await admin.locator("#notice[data-error=true]:visible").count(),
            0,
          );
          assert.ok(
            await admin.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
            name + " " + width,
          );
        }
      }
      await admin.locator('nav [data-name="audit"]').click();
      await admin
        .getByText(/r2 → r3/)
        .first()
        .waitFor();
    }
    await admin.route("**/staff/v1/command", commercialReport);
    await admin.reload();
    for (const english of [false, true]) {
      if (english) await click(admin, "English");
      await admin.locator('nav [data-name="controls"]').click();
      await admin
        .locator('.application-sections [data-section="providers"]')
        .click();
      const edit = admin.getByRole("button", {
        name: english ? "Edit settings" : "Ayarları düzenle",
        exact: true,
      });
      assert.ok(await edit.isDisabled());
      await edit.focus();
      assert.ok(await edit.evaluate((node) => document.activeElement === node));
      assert.equal(
        await edit.getAttribute("aria-describedby"),
        "settings-hold",
      );
      const tab = admin.locator(".provider-workspace");
      await tab
        .getByText(
          english
            ? /Only the approved Amazon SES route/
            : /Yalnız onaylı Amazon SES/,
        )
        .waitFor();
      assert.doesNotMatch(
        await tab.innerText(),
        /Zoho|test kimliği|test identity/,
      );
      assert.equal(await tab.locator("option[value=hold]").count(), 0);
      assert.equal(await tab.locator('option[value="zoho"]').count(), 0);
      assert.equal(await tab.locator(".provider-days").count(), 1);
    }
    await admin.unroute("**/staff/v1/command", commercialReport);
    await click(admin, "Türkçe");
    await admin.reload();
    await checkRoutes();
    async function checkApplications() {
      await admin.locator('nav [data-name="controls"]').click();
      await click(admin, "Uygulama listesi");
      assert.equal(
        await admin.locator("#applications .application-choice").count(),
        applications.length,
      );
      assert.equal(await admin.locator("[data-stop]").count(), 0);
      await click(admin, "+ Yeni uygulama");
      for (const name of ["name", "slug", "purpose", "team", "backup"])
        await admin.fill("#view [name=" + name + "]", "demo");
      if (process.platform === "darwin")
        await admin.screenshot({
          path: ".local/apps-setup.png",
          fullPage: true,
        });
      const slug = admin.locator("#view [name=slug]");
      await slug.fill(products.at(-1).app.app);
      await click(admin, "İleri");
      assert.equal(
        await slug.evaluate((input) => input.validity.customError),
        true,
      );
      await slug.fill("demo");
      await click(admin, "İleri");
      await click(admin, "+ Gönderici ekle");
      const route = admin.locator("[name=delivery-route]");
      await route.selectOption("sink-secondary");
      await admin.locator("[name=new-class]").selectOption("marketing");
      await admin.getByText(/Ticari gönderim için gereken rota/).waitFor();
      assert(
        await route.locator('option[value="sink-secondary"]').isDisabled(),
      );
      await route.selectOption("sink");
      await admin
        .getByText(/Ticari gönderim için gereken rota/)
        .waitFor({ state: "hidden" });
      await click(admin, "Geri");
      admin.once("dialog", (d) => d.dismiss());
      await admin.getByRole("button", { name: "Listeye dön" }).click();
      assert.equal(await slug.inputValue(), "demo");
      admin.once("dialog", (d) => d.accept());
      await click(admin, "Listeye dön");
      assert.equal(await slug.count(), 0);
      await click(admin, "+ Yeni uygulama");
      for (const name of ["name", "slug", "purpose", "team", "backup"])
        await admin.fill("#view [name=" + name + "]", "demo");
      const confirmApp = async () => {
        await admin.fill(
          "#confirm [name=scope]",
          full({ ...products.at(-1).app, app: "demo" }),
        );
        await admin.fill("#confirm [name=reason]", "LAB-392");
        await click(admin, "Onayla");
      };
      await admin
        .getByRole("button", { name: "Taslak kaydet", exact: true })
        .click();
      await confirmApp();
      await click(admin, "Sonucu kontrol et");
      assert.equal(await admin.locator(".app-form").count(), 0);
      await click(
        admin,
        "İncele · " + full({ ...products.at(-1).app, app: "demo" }),
      );
      await click(admin, "İleri");
      assert.equal(
        await admin.locator("#view [name=monthlyMicros]").count(),
        0,
      );
      assert.equal(await admin.getByText(/v1 uyumluluk/).count(), 0);
      await click(admin, "İleri");
      await admin
        .getByRole("button", { name: "Kapalı oluştur", exact: true })
        .click();
      await confirmApp();
      const ownerField = admin.locator("#view [name=team]");
      await admin.locator("#view [name=team][aria-invalid=true]").waitFor();
      await ownerField.fill("Operations");
      profileFailure = true;
      await admin.evaluate(() =>
        document.dispatchEvent(new Event("visibilitychange")),
      );
      await admin.locator("#connectivity").waitFor();
      assert.equal(await ownerField.inputValue(), "Operations");
      await click(admin, "İleri");
      await click(admin, "İleri");
      await admin
        .getByRole("button", { name: "Kapalı oluştur", exact: true })
        .click();
      await confirmApp();
      const conflict = admin
        .locator(".app-form .attention")
        .filter({ hasText: "Kayıt değişti" });
      await conflict.waitFor();
      assert(await conflict.evaluate((x) => document.activeElement === x));
      assert.match(await conflict.innerText(), /Operations/);
      assert.ok(
        await admin
          .getByRole("button", { name: "Kapalı oluştur", exact: true })
          .isDisabled(),
      );
      admin.once("dialog", (d) => d.accept());
      await click(admin, "Güncel kaydı aç");
      await click(
        admin,
        "İncele · " + full({ ...products.at(-1).app, app: "demo" }),
      );
      await click(admin, "İleri");

      await click(admin, "İleri");
      await admin
        .getByRole("button", { name: "Kapalı oluştur", exact: true })
        .click();
      await confirmApp();
      await admin
        .locator(".application-choice")
        .getByText("Kapalı · kurulum bekliyor", { exact: true })
        .waitFor();
      const lookup = admin.getByRole("searchbox", {
        name: "Ürün, uygulama veya ortam ara",
      });
      await lookup.fill("RELAVIUM");
      assert.equal(
        await admin
          .locator("#applications .application-choice:visible")
          .count(),
        1,
      );
      await lookup.fill("");
      await admin
        .getByRole("searchbox", { name: "Ad veya teknik kapsam" })
        .fill("unknown-demo");
      await click(admin, "Filtrele");
      await admin.getByText("Eşleşme yok", { exact: true }).waitFor();
      await click(admin, "Temizle");
      await admin
        .locator(".application-choice")
        .getByText("Kapalı · kurulum bekliyor", { exact: true })
        .waitFor();
      if (process.platform === "darwin")
        await admin.screenshot({
          path: ".local/apps-list.png",
          fullPage: true,
        });
      await admin
        .getByText("Kurulum ayrıntıları", { exact: true })
        .press("Enter");

      await click(admin, "Seçili uygulamaya dön");
      await click(admin, "Ayarları düzenle");
      for (const name of ["purpose", "team", "backup"])
        await admin.fill("#view [name=" + name + "]", "Operations");
      await click(admin, "İleri");
      if (process.platform === "darwin")
        await admin.screenshot({
          path: ".local/apps-content.png",
          fullPage: true,
        });
      await admin
        .getByText(/Şablon isteğe bağlıdır/)
        .first()
        .waitFor();
      await click(admin, "İleri");
      if (process.platform === "darwin")
        await admin.screenshot({
          path: ".local/apps-cost.png",
          fullPage: true,
        });
      assert.equal(
        await admin
          .locator("label.permission")
          .filter({ hasText: "messages.write" })
          .count(),
        0,
      );
      await admin
        .locator("label.permission")
        .filter({ hasText: "templates.manage" })
        .click();
      await click(admin, "İleri");
      await admin
        .getByRole("button", { name: "Yayın talebi kaydet" })
        .waitFor();
      if (process.platform === "darwin")
        await admin.screenshot({
          path: ".local/apps-review.png",
          fullPage: true,
        });
      admin.once("dialog", (d) => d.accept());
      await click(admin, "Vazgeç");
      await click(admin, "Bağlantı");
      await click(admin, "Durumu yenile");
      await admin.getByText("Kurulumdan sonra nasıl denetlenir?").click();
      await admin.getByText("pnpm mail:check --probe").waitFor();
      await click(admin, "Sertifikalar");
      await admin.getByText("Kayıtlı sertifika yok.").waitFor();
      await click(admin, "Şablon izinleri");
      await admin.getByRole("searchbox").fill("tr-TR");
      assert.ok((await admin.locator(".app-record:visible").count()) > 0);
      await click(admin, "API anahtarları");
      await admin
        .locator(".credential")
        .filter({ hasText: "events.read" })
        .getByText("Bildirim işçisi", { exact: true })
        .waitFor();
      await admin
        .locator(".credential")
        .filter({ hasText: "events.read" })
        .getByText("Ürün okuyucusu", { exact: true })
        .waitFor();
      await admin.getByText("Uygulama anahtarları", { exact: true }).waitFor();
      await click(admin, "Genel bakış");
      await admin.getByRole("button", { name: "Gönderimi duraklat" }).click();
      await confirmAdmin();
      await admin.getByText("Duraklatıldı", { exact: true }).waitFor();
    }
    await checkApplications();
    async function checkWidths() {
      for (const width of [320, 390, 768, 1024, 1440]) {
        await admin.setViewportSize({ width, height: 900 });
        for (const screen of [
          "dashboard",
          "find",
          "finance",
          "members",
          "report",
          "controls",
          "studio",
        ]) {
          if (width <= 660) await click(admin, "Menü ▾");
          await admin.locator('nav [data-name="' + screen + '"]').click();
          await admin.waitForSelector("body:not([aria-busy])");
          assert.equal(
            await admin.locator("#notice[data-error=true]:visible").count(),
            0,
          );
          assert.equal(
            await admin.evaluate(
              () => document.documentElement.scrollWidth > innerWidth,
            ),
            false,
            screen + " " + width,
          );
          if (process.platform === "darwin" && width === 320)
            await admin.screenshot({
              path: ".local/mobile-" + screen + ".png",
            });
        }
      }
    }
    await checkWidths();
    async function checkOperations(page) {
      if (await page.locator("#menu[aria-expanded=false]").isVisible())
        await page.locator("#menu").click();
      await click(page, "Applications");
      await page.getByText("Sender profiles", { exact: true }).waitFor();
      assert.equal(
        await page.getByRole("option", { name: "Template grants" }).count(),
        0,
      );
      assert.equal(
        await page.getByRole("button", { name: "+ New application" }).count(),
        0,
      );
      await page
        .getByLabel("Application section", { exact: true })
        .selectOption({ label: "Quota and budget" });
      await page.getByRole("heading", { name: "Quota and budget" }).waitFor();
      if (await page.locator("#menu[aria-expanded=false]").isVisible())
        await page.locator("#menu").click();
      await click(page, "Message tracking");
    }
    async function checkReportRole(page, name) {
      if (name === "finance")
        await page.getByText("Period costs", { exact: true }).waitFor();
      else {
        await page.locator("details.breakdown").waitFor();
        assert.equal(await page.locator(".invoice").count(), 0);
        assert.equal(
          await page.getByText("Open finance", { exact: true }).count(),
          0,
        );
      }
      assert.equal(
        (await page.locator("details.breakdown").count()) > 0,
        name === "operations",
      );
      assert.equal(
        await page.locator('nav [data-name="controls"]').count(),
        Number(name === "operations"),
      );
      if (name === "operations") await checkOperations(page);
    }
    async function checkRoles() {
      for (const name of ["operations", "finance", "editor", "support"]) {
        const page = await visit(name, 390);
        assert.equal(
          await page.locator("#notice[data-error=true]:visible").count(),
          0,
        );
        await click(page, "English");
        if (name === "operations" || name === "finance") {
          await checkReportRole(page, name);
        }
        if (name === "support" || name === "operations")
          await page.getByLabel("Message ID", { exact: true }).waitFor();
        if (name === "support") {
          await page.fill("#view input", id);
          await page.press("#view input", "Enter");
          await page.getByText("Delivery timeline", { exact: true }).waitFor();
          assert.equal(await page.innerText("#view code"), id);
          assert.equal(await page.innerText("#view h2"), "Delivered");
        }
        if (name === "editor") {
          await page.locator(".hc-studio").waitFor();
        }
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth > innerWidth,
          ),
          false,
        );
        if (await page.locator("#menu[aria-expanded=false]").isVisible())
          await page.locator("#menu").click();
        await click(page, "My account");
      }
    }
    await checkRoles();
    async function checkStop() {
      await admin.locator('nav [data-name="controls"]').click();
      await admin
        .getByRole("button", { name: "Tüm erişimi durdur", exact: true })
        .click();
      await confirmAdmin();
      await admin.getByText("Erişim durduruldu", { exact: true }).waitFor();
      await click(admin, "İşlem geçmişi");
      const logSearch = admin.getByRole("searchbox");
      await logSearch.fill("duraklat");
      assert.equal(await admin.locator(".app-record:visible").count(), 1);
      await logSearch.clear();
      await admin.getByText("Gönderim duraklatıldı").waitFor();
      await click(admin, "Uygulama listesi");
      await admin
        .locator("#applications .application-choice")
        .filter({ hasText: "/sample/" })
        .getByRole("button")
        .click();
      await Promise.all([
        admin.waitForEvent("domcontentloaded"),
        click(admin, "Uygulamayı aç"),
      ]);
      await admin.getByRole("heading", { name: "sample / backend" }).waitFor();
      await click(admin, "API anahtarları");
      await admin
        .locator(".credential")
        .filter({ hasText: "messages.write" })
        .getByText("Toplu gönderim", { exact: false })
        .waitFor();
      await admin.setViewportSize({ width: 320, height: 780 });
      await click(admin, "English");
      const mobileSection = admin.getByLabel("Application section", {
        exact: true,
      });
      for (const value of [
        "keys",
        "grants",
        "certificates",
        "senders",
        "history",
        "limits",
        "connection",
        "overview",
      ]) {
        await mobileSection.selectOption(value);
        await admin.waitForSelector("body:not([aria-busy])");
        assert.equal(await mobileSection.inputValue(), value);
        if (value === "keys")
          await admin
            .getByText("Batch submission", { exact: false })
            .first()
            .waitFor();
        assert.equal(
          await admin.evaluate(
            () => document.documentElement.scrollWidth > innerWidth,
          ),
          false,
          value,
        );
      }
      await click(admin, "Edit settings");
      for (const name of ["purpose", "team", "backup"])
        await admin.fill("#view [name=" + name + "]", "Team");
      await click(admin, "Next");
      await click(admin, "Propose setup changes");
      await admin
        .locator("[name=new-address]")
        .first()
        .fill("pending@example.org");
      await click(admin, "Next");
      await admin
        .locator("label.permission")
        .filter({ hasText: "messages.write" })
        .click();
      assert.equal(await admin.locator("[name=monthlyMicros]").count(), 0);
      await click(admin, "Next");
      await admin.getByText(/Proposed senders and API credentials/).waitFor();
      assert(
        await admin
          .getByRole("button", { name: "Request publication" })
          .isDisabled(),
      );
      await admin
        .getByRole("button", { name: "Save draft", exact: true })
        .click();
      await admin.fill("#confirm [name=scope]", full(app));
      await admin.fill("#confirm [name=reason]", "LAB-417");
      await click(admin, "Confirm");
      await click(admin, "Edit settings");
      await click(admin, "Next");
      assert.equal(
        await admin.locator("[name=new-address]").first().inputValue(),
        "pending@example.org",
      );
      await admin
        .locator("label.permission")
        .filter({ hasText: "messages.write" })
        .click();
      await click(admin, "Next");
      await admin
        .getByRole("button", {
          name: /Remove unavailable right.*messages.write/,
        })
        .waitFor();
      assert.equal(
        await admin
          .locator("label.permission")
          .filter({ hasText: "messages.write" })
          .count(),
        0,
      );
      await click(admin, "Back");
      await click(admin, "Use installed settings");
      await click(admin, "Next");
      await click(admin, "Next");
      assert.equal(
        await admin
          .getByRole("button", { name: "Request publication" })
          .isEnabled(),
        true,
      );
      assert.equal(
        await admin.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
      );
      if (process.platform === "darwin")
        await admin.screenshot({
          path: ".local/apps-phone.png",
          fullPage: true,
        });
      admin.once("dialog", (d) => d.accept());
      await click(admin, "Cancel");
      let unavailable = true;
      await admin.route("**/staff/v1/command", async (route) => {
        if (
          unavailable &&
          route.request().postDataJSON().command.action === "applicationStatus"
        ) {
          unavailable = false;
          await route.fulfill({ status: 503, json: {} });
        } else await route.fallback();
      });
      await click(admin, "Refresh");
      await admin.getByText(/Inventory unavailable/).waitFor();
      await admin.locator("[data-stop]").click();
      await admin.fill("#confirm [name=scope]", full(app));
      await admin.fill("#confirm [name=reason]", "LAB-413");
      await click(admin, "Confirm");
      const blocked = await fetch(
        "http://127.0.0.1:" + ready[0].port + "/v2/capabilities",
        {
          headers: {
            authorization: "Bearer " + writer,
            "X-HodeConnect-Expected-Scope": full(app),
          },
        },
      );
      assert.equal(blocked.status, 401);
      await admin
        .getByText("Access stopped", { exact: true })
        .first()
        .waitFor();
      await click(admin, "Refresh");
      await admin
        .getByText("Access stopped", { exact: true })
        .first()
        .waitFor();
      assert.equal(await admin.locator("[data-stop]").count(), 0);
    }
    await checkStop();
    await checkManagement();
    async function checkManagement() {
      // Last scenario in this disposable database. A new, empty authority
      // should never touch product controls or offer delivery permissions.
      clearInterval(interval);
      const anchor = "sample/owner/management/production";
      scopes.splice(0, scopes.length, anchor);
      boundary.onboarding = { second: 2, day: 100, monthlyMicros: 1000000 };
      services.clear();
      await update();
      await db.query(
        "insert into staff.member(scope,person,role,status) select $1,id,'admin','active' from staff.person where subject='admin'",
        [anchor],
      );
      await update();
      const owner = await visit("admin", 320);
      await owner.getByRole("heading", { name: "Platform sağlığı" }).waitFor();
      await owner.getByText(/Envanter doğrulanamadı/).waitFor();
      const first = (t) => owner.getByRole("button", { name: t, exact: true });
      const create = "İlk uygulamayı hazırla";
      assert.equal(await first(create).count(), 0);
      const observation = {
        healthy: true,
        expected: 0,
        running: 0,
        observed: new Date(Date.now() - 31000).toISOString(),
      };
      health = {
        generation: 1,
        operation: "8900cae7-3c08-4858-90aa-e09900bbdd5b",
        phase: "committed",
        image: "a".repeat(64),
        environment: "production",
        api: observation,
        worker: observation,
        intake: observation,
        alarm: null,
        backup: null,
        provider: null,
      };
      await click(owner, "Yenile");
      await owner.getByText(/Ölçüm güncel değil/).waitFor();
      assert.equal(await first(create).count(), 0);
      observation.observed = new Date().toISOString();
      health.phase = "witness";
      await click(owner, "Yenile");
      await owner.getByText(/Bağımsız doğrulama bekleniyor/).waitFor();
      assert.equal(await first(create).count(), 0);
      assert.equal(await owner.getByText(/· Boşta/).count(), 0);
      for (const [phase, text] of [
        ["prepare", "Ön kontroller sürüyor"],
        ["close", "Etkilenen bağlantılar kapatılıyor"],
        ["install", "Kapalı kurulum sürüyor"],
        ["verify", "Gönderimsiz bağlantı kontrollerinin"],
      ]) {
        observation.observed = new Date().toISOString();
        health.phase = phase;
        await click(owner, "Yenile");
        await owner.getByText(text, { exact: false }).waitFor();
        assert.equal(await first(create).count(), 0);
      }
      health.phase = "committed";
      observation.observed = new Date().toISOString();
      await click(owner, "Yenile");
      await first(create).waitFor();
      await owner.route(
        "**/staff/v1/command",
        (route) => route.fulfill({ status: 503, json: {} }),
        { times: 1 },
      );
      await click(owner, "Yenile");
      await owner.getByText(/Platform özeti alınamadı/).waitFor();
      assert.equal(await first(create).count(), 0);
      const acceptedHealth = health;
      health = null;
      await click(owner, "Yenile");
      await owner.getByText(/Envanter doğrulanamadı/).waitFor();
      assert.equal(await first(create).count(), 0);
      health = acceptedHealth;
      observation.observed = new Date().toISOString();
      await owner.locator("#language").click();
      await owner
        .locator(".platform-health")
        .getByText("No connected applications", { exact: true })
        .waitFor();
      assert.equal(await first("Prepare first application").count(), 1);
      assert.equal(
        await owner.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
      );
      await owner.locator("#language").click();
      await first(create).waitFor();
      await first(create).focus();
      await owner.keyboard.press("Enter");
      await owner.getByRole("heading", { name: "Uygulama kurulumu" }).waitFor();
      assert.equal(
        await owner.locator("[data-stop],nav [data-name=report]").count(),
        0,
      );
      await click(owner, "+ Yeni uygulama");
      for (const name of ["name", "slug", "purpose", "team", "backup"])
        await owner.fill("#view [name=" + name + "]", "notify");
      await click(owner, "İleri");
      await owner
        .getByText("Önerilen rota · Amazon SES · üretim", { exact: true })
        .waitFor();
      assert.equal(await owner.locator(".app-form select").count(), 0);
      await click(owner, "+ Gönderici ekle");
      await owner.fill("[name=new-profile]", "news");
      await owner.fill("[name=new-address]", "mail@local");
      await click(owner, "Geri");
      await click(owner, "Taslak kaydet");
      await owner.locator("[name=new-address]:invalid").waitFor();
      await owner.fill("[name=new-address]", "mail@example.org");
      await click(owner, "+ Gönderici ekle");
      await owner.locator("[name=new-profile]").nth(1).fill("news");
      const secondAddress = owner.locator("[name=new-address]").nth(1);
      await secondAddress.fill("MAIL@example.org");
      await click(owner, "İleri");
      assert(await secondAddress.evaluate((x) => x.validity.customError));
      await owner.locator("[name=new-profile]").nth(1).fill("access");
      await owner.locator("[name=new-class]").nth(1).selectOption("identity");
      const kind = owner.locator("[name=new-class]").first();
      await kind.selectOption("marketing");
      await owner.getByText(/Ticari ve işlemsel profilleri/).waitFor();
      await owner.locator("[name=new-class]").nth(1).selectOption("marketing");
      await owner.getByLabel(/events.read/).uncheck();
      await owner.getByText(/Eksik yetkiler/).waitFor();
      assert.ok(
        await owner.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      await kind.selectOption("notification");
      await owner.locator("[name=new-class]").nth(1).selectOption("identity");
      assert(
        await owner.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      assert.equal(await owner.locator(".app-form [name=second]").count(), 0);
      assert.equal(await owner.locator("[name=monthlyMicros]").count(), 0);
      await owner
        .getByRole("button", { name: "Taslak kaydet", exact: true })
        .click();
      await owner.fill(
        "#confirm [name=scope]",
        "sample/owner/notify/production",
      );
      await owner.fill("#confirm [name=reason]", "LAB-414");
      await click(owner, "Onayla");
      await owner
        .getByRole("button", {
          name: "İncele · sample/owner/notify/production",
        })
        .waitFor();
      assert(
        await owner.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      await click(owner, "English");
      await owner.setViewportSize({ width: 1280, height: 920 });
      await click(owner, "Review · sample/owner/notify/production");
      await click(owner, "Next");
      assert.equal(await owner.locator(".app-form [name=second]").count(), 0);
      assert.equal(
        await owner.locator("[name=new-profile]").first().inputValue(),
        "news",
      );
      assert.equal(
        await owner.locator("[name=new-address]").first().inputValue(),
        "mail@example.org",
      );
      assert.equal(
        await owner.locator("[name=new-profile]").nth(1).inputValue(),
        "access",
      );
      assert.equal(
        await owner.locator("[name=new-class]").nth(1).inputValue(),
        "identity",
      );
      assert.equal(await owner.getByLabel(/events.read/).isChecked(), false);
      await click(owner, "Next");
      await owner
        .getByText(/access · MAIL@example.org · Authentication/)
        .first()
        .waitFor();
      await click(owner, "Back");
      await owner.getByLabel(/events.read/).check();
      for (const selector of await owner.locator("[name=new-class]").all())
        await selector.selectOption("marketing");
      await click(owner, "Next");
      await owner
        .getByRole("button", { name: "Create closed", exact: true })
        .click();
      await owner.fill(
        "#confirm [name=scope]",
        "sample/owner/notify/production",
      );
      await owner.fill("#confirm [name=reason]", "LAB-415");
      await click(owner, "Confirm");
      await owner
        .getByText(/sample\/owner\/notify\/production · r2/)
        .first()
        .waitFor();
      const saved = await tx(db, async (client) => {
        const scope = "sample/owner/notify/production";
        await client.query("select set_config('hc.anchor',$1,true)", [scope]);
        return (
          await client.query(
            "select phase,spec from staff.proposal where scope=$1 and revision=2",
            [scope],
          )
        ).rows[0];
      });
      assert.equal(saved.phase, "closed");
      assert.deepEqual(saved.spec.keys, []);
      assert.deepEqual(
        saved.spec.provision.senders.map((x) => x.class),
        ["marketing", "marketing"],
      );
      await owner.close();
    }
    assert.deepEqual([...PortalService.failures], []);
    assert.deepEqual(errors, []);
    console.log(
      "Two handlers, HTTPS OIDC, invitation, approval, session revocation, six roles and TR/EN passed",
    );
  }
  await checkBrowser();
}
try {
  await run();
} finally {
  rmSync(join(dir, "tls.key"), { force: true });
  clearInterval(interval);
  await browser?.close();
  for (const s of [portal, idp, explorer]) {
    s?.close();
    s?.closeAllConnections();
  }
  if (api?.exitCode === null) api.kill();
  await Promise.all(pools.map((p) => p.end()));
}

// Render the production-only commercial workspace with a synthetic
// report. Keep the actual local route and all writes untouched.
async function commercialReport(route) {
  const action = route.request().postDataJSON().command.action;
  if (!["profile", "providers", "controls"].includes(action))
    return route.fallback();
  const response = await route.fetch();
  const data = await response.json();
  if (action === "controls")
    data.head = {
      ...data.head,
      unexpired: true,
      mode: "check",
      expires: new Date(Date.now() + 60000).toISOString(),
      recorded: new Date().toISOString(),
      generation: 1,
      route: "ses-production",
      matches: true,
      identities: [],
    };
  else if (action === "profile")
    Object.assign(data, {
      commercial: true,
      provider: "ses-production",
      environment: "production",
    });
  else {
    Object.assign(data, {
      synthetic: false,
      testing: false,
      alternative: null,
    });
    data.primary.region = "eu-north-1";
  }
  return route.fulfill({ response, json: data });
}
