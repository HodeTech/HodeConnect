import { type TestContext } from "node:test";
import { X509Certificate } from "node:crypto";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { request } from "node:https";
import { once } from "node:events";
import { certificates } from "./tls-fixture.js";
import { server } from "../src/api/http.js";
import assert from "node:assert/strict";
import {
  SESv2ServiceException,
  type SendEmailCommandInput,
} from "@aws-sdk/client-sesv2";
import { example } from "../scripts/ses/example.js";
import { plan, testProfile } from "../scripts/ses/plan.js";
import {
  digest,
  randomToken,
  registry,
  type SesRoute,
} from "../src/access/registry.js";
import { iso, type Message } from "../src/messages/model.js";
import { SesTransport } from "../src/delivery/ses/send.js";
import { guardedPoll, poller, type Inbox } from "../src/delivery/ses/poller.js";
import { verifySesProfiles } from "../src/delivery/ses/profile.js";
import { dispatch } from "../src/delivery/worker.js";
import { intakeHeartbeat } from "../src/storage/gate.js";
import { intake, scoped, services, worker, vault } from "./private-fixture.js";

export const address = (name: string) => name + "@simulator.amazonses.com";

class Queue implements Inbox {
  pending: { Body: string; ReceiptHandle: string }[] = [];
  removed = 0;
  offline = false;
  failDelete = false;
  async receive() {
    if (this.offline) throw new Error("Queue offline");
    return [...this.pending];
  }
  async remove(id: string) {
    if (this.failDelete) throw new Error("Delete interrupted");
    const i = this.pending.findIndex((m) => m.ReceiptHandle === id);
    assert(i >= 0);
    this.pending.splice(i, 1);
    this.removed++;
  }
  push(Body: string) {
    this.pending.push({ Body, ReceiptHandle: randomToken() });
  }
}

type Handoff = {
  input: SendEmailCommandInput;
  receipt: string;
  sentAt: string;
};
export function event(
  r: SesRoute,
  { input, receipt, sentAt }: Handoff,
  eventType: string,
  override: object = {},
) {
  const recipient = input.Destination!.ToAddresses![0]!;
  const recipients = [{ emailAddress: recipient }];
  const bounceSubType = recipient === address("ooto") ? "AutoReply" : "General";
  const timestamp = new Date().toISOString();
  const details: Record<string, object> = {
    Send: { send: {} },
    Delivery: { delivery: { timestamp, recipients: [recipient] } },
    DeliveryDelay: {
      deliveryDelay: { timestamp, delayedRecipients: recipients },
    },
    Complaint: { complaint: { timestamp, complainedRecipients: recipients } },
    Bounce: {
      bounce: {
        timestamp,
        bouncedRecipients: recipients,
        bounceType: recipient === address("ooto") ? "Transient" : "Permanent",
        bounceSubType:
          recipient === address("suppressionlist")
            ? "Suppressed"
            : bounceSubType,
      },
    },
    Reject: { reject: { reason: "Bad content" } },
    "Rendering Failure": {
      failure: { templateName: "fixture", errorMessage: "synthetic" },
    },
  };
  const mail = {
    messageId: receipt,
    sendingAccountId: r.account,
    timestamp: sentAt,
    destination: [recipient],
    tags: {
      "ses:configuration-set": [r.configurationSet],
      hm_attempt: [input.EmailTags![0]!.Value],
    },
    ...override,
  };
  return JSON.stringify({
    Type: "Notification",
    TopicArn: `arn:aws:sns:${r.region}:${r.account}:${r.topic}`,
    Message: JSON.stringify({ eventType, mail, ...details[eventType] }),
  });
}

export function lab(
  kind:
    | "matrix"
    | "invalid"
    | "billing"
    | "outage"
    | "batch"
    | "mailbox"
    | "copies",
  workload?: string,
) {
  const dossier = example();
  const target = dossier.target;
  const profile = target.application;
  if (kind !== "outage") {
    if (kind === "billing") {
      const sample = JSON.parse(
        readFileSync("contracts/catalog/examples.json", "utf8"),
      ).find((a: { project: string }) => a.project === "sample");
      Object.assign(profile, sample, {
        environment: "staging",
        route: profile.route,
      });
    }
    profile.organization = "m3-" + kind;
    profile.catalog!.scope = [
      profile.organization,
      profile.project,
      profile.app,
      profile.environment,
    ].join("/");
    for (const product of profile.catalog!.products)
      product.owner = profile.catalog!.scope;
    assert(profile.route.type === "ses-simulator");
    profile.route.account = {
      matrix: "990000003002",
      invalid: "990000003003",
      billing: "990000003004",
      batch: "990000003005",
      mailbox: "990000003006",
      copies: "990000003007",
    }[kind];
    profile.capacity!.provider.second = 20;
  }
  if (kind === "copies") profile.catalog!.products[0]!.allowCopies = true;
  if (workload) profile.workload = workload;
  const token = randomToken();
  if (kind === "mailbox") {
    profile.route = JSON.parse(
      readFileSync("contracts/examples/ses-test-route.json", "utf8"),
    );
  }
  const approved = kind === "mailbox" ? testProfile(profile) : plan(target);
  const app = registry([
    {
      ...profile,
      credentials: [
        {
          sha256: digest(token),
          scopes: [
            "messages.write",
            "messages.read",
            "messages.cancel",
            "events.read",
          ],
          expiresAt: iso(Date.now() + 3600000),
        },
      ],
    },
  ])[0]!;
  verifySesProfiles([app], approved.profile);
  const r = app.route;
  assert(r.type !== "sink");
  const queue = new Queue();
  const calls: Handoff[] = [];
  const transport = { refuse: false };
  const provider = new SesTransport(r, async (cmd) => {
    const receipt = randomToken();
    calls.push({ input: cmd.input, receipt, sentAt: new Date().toISOString() });
    if (transport.refuse)
      throw new SESv2ServiceException({
        name: "MessageRejected",
        $metadata: { httpStatusCode: 400, attempts: 1, requestId: "fixture" },
        $fault: "client",
      });
    return { MessageId: receipt };
  });
  async function start(epoch = 1) {
    const s = services(app, vault, epoch);
    await s.write.ready(app);
    await s.send.ready(app);
    await s.inbox.ready(app);
    const poll = poller(
      s.inbox,
      app,
      r as SesRoute,
      provider,
      undefined,
      queue,
    );
    const cycle = guardedPoll(poll, new AbortController().signal, (ok) =>
      intakeHeartbeat(intake, app, epoch, ok),
    );
    return {
      ...s,
      cycle,
      dispatch: () => dispatch(s.send, app, provider),
      state: (id: string) => s.write.get(s.caller, id),
    };
  }
  const ledger = (id: string) =>
    scoped(worker, app, "select outcome from hm_ledger where message_id=$1", [
      id,
    ]);
  const evidence = (id: string) =>
    scoped(
      intake,
      app,
      "select kind from hm_evidence where message_id=$1 order by kind",
      [id],
    );
  return {
    app,
    r,
    approved,
    token,
    dossier,
    start,
    calls,
    transport,
    queue,
    provider,
    ledger,
    evidence,
  };
}

export async function matrix(
  t: TestContext,
  kind: "matrix" | "mailbox" = "matrix",
) {
  const dir = mkdtempSync(join(tmpdir(), "hc-matrix-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  certificates(dir);
  const file = (name: string) => readFileSync(join(dir, name));
  const cert = file("client.pem");
  const fingerprint = new X509Certificate(cert).fingerprint256
    .replaceAll(":", "")
    .toLowerCase();
  const fixture = lab(kind, fingerprint);
  const s = await fixture.start();
  const api = server([fixture.app], s.write, undefined, dir);
  api.listen(0, "127.0.0.1");
  await once(api, "listening");
  t.after(() => {
    api.close();
    api.closeAllConnections();
  });
  const location = api.address();
  assert(location && typeof location !== "string");
  const call = async (
    id?: string,
    expected = id ? 200 : 202,
  ): Promise<Message> => {
    const req = request({
      hostname: "127.0.0.1",
      port: location.port,
      agent: false,
      ca: file("ca.pem"),
      cert,
      key: file("client-key.pem"),
      path: "/v1/messages" + (id ? "/" + id : ""),
      method: id ? "GET" : "POST",
      headers: {
        Authorization: "Bearer " + fixture.token,
        ...(id
          ? {}
          : {
              "Content-Type": "application/json",
              "Idempotency-Key": randomToken(),
            }),
      },
    });
    const response = once(req, "response");
    req.end(id ? undefined : JSON.stringify(s.body));
    const [res] = (await response) as [import("node:http").IncomingMessage];
    let text = "";
    for await (const chunk of res.setEncoding("utf8")) text += chunk;
    assert.equal(res.statusCode, expected);
    if (expected === 403) assert(!text.includes(s.body.to.address));
    return JSON.parse(text);
  };
  return {
    ...fixture,
    s,
    post: () => call(),
    deny: () => call(undefined, 403),
    get: (id: string) => call(id),
  };
}
