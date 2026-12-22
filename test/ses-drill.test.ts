import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setTimeout as pause } from "node:timers/promises";
import { review } from "../scripts/ses/review.js";
import { digest, randomToken } from "../src/access/registry.js";
import { submission } from "../src/api/openapi.js";
import { edition } from "../src/messages/catalog.js";
import { render } from "../src/messages/render.js";
import { verifySimulatorProfiles } from "../src/delivery/ses/profile.js";
import { encodedBytes } from "../src/storage/accounting.js";
import { gate, scoped, worker } from "./private-fixture.js";
import { address, lab, event, matrix } from "./ses-fixture.js";
test("M3-03 | simulator requires the independently reviewed profile, allows credential rotation", () => {
  const { app, approved } = lab("matrix");
  assert.throws(() => verifySimulatorProfiles([app], undefined));
  app.credentials[0]!.sha256 = digest(randomToken());
  verifySimulatorProfiles([app], approved.profile);
  app.capacity!.provider.second++;
  assert.throws(() => verifySimulatorProfiles([app], approved.profile));
  app.capacity!.provider.second--;
  app.catalog!.generation++;
  assert.throws(() => verifySimulatorProfiles([app], approved.profile));
  delete app.catalog;
  assert.throws(() => verifySimulatorProfiles([app], approved.profile));
  app.enabled = false;
  verifySimulatorProfiles([app], undefined);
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

test("M3-04 | intake loss, independent identity stop, late replay and rate-limited drain", async (t) => {
  const { app, r, approved, dossier, calls, queue, start, evidence, ledger } =
    lab("outage");
  const first = await start();
  await gate(app);
  await first.cycle();
  const sent = await first.post();
  assert(await first.dispatch());
  const pending = [await first.post(), await first.post(), await first.post()];
  queue.offline = true;
  await assert.rejects(first.cycle(), /offline/);
  const blocked = async (s: typeof first) => {
    await assert.rejects(s.dispatch(), { status: 503 });
    assert.equal(calls.length, 1);
    assert.deepEqual(await ledger(pending[0]!.id), []);
  };
  await blocked(first);
  queue.offline = false;
  const restarted = await start();
  await assert.rejects(restarted.cycle(), /review/);
  await blocked(restarted);
  await gate(app, 1, 0, false);
  queue.push(event(r, calls[0]!, "Delivery"));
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
  await gate(app, 2);
  await blocked(second);
  await second.cycle();
  review(dossier, approved.digest);
  const lost = structuredClone(dossier);
  Object.assign(lost.observed.identity, { VerifiedForSendingStatus: false });
  assert.throws(() => review(lost, approved.digest));
  // The independent controller revokes the platform lease. The checker has no database access.
  await gate(app, 2, 0, false);
  await second.cycle();
  await blocked(second);
  await assert.rejects(gate(app, 2));
  review(dossier, approved.digest);
  const recovered = await start(3);
  await gate(app, 3);
  await blocked(recovered);
  await recovered.cycle();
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
  assert.equal(calls.length, 1 + pending.length);
  for (const m of pending) {
    assert.equal((await recovered.state(m.id)).state, "delivered");
    assert.deepEqual(await ledger(m.id), [{ outcome: "debit" }]);
  }
  assert.equal(await recovered.dispatch(), false);
  t.diagnostic(
    `synthetic drain: ${pending.length} deliveries, ${elapsed.toFixed(0)} ms, limit ${app.capacity!.provider.second}/s, no pending messages`,
  );
});
