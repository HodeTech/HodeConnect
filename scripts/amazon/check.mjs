import { fingerprint } from "../../dist/src/platform/plan.js";
import {
  checkAWS,
  mailStatus,
  reviewWindow,
  sandboxReady,
  sessions,
  awsEnv,
} from "./aws.mjs";
const trust = {
  Statement: [
    {
      Effect: "Allow",
      Action: "sts:AssumeRole",
      Principal: { AWS: "arn:aws:iam::123456789012:role/test" },
    },
  ],
};
import { resources } from "../../dist/scripts/ses/plan.js";
// No cloud commands, personal configuration or network provider. Exercise the actual
// browser, mTLS, application stores, runtime grants and dedicated message selection.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { spawn } from "node:child_process";
import {
  existsSync,
  statSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  appendFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Pool } from "pg";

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

import { submission } from "../../dist/src/api/openapi.js";
import { Store } from "../../dist/src/storage/store.js";
import { intakeHeartbeat } from "../../dist/src/storage/gate.js";
import { verifySesStartup } from "../../dist/src/delivery/ses/profile.js";
import { SesTransport } from "../../dist/src/delivery/ses/send.js";
import { dispatch } from "../../dist/src/delivery/worker.js";
import {
  controller,
  database,
  docker as runDocker,
  storeFile,
} from "./database.mjs";
import { runtime, settings, recoverLocalState } from "./setup.mjs";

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
    senderTrust: fingerprint({ trust, boundary: null }),
    intakeRole: "hc-intake",
    stack: "hc-test",
    policy: "hc-mail",
  };
  const file = join(root, "staging.json");
  const config = JSON.stringify({ application, bindings });
  storeFile(file, config);
  storeFile(join(root, "review.sha256"), digest(config));
  const verified = settings(root);
  const selected = settings(root, {
    HC_SANDBOX_ADDRESSES: "tester@example.org, Other@example.net",
  });
  assert.equal(selected.pin, verified.pin);
  assert.deepEqual(selected.bindings.addresses, [
    "tester@example.org",
    "Other@example.net",
  ]);
  assert.throws(
    () => settings(root, { HC_SANDBOX_ADDRESSES: "" }),
    /address selection/,
  );
  appendFileSync(file, " ");
  assert.throws(() => settings(root), /Review required/);
  return verified;
}
const root = mkdtempSync(join(tmpdir(), "hc-check-"));
const name = "hc-check-" + randomBytes(12).toString("hex");
const pools = [];
let gate;
function pool(connectionString) {
  const p = new Pool({ connectionString });
  pools.push(p);
  return p;
}
try {
  const { app: application, bindings, pin } = fixture(root);
  const auditFile = join(root, "audit-check.jsonl");
  storeFile(
    auditFile,
    JSON.stringify({ id: "change", result: "pending" }) + "\n",
  );
  assert.throws(() => recoverLocalState(root), /Pending staff change/);
  appendFileSync(
    auditFile,
    JSON.stringify({ id: "change", result: "applied" }) + "\n",
  );
  recoverLocalState(root);
  const verified = await verifyPreflight(application, bindings);
  // Startup and subsequent AWS calls consume the same interval.
  assert.deepEqual(reviewWindow(1000, 26000), { delay: 35000, fresh: true });
  assert.deepEqual(reviewWindow(61000, 121000), { delay: 0, fresh: true });
  assert.deepEqual(reviewWindow(1000, 91000), { delay: 0, fresh: false });
  await verifyFailedRun(root, pin, name);
  // Prove a killed setup can be retried and a name collision cannot replace an unrelated container.
  const tokenLabel = randomBytes(16).toString("hex");
  const docker = (...args) => runDocker(args);
  // Fault after Docker startup. No migrations exist in this temporary directory.
  const project = process.cwd();
  try {
    process.chdir(root);
    await assert.rejects(database(root, pin, name), {
      code: "ENOENT",
      path: "db/001.sql",
    });
  } finally {
    process.chdir(project);
  }
  assert(!existsSync(join(root, "database.json")));
  assert(!existsSync(join(root, "database.pending")));
  assert.equal(docker("ps", "-aq", "--filter", "name=^/" + name + "$"), "");
  const scratch = docker(
    "create",
    "--name",
    name,
    "--label",
    "com.hodeconnect.install=" + tokenLabel,
    "postgres@sha256:cf78e76683b9ca8c5733cbbdce6c9262b45b6767934dd0a95e671f9a0fc20685",
  );
  try {
    await assert.rejects(database(root, pin, name));
    assert.equal(docker("inspect", "--format", "{{.Id}}", name), scratch);
    assert(!existsSync(join(root, "database.json")));
    storeFile(join(root, "database.pending"), {
      pid: 2147483646,
      token: tokenLabel,
    });
  } catch (error) {
    docker("rm", "-fv", scratch);
    throw error;
  }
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
  // The public console now accepts only the synthetic development fixture.
  assert.throws(() => createExplorer(app, token));
  const address = "tester@example.org";
  const body = JSON.parse(
    readFileSync("contracts/examples/incident.json", "utf8"),
  );
  body.to = { address };
  body.expiresAt =
    new Date(Date.now() + 240000).toISOString().slice(0, 19) + "Z";
  const caller = authenticate([app], "Bearer " + token, Date.now());
  const prior = await writer.submit(caller, submission(body), randomToken());
  const { id } = await writer.submit(caller, submission(body), randomToken());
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
    const otp = new TOTP({ secret: Secret.fromBase32(secret) });
    const remaining = otp.remaining();
    if (remaining < 3000)
      await new Promise((r) => setTimeout(r, remaining + 100));
    const code = otp.generate();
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
      assert.equal(status.enabled, true);
      assert.equal(status.paused, false);
    }
  }
  assert.equal(sent.length, 1);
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
  runDocker(["stop", name]);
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
    "Synthetic SES · provider controls, feedback, reporting and restart passed",
  );
} finally {
  await gate?.close();
  await Promise.all(pools.map((p) => p.end()));
  if (existsSync(join(root, "database.json"))) runDocker(["rm", "-fv", name]);
  rmSync(root, { recursive: true, force: true });
}

async function verifyFailedRun(root, pin, name) {
  const marker = join(root, "database.pending");
  const orphan = "a".repeat(64);
  let removed = false,
    failCleanup = false;
  const manage = (args) => {
    const { token } = JSON.parse(readFileSync(marker, "utf8"));
    const label = "com.hodeconnect.install=" + token;
    if (args[0] === "run") {
      assert(args.includes(label));
      throw new Error("run interrupted");
    }
    if (args[0] === "ps") {
      assert(args.includes("name=^/" + name + "$"));
      assert(args.includes("label=" + label));
      return orphan;
    }
    assert.deepEqual(args, ["rm", "-fv", orphan]);
    if (failCleanup) throw new Error("cleanup failed");
    removed = true;
  };
  await assert.rejects(database(root, pin, name, manage), /run interrupted/);
  assert(removed && !existsSync(marker));
  failCleanup = true;
  await assert.rejects(database(root, pin, name, manage), /cleanup failed/);
  assert(existsSync(marker));
  assert(!existsSync(join(root, "database.json")));
  // Only the mock used this marker. The real interrupted-install drill follows.
  rmSync(marker);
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
  const domain = from.alerts.split("@")[1];
  const keyId = "00000000-0000-4000-8000-000000000001";
  const plan = resources(r, { ...bindings, topicKeyId: keyId }, domain, [
    from.alerts,
  ]);
  const attributes = {
    SqsManagedSseEnabled: "true",
    VisibilityTimeout: "120",
    ApproximateNumberOfMessages: "0",
    ApproximateNumberOfMessagesNotVisible: "0",
    ApproximateNumberOfMessagesDelayed: "0",
  };
  const observation = {
    "describe-key": {
      KeyMetadata: {
        KeyId: keyId,
        Arn: plan.kms.keyArn,
        KeyState: "Enabled",
        AWSAccountId: r.account,
      },
    },
    "get-caller-identity": { Account: r.account },
    "get-account": {
      SendingEnabled: true,
      ProductionAccessEnabled: false,
      EnforcementStatus: "HEALTHY",
      SendQuota: { Max24HourSend: 200, SentLast24Hours: 4, MaxSendRate: 1 },
    },
    "get-email-identity": {
      VerifiedForSendingStatus: true,
      FeedbackForwardingStatus: false,
      ConfigurationSetName: r.configurationSet,
      DkimAttributes: { Status: "SUCCESS", SigningEnabled: true },
      MailFromAttributes: {
        MailFromDomainStatus: "SUCCESS",
        MailFromDomain: "bounce." + domain,
        BehaviorOnMxFailure: "REJECT_MESSAGE",
      },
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
      VdmOptions: { DashboardOptions: { EngagementMetrics: "DISABLED" } },
      DeliveryOptions: { TlsPolicy: "REQUIRE" },
    },
    "get-configuration-set-event-destinations": {
      EventDestinations: [
        {
          Enabled: true,
          SnsDestination: { TopicArn: topic },
          MatchingEventTypes: [
            "SEND",
            "DELIVERY",
            "BOUNCE",
            "COMPLAINT",
            "REJECT",
          ],
        },
      ],
    },
    "get-topic-attributes": {
      Attributes: {
        TopicArn: topic,
        KmsMasterKeyId: plan.kms.keyArn,
        Policy: JSON.stringify(plan.topic.policy),
      },
    },
    "get-queue-attributes": {
      Attributes: {
        ...attributes,
        QueueArn: queue,
        MessageRetentionPeriod: "86400",
        Policy: JSON.stringify(plan.queue.policy),
        RedrivePolicy: JSON.stringify({
          maxReceiveCount: 5,
          deadLetterTargetArn: queue + "-dlq",
        }),
      },
    },
    dlq: {
      Attributes: {
        ...attributes,
        QueueArn: queue + "-dlq",
        MessageRetentionPeriod: "345600",
        Policy: JSON.stringify(plan.dlq.policy),
        RedriveAllowPolicy: JSON.stringify(plan.dlq.RedriveAllowPolicy),
      },
    },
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
    "get-role": {
      Role: {
        Arn: "arn:aws:iam::" + r.account + ":role/" + bindings.senderRole,
        AssumeRolePolicyDocument: trust,
      },
    },
    "list-role-policies": { PolicyNames: [bindings.policy] },
    "list-attached-role-policies": { AttachedPolicies: [] },
    "get-role-policy": {
      PolicyDocument: {
        Statement: [
          {
            Effect: "Allow",
            Action: "ses:SendEmail",
            Resource: [
              ses + "identity/" + domain,
              ses + "identity/tester@example.org",
              ses + "configuration-set/" + r.configurationSet,
            ],
            Condition: {
              Bool: { "aws:SecureTransport": "true" },
              "ForAllValues:StringLike": {
                "ses:Recipients": ["tester@example.org"],
              },
              Null: { "ses:Recipients": "false" },
              StringEquals: { "ses:FromAddress": from.alerts },
            },
          },
          tracking,
        ],
      },
    },
  };
  const calls = [];
  const inspect = async (service, cmd, ...args) => {
    if (service === "sts") {
      assert.equal(cmd, "get-caller-identity");
      return { Account: "123456789012" };
    }
    assert.equal(service, "sesv2");
    calls.push(cmd);
    if (cmd === "get-account")
      return {
        ...observation[cmd],
        Details: { ReviewDetails: { Status: "DENIED", CaseId: "private" } },
      };
    assert.deepEqual(args, ["--email-identity", domain]);
    return observation[cmd];
  };
  await assert.rejects(
    mailStatus([domain], inspect, "123456789013"),
    /HC_EXPECTED_AWS_ACCOUNT/,
  );
  const snapshot = await mailStatus([domain, domain], inspect, "123456789012");
  assert.deepEqual(snapshot, {
    region: "eu-north-1",
    sending: true,
    healthy: true,
    productionAccess: false,
    review: "DENIED",
    identities: [{ domain, verified: true, dkim: true, mailFrom: true }],
  });
  await assert.rejects(mailStatus(["other@" + domain], inspect));
  assert.deepEqual(calls, ["get-account", "get-email-identity"]);
  const inspectSource = (source) => async (_, cmd, flag, value) =>
    source[flag === "--queue-url" && value.endsWith("-dlq") ? "dlq" : cmd];
  const verify = (source, selection = bindings) =>
    checkAWS(app, selection, inspectSource(source));
  await checkSessions(
    app,
    bindings,
    inspectSource(observation),
    await verify(observation),
  );
  assert(!(await verify(observation)).verified("another@verified.example.org"));
  const multiple = structuredClone(observation);
  multiple["list-email-identities"].EmailIdentities.push({
    IdentityName: "other@example.org",
    IdentityType: "EMAIL_ADDRESS",
    VerificationStatus: "SUCCESS",
  });
  await assert.rejects(verify(multiple), /izinli alıcı/);
  const grantOf = (x) => x["get-role-policy"].PolicyDocument.Statement[0];
  const extend = (x, identity, recipient) => {
    grantOf(x).Resource.push(ses + "identity/" + identity);
    grantOf(x).Condition["ForAllValues:StringLike"]["ses:Recipients"].push(
      recipient,
    );
  };
  const expanded = structuredClone(multiple);
  extend(expanded, "other@example.org", "other@example.org");
  assert((await verify(expanded)).verified("other@example.org"));
  const selected = await verify(multiple, {
    ...bindings,
    addresses: ["tester@example.org", "waiting@example.net"],
  });
  assert(selected.verified("tester@example.org"));
  assert(!selected.verified("other@example.org"));
  assert(!selected.verified("waiting@example.net"));
  assert.deepEqual(
    selected.worker[0].Condition["ForAllValues:StringLike"]["ses:Recipients"],
    ["tester@example.org"],
  );
  assert.deepEqual(selected.worker[0].Resource, [
    ses + "configuration-set/" + r.configurationSet,
    ses + "identity/" + domain,
    ses + "identity/tester@example.org",
  ]);
  await assert.rejects(
    verify(multiple, { ...bindings, addresses: ["waiting@example.net"] }),
    /AWS kontrolü/,
  );
  bindings.domains = ["verified.example.org"];
  extend(observation, "verified.example.org", "*@verified.example.org");
  assert(await sandboxReady(async () => observation["get-account"]));
  assert(
    !(await sandboxReady(async () => ({
      ...observation["get-account"],
      ProductionAccessEnabled: true,
    }))),
  );
  const grants = await verify(observation);
  const paged = structuredClone(observation);
  const inventory = paged["list-email-identities"];
  const last = inventory.EmailIdentities.splice(1);
  inventory.NextToken = "second";
  const subscriptions = paged["list-subscriptions-by-topic"];
  const lastSubscriptions = subscriptions.Subscriptions.splice(0);
  subscriptions.NextToken = "more";
  const extra = await checkAWS(
    app,
    bindings,
    async (_, cmd, flag, value, option, token) => {
      if (cmd === "list-email-identities" && flag !== undefined) {
        assert.deepEqual([flag, value], ["--next-token", "second"]);
        return { EmailIdentities: last };
      }
      if (cmd === "list-subscriptions-by-topic" && option !== undefined) {
        assert.deepEqual(
          [flag, value, option, token],
          ["--topic-arn", topic, "--starting-token", "more"],
        );
        return { Subscriptions: lastSubscriptions };
      }
      return paged[
        flag === "--queue-url" && value.endsWith("-dlq") ? "dlq" : cmd
      ];
    },
  );
  assert(extra.verified("another@VERIFIED.EXAMPLE.ORG"));
  assert.equal(
    extra.canonical("Named@VERIFIED.EXAMPLE.ORG"),
    "Named@verified.example.org",
  );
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
    ses + "configuration-set/" + r.configurationSet,
    ses + "identity/" + domain,
    ses + "identity/verified.example.org",
    ses + "identity/tester@example.org",
  ]);
  assert.deepEqual(grants.worker[1], tracking);
  const shared = structuredClone(observation);
  const companion = { ...bindings, companions: ["companion"] };
  const subscription = {
    Protocol: "sqs",
    Endpoint: "arn:aws:sqs" + regional + "companion",
    SubscriptionArn: topic + ":companion",
  };
  shared["list-subscriptions-by-topic"].Subscriptions.push(subscription);
  assert.deepEqual((await verify(shared, companion)).worker, grants.worker);
  subscription.Endpoint = "arn:aws:sqs" + regional + "unlisted";
  await assert.rejects(verify(shared, companion), /SNS abonelikleri/);
  const reordered = structuredClone(observation);
  reordered["get-role-policy"].PolicyDocument.Statement.reverse();
  assert.deepEqual((await verify(reordered)).worker, grants.worker);
  const overrides = (x) => x["get-role-policy"].PolicyDocument.Statement[1];
  for (const change of [
    (x) =>
      x[
        "get-configuration-set-event-destinations"
      ].EventDestinations[0].MatchingEventTypes.pop(),
    (x) => delete x["get-configuration-set"].SendingOptions.SendingEnabled,
    (x) => delete x["get-configuration-set"].VdmOptions,
    (x) => (x["get-email-identity"].FeedbackForwardingStatus = true),
    (x) => (x["get-email-identity"].ConfigurationSetName = "other"),
    (x) =>
      (x["get-email-identity"].MailFromAttributes.MailFromDomain = "other"),
    (x) => (x["get-queue-attributes"].Attributes.VisibilityTimeout = "60"),
    (x) => (x["get-queue-attributes"].Attributes.Policy = "{}"),
    (x) => (x["get-topic-attributes"].Attributes.Policy = "{}"),
    (x) => (x["describe-key"].KeyMetadata.KeyState = "Disabled"),
    (x) =>
      x["list-subscriptions-by-topic"].Subscriptions.push({
        Protocol: "email",
      }),
    (x) => (x["get-account"].SendQuota.SentLast24Hours = 200),
    (x) => (x["get-caller-identity"].Account = "000000000000"),
    (x) =>
      (x["describe-stacks"].Stacks[0].Parameters[0].ParameterValue = "false"),
    (x) => (x["list-email-identities"].EmailIdentities = []),
    (x) => (x["get-configuration-set"].DeliveryOptions.TlsPolicy = "OPTIONAL"),
    (x) => (x["get-topic-attributes"].Attributes.KmsMasterKeyId = ""),
    (x) =>
      (x["get-subscription-attributes"].Attributes.RawMessageDelivery = "true"),
    (x) => (x.dlq.Attributes.ApproximateNumberOfMessages = "1"),
    (x) => delete grantOf(x).Condition["ForAllValues:StringLike"],
    (x) => x["list-role-policies"].PolicyNames.push("other"),
    (x) => x["list-attached-role-policies"].AttachedPolicies.push({}),
    (x) => (x["get-role"].Role.AssumeRolePolicyDocument = {}),
    (x) => (x["get-role"].Role.PermissionsBoundary = {}),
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

async function checkSessions(app, bindings, inspect, grants) {
  assert.equal(awsEnv.AWS_SHARED_CREDENTIALS_FILE, "/dev/null");
  assert.equal(awsEnv.AWS_EC2_METADATA_DISABLED, "true");
  assert.equal(awsEnv.AWS_IGNORE_CONFIGURED_ENDPOINT_URLS, "true");
  assert.equal(awsEnv.AWS_ACCESS_KEY_ID, undefined);
  const files = [],
    until = Date.now() + 600000;
  const mock = async (service, cmd, ...args) => {
    if (cmd !== "assume-role") return inspect(service, cmd, ...args);
    assert.equal(service, "sts");
    const role = args[args.indexOf("--role-arn") + 1].split("/").at(-1);
    const file = new URL(args[args.indexOf("--policy") + 1]);
    assert.equal(file.protocol, "file:");
    files.push(file);
    assert.equal(statSync(file).mode & 0o777, 0o600);
    const worker = role === bindings.senderRole;
    if (!worker) assert.equal(role, bindings.intakeRole);
    assert.deepEqual(
      JSON.parse(readFileSync(file, "utf8")).Statement,
      worker ? grants.worker : grants.intake,
    );
    return {
      Credentials: {
        AccessKeyId: "ASIA" + role,
        SecretAccessKey: randomToken(),
        SessionToken: randomToken(),
        Expiration: new Date(until + (worker ? 0 : 30000)).toISOString(),
      },
    };
  };
  const roles = await sessions(app, bindings, mock, root);
  assert.equal(roles.until, until - 60000);
  assert.equal(roles.worker.AWS_ACCESS_KEY_ID, "ASIA" + bindings.senderRole);
  assert.equal(roles.intake.AWS_ACCESS_KEY_ID, "ASIA" + bindings.intakeRole);
  assert.equal(files.length, 2);
  assert(files.every((file) => !existsSync(file)));
  await assert.rejects(
    sessions(
      app,
      bindings,
      async (...args) => {
        const result = await mock(...args);
        if (result.Credentials)
          result.Credentials.Expiration = new Date().toISOString();
        return result;
      },
      root,
    ),
    /kısa süreli rol/,
  );
  assert.equal(files.length, 4);
  assert(files.every((file) => !existsSync(file)));
}
