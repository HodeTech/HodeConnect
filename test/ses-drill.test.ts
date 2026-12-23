import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setTimeout as pause } from "node:timers/promises";
import { example } from "../scripts/ses/example.js";
import { review } from "../scripts/ses/review.js";
import { digest, randomToken } from "../src/access/registry.js";
import { submission } from "../src/api/openapi.js";
import { edition } from "../src/messages/catalog.js";
import { render } from "../src/messages/render.js";
import { guardedPoll } from "../src/delivery/ses/poller.js";
import { normalize, queueUrl } from "../src/delivery/ses/events.js";
import { verifySesProfiles } from "../src/delivery/ses/profile.js";
import { encodedBytes } from "../src/storage/accounting.js";
import { gate, scoped, worker } from "./private-fixture.js";
import { address, lab, event, matrix } from "./ses-fixture.js";
test("M3-03 | simulator requires the independently reviewed profile, allows bearer rotation", () => {
  const { app, approved } = lab("matrix");
  assert.throws(() => verifySesProfiles([app], undefined));
  app.credentials[0]!.sha256 = digest(randomToken());
  verifySesProfiles([app], approved.profile);
  const other = lab("billing");
  verifySesProfiles(
    [app, other.app],
    [other.approved.profile, approved.profile].join(","),
  );
  for (const invalid of [
    approved.profile,
    approved.profile + "," + approved.profile,
    [approved.profile, other.approved.profile, ""].join(","),
    [approved.profile, other.approved.profile, approved.profile].join(","),
  ])
    assert.throws(
      () => verifySesProfiles([app, other.app], invalid),
      /SES profile review required/,
    );
  assert.throws(() =>
    verifySesProfiles([{ ...app, workload: "2".repeat(64) }], approved.profile),
  );
  const sink = { ...app, route: { type: "sink" as const } };
  verifySesProfiles([sink], undefined);
  assert.throws(() => verifySesProfiles([sink], approved.profile));
  app.capacity!.provider.second++;
  assert.throws(() => verifySesProfiles([app], approved.profile));
  app.capacity!.provider.second--;
  app.catalog!.generation++;
  assert.throws(() => verifySesProfiles([app], approved.profile));
  delete app.catalog;
  assert.throws(() => verifySesProfiles([app], approved.profile));
  app.enabled = false;
  assert.throws(() => verifySesProfiles([app], approved.profile));
  verifySesProfiles([app], undefined);
});

test("M3-03 | approved bilingual commands, receipts, out-of-order outcomes and one settlement", async (t) => {
  const {
    app,
    r,
    calls,
    queue,
    provider,
    ledger,
    transport,
    evidence,
    s,
    post,
    get,
  } = await matrix(t);
  await gate(app);
  await s.cycle();
  let maximum = 0;
  for (const [name, events, state] of [
    ["success", ["DeliveryDelay", "Delivery", "Send"], "delivered"],
    ["bounce", ["Bounce"], "bounced"],
    ["complaint", ["Delivery", "Complaint"], "complained"],
    ["suppressionlist", ["Bounce"], "suppressed"],
    ["ooto", ["Bounce"], "bounced"],
    ["success", ["Reject"], "failed"],
    ["success", ["Rendering Failure"], "failed"],
    ["success", [], "failed"],
  ] as const) {
    s.body.to.address = address(name);
    s.body.template.locale = calls.length % 2 ? "tr-TR" : "en-US";
    const message = await post();
    transport.refuse = !events.length;
    const before = calls.length;
    assert(await s.dispatch());
    assert.equal(calls.length, before + 1);
    const call = calls.at(-1)!;
    const { input } = call;
    const attempt = input.EmailTags![0]!.Value!;
    const selected = edition(app.catalog!, s.body)!;
    const mail = render(app, s.body, attempt, selected.pin);
    const bytes = encodedBytes(mail);
    maximum = Math.max(maximum, bytes);
    assert(bytes <= provider.features.maxEncodedBytes);
    assert.equal(mail.subject, selected.copy.subject);
    assert.match(mail.html, /UptimeFinch/);
    const utf8 = (Data: string) => ({ Data, Charset: "UTF-8" });
    assert.deepEqual(input, {
      FromEmailAddress: app.from.alerts,
      ConfigurationOverrides: {
        Tracking: {
          OpenTrackingEnabled: "DISABLED",
          ClickTrackingEnabled: "DISABLED",
        },
      },
      Destination: { ToAddresses: [s.body.to.address] },
      ConfigurationSetName: r.configurationSet,
      EmailTags: [{ Name: "hm_attempt", Value: attempt }],
      Content: {
        Simple: {
          Subject: utf8(mail.subject),
          Body: { Text: utf8(mail.text), Html: utf8(mail.html) },
        },
      },
    });
    for (const type of events) {
      const body = event(r, call, type);
      queue.push(body);
      await s.cycle();
      const first = await s.state(message.id);
      if (type === "DeliveryDelay") assert.equal(first.state, "delayed");
      if (type === "Delivery") assert.equal(first.state, "delivered");
      if (name === "ooto")
        assert.deepEqual(await evidence(message.id), [{ kind: "soft_bounce" }]);
      queue.push(body);
      await s.cycle();
      assert.deepEqual(await s.state(message.id), first);
    }
    assert.equal(queue.pending.length, 0);
    assert.equal((await get(message.id)).state, state);
    assert.equal((await evidence(message.id)).length, events.length);
    assert.deepEqual(await ledger(message.id), [
      { outcome: events.length ? "debit" : "release" },
    ]);
    if (name === "ooto") {
      const again = await s.post();
      assert.equal(again.state, "queued");
      await s.write.cancel(s.caller, again.id);
    }
    if (["bounce", "complaint", "suppressionlist"].includes(name))
      assert.equal((await s.post()).state, "suppressed");
  }
  t.diagnostic(
    `offline matrix: ${calls.length} handoffs, ${queue.removed} acknowledgements, max encoded bound ${maximum} bytes`,
  );
});

test("M3-03 | active version 2 billing copy carries the reviewed support reply address", async () => {
  const { app, r, calls, queue, start } = lab("billing");
  const s = await start();
  await gate(app);
  await s.cycle();
  const request = submission(
    JSON.parse(readFileSync("contracts/examples/renewal.json", "utf8")),
  );
  delete request.sendAt;
  request.expiresAt = s.body.expiresAt;
  request.to = { address: address("success") };
  request.template.locale = "tr-TR";
  const message = await s.write.submit(s.caller, request, randomToken());
  assert(await s.dispatch());
  const call = calls[0]!;
  assert.equal(call.input.FromEmailAddress, app.from.billing);
  assert.deepEqual(call.input.ReplyToAddresses, [app.support]);
  assert.equal(
    call.input.Content!.Simple!.Subject!.Data,
    edition(app.catalog!, request)!.copy.subject,
  );
  queue.push(event(r, call, "Delivery"));
  await s.cycle();
  assert.equal((await s.state(message.id)).state, "delivered");
});

test("M3-03 | mismatched and malformed proof stays on the queue, suppression is retained", async () => {
  const { app, r, calls, queue, start, evidence } = lab("invalid");
  const s = await start();
  await gate(app);
  await s.cycle();
  const msg = await s.post();
  assert(await s.dispatch());
  const call = calls[0]!;
  const transform = (type: string, patch: object) => {
    const body = JSON.parse(event(r, call, type));
    body.Message = JSON.stringify({ ...JSON.parse(body.Message), ...patch });
    return JSON.stringify(body);
  };
  const parse = (body: string) =>
    normalize(r, {
      transport: "queue",
      queueRef: queueUrl(r),
      raw: Buffer.from(body),
    });
  const recipient = { emailAddress: s.body.to.address };
  for (const complaintSubType of [
    "OnAccountSuppressionList",
    "OnTenantSuppressionList",
    null,
  ]) {
    const result = parse(
      transform("Complaint", {
        complaint: { complainedRecipients: [recipient], complaintSubType },
      }),
    );
    assert(result.outcome === "verified");
    assert.equal(
      result.events[0]!.kind,
      complaintSubType ? "suppressed" : "complaint",
    );
  }
  for (const [bounceType, bounceSubType, kind] of [
    ["Transient", "General", "soft_bounce"],
    ["Permanent", "NoEmail", "hard_bounce"],
    ["Undetermined", "Undetermined", "soft_bounce"],
    ["Transient", "MailboxFull", "soft_bounce"],
    ["Transient", "CustomTimeoutExceeded", "soft_bounce"],
    ["Permanent", "OnAccountSuppressionList", "suppressed"],
    ["Permanent", "OnTenantSuppressionList", "suppressed"],
    ["Permanent", "MailboxFull", null],
    ["Permanent", "AttachmentRejected", null],
    ["Permanent", "Undetermined", null],
    ["Undetermined", "General", null],
    ["Transient", "NoEmail", null],
    ["Transient", "EmailValidationSuppressed", null],
    ["Permanent", "Unknown", null],
  ] as const) {
    const result = parse(
      transform("Bounce", {
        bounce: { bounceType, bounceSubType, bouncedRecipients: [recipient] },
      }),
    );
    if (!kind) assert.equal(result.outcome, "quarantine");
    else {
      assert(result.outcome === "verified");
      assert.equal(result.events[0]!.kind, kind);
    }
  }
  for (const body of [
    event(r, call, "Delivery", { sendingAccountId: "000000000000" }),
    event(r, call, "Delivery", { messageId: "unrelated" }),
    event(r, call, "Delivery", {
      tags: {
        "ses:configuration-set": [r.configurationSet],
        hm_attempt: ["att_" + "x".repeat(24)],
      },
    }),
    event(r, call, "Delivery", { destination: [address("bounce")] }),
    event({ ...r, topic: "other" }, call, "Delivery"),
    transform("Send", { send: null }),
    transform("Reject", { reject: {} }),
    transform("Rendering Failure", { failure: { templateName: "missing" } }),
  ])
    queue.push(body);
  await assert.rejects(s.cycle(), /review/);
  assert.equal(queue.removed, 0);
  assert.deepEqual(await evidence(msg.id), []);
  assert.equal((await s.state(msg.id)).state, "submitted");
  queue.push(
    transform("Bounce", {
      bounce: {
        bounceType: "Permanent",
        bounceSubType: "EmailValidationSuppressed",
        bouncedRecipients: [{ emailAddress: s.body.to.address }],
      },
    }),
  );
  await assert.rejects(s.cycle(), /review/);
  assert.equal((await s.state(msg.id)).state, "suppressed");
  assert.equal(queue.removed, 1);
});

test("M3-04 | retry a lost stop before the next long receive", async () => {
  const operations: string[] = [];
  let offline = true;
  const cycle = guardedPoll(
    async () => {
      operations.push("receive");
      if (offline) throw Error("Inbox unavailable");
      return true;
    },
    new AbortController().signal,
    async (healthy) => {
      operations.push(healthy ? "healthy" : "stop");
      if (offline) throw Error("Database unavailable");
      return healthy;
    },
  );
  await assert.rejects(cycle(), /Database/);
  offline = false;
  await assert.rejects(cycle(), /review/);
  assert.deepEqual(operations, ["receive", "stop", "stop", "receive"]);
});

test("M3-04 | first invalid item fences dispatch before the next acknowledgement", async () => {
  const { app, r, queue, start, calls } = lab("batch");
  const s = await start();
  await gate(app);
  await s.cycle();
  await s.post();
  assert(await s.dispatch());
  await s.post();
  queue.push(
    event(r, calls[0]!, "Delivery", { sendingAccountId: "000000000000" }),
  );
  queue.push(event(r, calls[0]!, "Delivery"));
  const remove = queue.remove.bind(queue);
  queue.remove = async (id) => {
    await assert.rejects(s.dispatch(), { status: 503 });
    return remove(id);
  };
  await assert.rejects(s.cycle(), /review/);
  assert.equal(calls.length, 1);
  assert.equal(queue.removed, 1);
  assert.equal(queue.pending.length, 1);
});

test("M3-04 | intake loss, independent identity stop, late replay and rate-limited drain", async (t) => {
  const { app, r, approved, dossier, calls, queue, start, evidence, ledger } =
    lab("outage");
  assert("digest" in approved);
  const planDigest = approved.digest;
  const first = await start();
  await first.cycle();
  review(dossier, planDigest);
  await gate(app);
  const sent = await first.post();
  assert(await first.dispatch());
  const late = await first.post();
  await pause(1100);
  assert(await first.dispatch());
  const pending = [await first.post(), await first.post(), await first.post()];
  queue.offline = true;
  await assert.rejects(first.cycle(), /offline/);
  const blocked = async (s: typeof first) => {
    await assert.rejects(s.dispatch(), { status: 503 });
    assert.equal(calls.length, 2);
    assert.deepEqual(await ledger(pending[0]!.id), []);
  };

  // Local stand-in for an independent observer. Use timestamps from actual
  // normalized fixture events, never their time of replay or observation.
  async function snapshot(epoch: number, body: string) {
    const result = normalize(r, {
      transport: "queue",
      queueRef: queueUrl(r),
      raw: Buffer.from(body),
    });
    assert(result.outcome === "verified");
    const time = result.events[0]!.occurredAt;
    assert(time);
    const [row] = await scoped(
      worker,
      app,
      `select healthy and checked between clock_timestamp()-interval '30 seconds'
      and clock_timestamp() as ok from hm_intake where route=$1 and epoch=$2`,
      [approved.route, epoch],
    );
    assert.equal(row?.ok, true);
    const data = example();
    data.observed.feedback.intakeHealthy = row.ok;
    data.observed.feedback.lastCorrelatedAt = time;
    return data;
  }
  function verifyRecovery(observation: typeof dossier, cutoff: number) {
    review(observation, planDigest);
    assert(
      Date.parse(observation.observed.feedback.lastCorrelatedAt) > cutoff,
      "pre-stop evidence",
    );
  }

  await blocked(first);
  queue.offline = false;
  const restarted = await start();
  await assert.rejects(restarted.cycle(), /review/);
  await blocked(restarted);
  await gate(app, 1, 0, false);
  const outage = Date.now();
  await pause(5);
  const proof = event(r, calls[0]!, "Delivery");
  queue.push(proof);
  queue.failDelete = true;
  await assert.rejects(restarted.cycle(), /acknowledge/);
  const delivered = await first.state(sent.id);
  assert.equal(delivered.state, "delivered");
  queue.failDelete = false;
  await assert.rejects(restarted.cycle(), /review/);
  assert.equal(queue.pending.length, 0);
  assert.deepEqual(await first.state(sent.id), delivered);
  assert.deepEqual(await evidence(sent.id), [{ kind: "delivered" }]);
  assert.deepEqual(await ledger(sent.id), [{ outcome: "debit" }]);
  const second = await start(2);
  await second.cycle();
  await blocked(second);
  assert.throws(() => verifyRecovery(dossier, outage), /pre-stop/);
  const renewed = await snapshot(2, proof);
  verifyRecovery(renewed, outage);
  await gate(app, 2);

  const lost = structuredClone(renewed);
  Object.assign(lost.observed.identity, { VerifiedForSendingStatus: false });
  assert.throws(() => review(lost, planDigest));
  // Only the simulated controller has the platform role.
  await gate(app, 2, 0, false);
  const loss = Date.now();
  const oldSend = event(r, calls[0]!, "Send");
  queue.push(oldSend);
  await second.cycle();
  assert.deepEqual(await evidence(sent.id), [
    { kind: "accepted" },
    { kind: "delivered" },
  ]);
  assert.deepEqual(await first.state(sent.id), delivered);
  await blocked(second);
  await assert.rejects(gate(app, 2));
  const stale = await snapshot(2, oldSend);
  assert.throws(() => verifyRecovery(stale, loss), /pre-stop/);

  const newDelivery = event(r, calls[1]!, "Delivery");
  queue.push(newDelivery);
  await second.cycle();
  assert.equal((await second.state(late.id)).state, "delivered");
  assert.deepEqual(await ledger(late.id), [{ outcome: "debit" }]);
  const recovered = await start(3);
  await recovered.cycle();
  await blocked(recovered);
  verifyRecovery(await snapshot(3, newDelivery), loss);
  await gate(app, 3);
  const begin = performance.now();
  for (let i = 0; i < pending.length; i++) {
    while (!(await recovered.dispatch())) {
      assert(performance.now() - begin < 15000, "Backlog failed to drain");
      await pause(150);
    }
    queue.push(event(r, calls.at(-1)!, "Delivery"));
    await recovered.cycle();
  }
  const elapsed = performance.now() - begin;
  const intervals = await scoped(
    worker,
    app,
    `select min(gap) >= interval '1 second' as paced
    from (select created - lag(created) over(order by created) gap from hm_ledger) d`,
  );
  assert.deepEqual(intervals, [{ paced: true }]);
  assert.equal(calls.length, 2 + pending.length);
  for (const m of pending) {
    assert.equal((await recovered.state(m.id)).state, "delivered");
    assert.deepEqual(await ledger(m.id), [{ outcome: "debit" }]);
  }
  assert.equal(await recovered.dispatch(), false);
  t.diagnostic(
    `synthetic drain: ${pending.length} deliveries, ${elapsed.toFixed(0)} ms, limit ${app.capacity!.provider.second}/s, no pending messages`,
  );
});

test("M3-03 | private copy admission, one simulator envelope per attempt, separate feedback and accounting", async () => {
  const { app, r, calls, queue, start, ledger } = lab("copies");
  const s = await start();
  await gate(app);
  await s.cycle();
  const denied = {
    ...s.body,
    to: { ...s.body.to, bcc: [{ address: "outside@example.org" }] },
  };
  await assert.rejects(s.write.submit(s.caller, denied, randomToken()), {
    status: 403,
  });
  s.body.to.cc = [{ address: address("bounce") }];
  s.body.to.bcc = [{ address: address("complaint") }];
  const key = randomToken();
  const receipt = await s.post(key);
  const ids = [
    receipt.id,
    receipt.copies!.cc[0]!.id,
    receipt.copies!.bcc[0]!.id,
  ];
  for (const _ of ids) {
    assert(await s.dispatch());
    const call = calls.at(-1)!;
    const destinations = call.input.Destination!.ToAddresses!;
    assert.equal(destinations.length, 1);
    const raw = Buffer.from(call.input.Content!.Raw!.Data!).toString();
    assert(
      raw.includes("To: " + address("success")) &&
        raw.includes("Cc: " + address("bounce")),
    );
    assert(!raw.includes(address("complaint")));
    queue.push(
      event(
        r,
        call,
        destinations[0] === address("bounce")
          ? "Bounce"
          : destinations[0] === address("complaint")
            ? "Complaint"
            : "Delivery",
      ),
    );
    await s.cycle();
  }
  assert.equal(new Set(calls.map((c) => c.receipt)).size, 3);
  const retry = await s.post(key);
  assert.deepEqual(
    [retry.state, retry.copies!.cc[0]!.state, retry.copies!.bcc[0]!.state],
    ["delivered", "bounced", "complained"],
  );
  for (const id of ids)
    assert.deepEqual(await ledger(id), [{ outcome: "debit" }]);
  assert(!(await s.dispatch()));
});
