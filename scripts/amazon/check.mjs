// No cloud commands, personal configuration or network provider. Exercise the actual
// browser, mTLS, application stores, runtime grants and dedicated message selection.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { execFileSync, spawn } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  appendFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Pool } from "pg";
import { chromium } from "playwright-core";
import { example } from "../../dist/scripts/ses/example.js";
import { createExplorer } from "../../dist/scripts/explorer/server.js";
import { Backend } from "../../dist/scripts/staff/backend.js";
import { Directory } from "../../dist/scripts/staff/access.js";
import { TOTP, Secret } from "otpauth";
import {
  authenticate,
  digest,
  randomToken,
} from "../../dist/src/access/registry.js";
import { mountedVault, privateDatabase } from "../../dist/src/access/keys.js";
import { verifyRuntime } from "../../dist/src/access/database.js";
import { server } from "../../dist/src/api/http.js";
import { submission } from "../../dist/src/api/openapi.js";
import { Store } from "../../dist/src/storage/store.js";
import { intakeHeartbeat } from "../../dist/src/storage/gate.js";
import { verifySesStartup } from "../../dist/src/delivery/ses/profile.js";
import { SesTransport } from "../../dist/src/delivery/ses/send.js";
import { dispatch } from "../../dist/src/delivery/worker.js";
import { controller, database, storeFile } from "./database.mjs";
import { checkAWS } from "./aws.mjs";
import { runtime, settings } from "./setup.mjs";

function fixture(root) {
  const { workload, ...application } = example().target.application;
  const { catalog, capacity } = application;
  application.route = JSON.parse(
    readFileSync("contracts/examples/ses-sandbox-route.json", "utf8"),
  );
  catalog.grants = catalog.grants.filter((x) => x.state === "active");
  catalog.products = catalog.products.filter(
    (x) => x.revision === catalog.grants[0].template,
  );
  catalog.brands = catalog.brands.filter(
    (x) => x.revision === catalog.grants[0].brand,
  );
  for (const name of [
    "application",
    "organization",
    "project",
    "provider",
    "sender",
  ])
    Object.assign(capacity[name], {
      day: 200,
      second: 1,
      concurrent: 1,
      authSlots: 0,
    });
  const bindings = {
    senderRole: "hc-send",
    intakeRole: "hc-intake",
    stack: "hc-test",
    policy: "hc-mail",
  };
  const file = join(root, "staging.json");
  const config = JSON.stringify({ application, bindings });
  storeFile(file, config);
  storeFile(join(root, "review.sha256"), digest(config));
  const verified = settings(root);
  appendFileSync(file, " ");
  assert.throws(() => settings(root), /Review required/);
  return verified;
}
const root = mkdtempSync(join(tmpdir(), "hc-check-"));
const name = "hc-check-" + randomBytes(12).toString("hex");
const pools = [];
let gate, browser, api, consoleServer;
async function listen(service) {
  service.listen(0, "127.0.0.1");
  await once(service, "listening");
  return service.address().port;
}
function pool(connectionString) {
  const p = new Pool({ connectionString });
  pools.push(p);
  return p;
}
try {
  const { app: application, bindings, pin } = fixture(root);
  const verified = await verifyPreflight(application, bindings);
  const db = await database(root, pin, name);
  const until = Date.now() + 3600000;
  const { app, token, profile, tls, env } = runtime(
    root,
    application,
    db,
    until,
  );
  gate = await controller(db, app, until);
  await assert.rejects(controller(db, app, until), /already running/);
  const { epoch } = gate;
  const workerEnv = env("worker", epoch);
  for (const changes of [
    { HC_PRIVATE: "no" },
    { HC_ALLOW_SES_SANDBOX: undefined },
    { HC_ALLOW_SES_TEST: "yes" },
    { HC_SES_PROFILES: "" },
    { HC_CONSOLE_DISPATCH: undefined },
  ]) {
    assert.throws(() =>
      verifySesStartup([app], "worker", { ...workerEnv, ...changes }),
    );
  }
  async function service(role) {
    verifySesStartup([app], role, env(role, epoch));
    const dir = env(role, epoch).HC_SECRETS_DIR;
    const p = pool(privateDatabase(dir));
    await verifyRuntime(p, role);
    const store = new Store(
      p,
      mountedVault(dir, role === "intake"),
      Date.now,
      undefined,
      { role, epoch },
    );
    await store.ready(app);
    return { p, store };
  }
  const { store: writer } = await service("api");
  const { store: worker } = await service("worker");
  const { store: inbox, p } = await service("intake");
  assert(!(await gate.ready()));
  await assert.rejects(gate.renew(), /heartbeat/);
  assert(await intakeHeartbeat(p, app, epoch, true));
  await gate.renew();
  await gate.renew();
  assert(await gate.ready());
  api = server([app], writer, undefined, env("api", epoch).HC_API_TLS_DIR);
  const port = await listen(api);
  const session = randomToken(),
    ids = [];
  consoleServer = createExplorer(app, token, port, {
    profile,
    tls,
    session,
    verified,
    ready: gate.ready,
    dispatch: (id) => ids.push(id),
  });
  const origin = "http://127.0.0.1:" + (await listen(consoleServer));
  const endpoint = origin + "/v1/messages";
  const headers = {
    origin,
    "content-type": "application/json",
    "x-hodeconnect-demo": "1",
    "idempotency-key": randomToken(),
  };
  const post = async (body) =>
    (
      await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      })
    ).status;
  assert.equal(await post({}), 401);
  headers["x-hodeconnect-session"] = session;
  assert.equal(await post({}), 403);
  headers["x-hodeconnect-confirm"] = "ses-sandbox";
  const address = "tester@example.org";
  assert.equal(await post({ to: { address: "elsewhere@example.net" } }), 403);
  assert.equal(await post({ to: { address, bcc: [address] } }), 403);
  const executablePath = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].find((x) => existsSync(x));
  assert(executablePath);
  browser = await chromium.launch({ executablePath, headless: true });
  const page = await browser.newPage();
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", (r) =>
    new URL(r.request().url()).origin === origin ? r.continue() : r.abort(),
  );
  await page.goto(origin + "/#" + session);
  await page.waitForSelector("#run:enabled");
  assert.equal(page.url(), origin + "/");
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "SES console overflow at " + width,
    );
  }
  assert.equal(await page.locator("#example option").count(), 1);
  assert(await page.isVisible("#amazon"));
  assert.equal(
    await page
      .getByRole("link", { name: "SES’te adres doğrula ↗" })
      .getAttribute("rel"),
    "noopener noreferrer",
  );
  const body = JSON.parse(await page.inputValue("#json"));
  assert.equal(body.to.address, "");
  body.to.address = address;
  const caller = authenticate([app], "Bearer " + token, Date.now());
  const prior = await writer.submit(caller, submission(body), randomToken());
  await page.fill("#json", JSON.stringify(body));
  page.once("dialog", (d) => d.dismiss());
  await page.click("#run");
  assert.equal(ids.length, 0);
  page.once("dialog", (d) => {
    assert(d.message().includes(address));
    return d.accept();
  });
  const response = page.waitForResponse(endpoint);
  await page.click("#run");
  const result = await response;
  assert.equal(result.status(), 202, await result.text());
  const { id } = await result.json();
  assert.deepEqual(ids, [id]);
  const sent = [];
  const provider = new SesTransport(app.route, async (cmd) => {
    sent.push(cmd.input);
    return { MessageId: "synthetic" };
  });
  assert(await dispatch(worker, app, provider, undefined, id));
  assert(!(await dispatch(worker, app, provider, undefined, id)));
  assert.equal(sent.length, 1);
  assert.equal((await writer.get(caller, prior.id)).state, "queued");
  assert.equal((await writer.get(caller, id)).state, "submitted");
  assert(!(await gate.ready()));
  await inbox.feedback(app, {
    attemptId: sent[0].EmailTags[0].Value,
    receiptId: "synthetic",
    destination: address,
    eventKey: "delivery",
    kind: "delivered",
    occurredAt: null,
  });
  assert.equal((await writer.get(caller, id)).state, "delivered");
  const statusResponse = page.waitForResponse(endpoint + "/" + id);
  await page.getByText("Durumu sorgula", { exact: true }).click();
  assert.equal((await (await statusResponse).json()).state, "delivered");
  assert(await gate.ready());
  const users = new Directory();
  const backend = new Backend(
    app,
    "",
    pool(db.connection("hm_reports")),
    pool(db.connection("hm_operator")),
    users,
    join(root, "audit"),
    profile,
  );
  for (const role of ["operations", "finance", "editor"]) {
    const { actor, password, secret } = await users.rotate(
      role,
      app.catalog.scope,
      role,
      until,
    );
    const code = new TOTP({ secret: Secret.fromBase32(secret) }).generate();
    const ticket = await users.login({ actor, password, code });
    await assert.rejects(backend.execute(ticket, { action: "list" }), {
      status: 403,
    });
    if (role === "editor") continue;
    const report = await backend.execute(ticket, { action: "report", days: 1 });
    assert.equal(report.feed, role === "operations" ? "current" : undefined);
    assert(!JSON.stringify(report).includes(address));
    if (role === "operations") {
      const status = await backend.execute(ticket, { action: "controls" });
      assert.equal(status.paused, false);
    }
  }
  assert.equal(
    await post({ ...body, to: { address: "another@verified.example.org" } }),
    202,
  );
  assert.equal(ids.length, 2);
  assert.notEqual(ids[1], id);
  assert.equal(sent.length, 1);
  assert.deepEqual(errors, []);
  assert(!(await intakeHeartbeat(p, app, epoch, false)));
  assert(!(await gate.ready()));
  await gate.close();
  gate = undefined;
  // Exercise actual IPC startup and shutdown with the lease revoked and no
  // credentials. Even a valid message ID cannot authorize a transport call.
  const child = spawn(process.execPath, ["dist/src/main.js"], {
    env: {
      ...env("worker", epoch),
      AWS_EC2_METADATA_DISABLED: "true",
      AWS_CONFIG_FILE: "/dev/null",
      AWS_SHARED_CREDENTIALS_FILE: "/dev/null",
    },
    stdio: ["ignore", "ignore", "pipe", "ipc"],
  });
  const exited = once(child, "exit");
  try {
    const next = () =>
      once(child, "message", { signal: AbortSignal.timeout(9000) });
    assert.equal((await next())[0].event, "ready");
    const settled = next();
    child.send(prior.id);
    assert.equal((await settled)[0].event, "settled");
    child.disconnect();
    const timeout = setTimeout(() => child.kill("SIGKILL"), 8000);
    try {
      assert.equal((await exited)[0], 0);
    } finally {
      clearTimeout(timeout);
    }
    assert.equal((await writer.get(caller, prior.id)).state, "queued");
  } finally {
    if (child.exitCode === null && child.signalCode === null)
      child.kill("SIGKILL");
    await exited;
  }
  await Promise.all(pools.splice(0).map((p) => p.end()));
  execFileSync("docker", ["stop", name], { stdio: "ignore" });
  const saved = await database(root, pin, name);
  assert.equal(saved.id, db.id);
  await assert.rejects(
    database(root, digest("unreviewed"), name),
    /binding mismatch/,
  );
  gate = await controller(saved, app, until);
  assert(gate.epoch > epoch);
  assert(!(await gate.ready()));
  const reopened = new Store(
    pool(saved.connection("hm_api")),
    mountedVault(env("api", gate.epoch).HC_SECRETS_DIR),
    Date.now,
    undefined,
    { role: "api", epoch: gate.epoch },
  );
  await reopened.ready(app);
  assert.equal((await reopened.get(caller, prior.id)).state, "queued");
  assert.equal((await reopened.get(caller, id)).state, "delivered");
  console.log(
    "Amazon console · synthetic SES · mTLS, approval, targeted dispatch, feedback, reporting and restart passed",
  );
} finally {
  await browser?.close();
  for (const service of [consoleServer, api]) {
    service?.close();
    service?.closeAllConnections();
  }
  await gate?.close();
  await Promise.all(pools.map((p) => p.end()));
  if (existsSync(join(root, "database.json")))
    execFileSync("docker", ["rm", "-fv", name], { stdio: "ignore" });
  rmSync(root, { recursive: true, force: true });
}

async function verifyPreflight(app, bindings) {
  const { route: r, from } = app;
  const regional = ":" + r.region + ":" + r.account + ":";
  const topic = "arn:aws:sns" + regional + r.topic;
  const queue = "arn:aws:sqs" + regional + r.queue;
  const ses = "arn:aws:ses" + regional;
  const tracking = {
    Effect: "Allow",
    Action: "ses:ApplyTrackingConfigurationOverrides",
    Resource: "*",
    Condition: {
      StringEquals: {
        "aws:RequestedRegion": r.region,
        "ses:OpenTrackingEnabled": "DISABLED",
        "ses:ClickTrackingEnabled": "DISABLED",
      },
      Bool: { "aws:SecureTransport": "true" },
    },
  };
  const attributes = {
    SqsManagedSseEnabled: "true",
    VisibilityTimeout: "120",
    ApproximateNumberOfMessages: "0",
    ApproximateNumberOfMessagesNotVisible: "0",
    ApproximateNumberOfMessagesDelayed: "0",
  };
  const observation = {
    "get-caller-identity": { Account: r.account },
    "get-account": {
      SendingEnabled: true,
      ProductionAccessEnabled: false,
      SendQuota: { Max24HourSend: 200, SentLast24Hours: 4, MaxSendRate: 1 },
    },
    "get-email-identity": {
      VerifiedForSendingStatus: true,
      DkimAttributes: { Status: "SUCCESS", SigningEnabled: true },
      MailFromAttributes: { MailFromDomainStatus: "SUCCESS" },
    },
    "list-email-identities": {
      EmailIdentities: [
        {
          IdentityName: "tester@example.org",
          IdentityType: "EMAIL_ADDRESS",
          VerificationStatus: "SUCCESS",
        },
        {
          IdentityName: "verified.example.org",
          IdentityType: "DOMAIN",
          VerificationStatus: "SUCCESS",
        },
        {
          IdentityName: "waiting@example.net",
          IdentityType: "EMAIL_ADDRESS",
          VerificationStatus: "PENDING",
        },
      ],
    },
    "get-configuration-set": {
      SendingOptions: { SendingEnabled: true },
      DeliveryOptions: { TlsPolicy: "REQUIRE" },
    },
    "get-configuration-set-event-destinations": {
      EventDestinations: [
        {
          Enabled: true,
          SnsDestination: { TopicArn: topic },
          MatchingEventTypes: ["SEND", "DELIVERY", "BOUNCE", "COMPLAINT"],
        },
      ],
    },
    "get-topic-attributes": {
      Attributes: { TopicArn: topic, KmsMasterKeyId: "example-key" },
    },
    "get-queue-attributes": {
      Attributes: {
        ...attributes,
        QueueArn: queue,
        RedrivePolicy: JSON.stringify({
          maxReceiveCount: 5,
          deadLetterTargetArn: queue + "-dlq",
        }),
      },
    },
    dlq: { Attributes: { ...attributes, QueueArn: queue + "-dlq" } },
    "describe-stacks": {
      Stacks: [
        {
          StackStatus: "UPDATE_COMPLETE",
          Parameters: [
            { ParameterKey: "DispatchEnabled", ParameterValue: "true" },
            { ParameterKey: "SandboxRecipients", ParameterValue: "true" },
          ],
        },
      ],
    },
    "list-subscriptions-by-topic": {
      Subscriptions: [
        {
          Endpoint: queue,
          Protocol: "sqs",
          SubscriptionArn: topic + ":example",
        },
      ],
    },
    "get-subscription-attributes": {
      Attributes: {
        TopicArn: topic,
        Endpoint: queue,
        RawMessageDelivery: "false",
      },
    },
    "get-role-policy": {
      PolicyDocument: {
        Statement: [
          {
            Effect: "Allow",
            Action: "ses:SendEmail",
            Resource: [
              ses + "identity/*",
              ses + "configuration-set/" + r.configurationSet,
            ],
            Condition: {
              Bool: { "aws:SecureTransport": "true" },
              Null: { "ses:Recipients": "false" },
              StringEquals: { "ses:FromAddress": from.alerts },
            },
          },
          tracking,
        ],
      },
    },
  };
  const verify = (source) =>
    checkAWS(
      app,
      bindings,
      async (_, cmd, flag, value) =>
        source[flag === "--queue-url" && value.endsWith("-dlq") ? "dlq" : cmd],
    );
  const grants = await verify(observation);
  assert.deepEqual(grants.intake, [
    {
      Effect: "Allow",
      Action: ["sqs:ReceiveMessage", "sqs:DeleteMessage"],
      Resource: queue,
    },
  ]);
  assert.equal(grants.worker.length, 2);
  assert.equal(grants.worker[0].Action, "ses:SendEmail");
  assert.deepEqual(grants.worker[0].Resource, [
    ses + "identity/*",
    ses + "configuration-set/" + r.configurationSet,
  ]);
  assert.deepEqual(grants.worker[1], tracking);
  const reordered = structuredClone(observation);
  reordered["get-role-policy"].PolicyDocument.Statement.reverse();
  assert.deepEqual((await verify(reordered)).worker, grants.worker);
  const overrides = (x) => x["get-role-policy"].PolicyDocument.Statement[1];
  for (const change of [
    (x) => (x["get-caller-identity"].Account = "000000000000"),
    (x) =>
      (x["describe-stacks"].Stacks[0].Parameters[0].ParameterValue = "false"),
    (x) => (x["list-email-identities"].EmailIdentities = []),
    (x) => (x["get-configuration-set"].DeliveryOptions.TlsPolicy = "OPTIONAL"),
    (x) => (x["get-topic-attributes"].Attributes.KmsMasterKeyId = ""),
    (x) =>
      (x["get-subscription-attributes"].Attributes.RawMessageDelivery = "true"),
    (x) => (x.dlq.Attributes.ApproximateNumberOfMessages = "1"),
    (x) => (x["get-account"].ProductionAccessEnabled = true),
    (x) => x["describe-stacks"].Stacks[0].Parameters.pop(),
    (x) =>
      (x["get-role-policy"].PolicyDocument.Statement[0].Condition.StringEquals[
        "ses:FromAddress"
      ] = "other@example.net"),
    (x) => x["get-role-policy"].PolicyDocument.Statement[0].Resource.push("*"),
    (x) => x["get-role-policy"].PolicyDocument.Statement.pop(),
    (x) => x["get-role-policy"].PolicyDocument.Statement.push(tracking),
    (x) => (x["get-role-policy"].PolicyDocument.Statement[0] = tracking),
    (x) => (overrides(x).Resource = ses + "identity/*"),
    (x) => (overrides(x).Action = "ses:*"),
    (x) =>
      (overrides(x).Condition.StringEquals["ses:OpenTrackingEnabled"] =
        "ENABLED"),
    (x) =>
      delete overrides(x).Condition.StringEquals["ses:ClickTrackingEnabled"],
    (x) => delete overrides(x).Condition.Bool,
    (x) =>
      (overrides(x).Condition.StringEquals["aws:RequestedRegion"] =
        "us-east-1"),
  ]) {
    const changed = structuredClone(observation);
    change(changed);
    await assert.rejects(verify(changed), /AWS kontrolü/);
  }
  assert(grants.verified("tester@example.org"));
  assert(grants.verified("another@verified.example.org"));
  assert(!grants.verified("waiting@example.net"));
  assert(!grants.verified("another@unverified.example.org"));
  assert(!grants.verified("other@example.org"));
  assert.deepEqual(
    grants.worker[0].Condition["ForAllValues:StringLike"]["ses:Recipients"],
    ["tester@example.org", "*@verified.example.org"],
  );
  return grants.verified;
}
