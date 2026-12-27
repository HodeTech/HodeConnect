import assert from "node:assert/strict";
import { test } from "node:test";
import { responseFor, responseMap } from "./staff-wire.js";

const member = "664700d4-ef1a-411e-9883-dd98fbd01083";
const trial = {
  id: "sub_" + "a".repeat(24),
  recipients: [{ messageId: "msg_" + "b".repeat(24) }],
};

test("M4f-16 | every staff action selects a dedicated response, including shared acknowledgements", () => {
  assert.equal(
    new Set(Object.values(responseMap).map((x) => x.$ref)).size,
    Object.keys(responseMap).length,
  );
  for (const action of Object.keys(responseMap)) {
    const check = responseFor(action);
    assert.equal(check({}), false, action);
    assert.equal(
      check({ state: "applied", payload: "unrelated" }),
      false,
      action,
    );
  }
  for (const action of ["switch", "close", "extend"])
    assert.ok(responseFor(action)({ state: "applied" }));
  const approved = {
    state: "approved",
    id: member,
    revision: 1,
    role: "support",
    membership: 0,
    previous: null,
  };
  assert.ok(responseFor("request")(approved));
  assert.ok(!responseFor("requestRole")(approved));
  assert.ok(!responseFor("assign")(approved));
  assert.ok(!responseFor("approvals")({ items: [approved], more: false }));
});

test("M4f-16 | distinguish operation lookup, downstream replay and immediate results", () => {
  const check = responseFor("result");
  for (const state of ["applied", "pending", "denied"])
    assert.ok(check({ state, result: null }));
  assert.ok(check({ state: "applied", result: trial }));
  assert.ok(!check({ state: "pending", result: trial }));
  assert.ok(
    !check({ state: "applied", result: { ...trial, body: "unrelated" } }),
  );
  assert.ok(!check({ state: "applied", result: { ...trial, recipients: [] } }));
  assert.ok(responseFor("trialSend")(trial));
  assert.ok(!responseFor("trial")(trial));
  assert.ok(!responseFor("trialSend")({ revision: 1 }));
  const selection = {
    mode: "direct",
    senderProfile: "mail",
    policyRevision: 1,
  };
  assert.ok(
    responseFor("trial")({ valid: true, recipientCount: 1, selection }),
  );
  assert.ok(
    responseFor("trialSend")({
      ...trial,
      selection,
      acceptedAt: "2027-01-01T00:00:00Z",
      expiresAt: "2027-01-01T01:00:00Z",
      recipients: [
        {
          ...trial.recipients[0],
          role: "to",
          index: 0,
          state: "queued",
          revision: 1,
        },
      ],
    }),
  );
  for (const action of [
    "revoke",
    "pause",
    "certificate",
    "probe",
    "stop",
    "designWrite",
    "trialSend",
    "quota",
  ]) {
    assert.ok(responseFor(action)({ state: "pending" }));
  }
  assert.ok(!responseFor("controls")({ state: "pending" }));
  assert.ok(!responseFor("quota")({ revision: "2" }));
  assert.ok(responseFor("quota")({ revision: 2 }));
  const publish = {
    key: "notice",
    contractVersion: 1,
    contentVersion: 2,
    revision: 3,
    action: "publish",
  };
  assert.ok(responseFor("designWrite")(publish));
  assert.ok(!responseFor("designRead")(publish));
  const list = {
    scope: "example/test/service/development",
    templates: [],
    more: false,
  };
  assert.ok(responseFor("designRead")(list));
  assert.ok(!responseFor("designWrite")(list));
});

test("M4f-16 | historical bootstrap is the only event with a missing generation value", () => {
  const event = {
    seq: "1",
    at: "2026-12-01T10:00:00Z",
    actor: null,
    role: "sync",
    action: "bootstrap_admin",
    target: member,
    reason: "OPS-1",
    operation: member,
    outcome: "applied",
    prior: "0",
    revision: "1",
    details: { generation: null },
  };
  const check = responseFor("audit");
  assert.ok(check({ items: [event], more: false }));
  assert.ok(!check({ items: [{ ...event, action: "pause" }], more: false }));
  assert.ok(
    !check({
      items: [
        { ...event, details: { generation: member, payload: "unrelated" } },
      ],
      more: false,
    }),
  );
});
