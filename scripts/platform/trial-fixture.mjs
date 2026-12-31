import { randomUUID } from "node:crypto";
import { fixture } from "./fixture.mjs";
import { fingerprint as h } from "../../dist/src/platform/plan.js";
import { leaseRoute } from "../../dist/src/messages/render.js";
import { inspect } from "./inventory.mjs";
import { tasks } from "./qualification.mjs";
export function demonstration() {
  const f = fixture(),
    b = fixture(),
    now = Date.now(),
    empty = f.genesis;
  const trust = {
    ...f.trust,
    pair: h("pair"),
    network: h("network"),
    controller: h("controller"),
    witnessPin: b.trust.owner,
    witnessKey: b.trust.key,
  };
  const release = {
    revision: "a".repeat(40),
    image: trust.root.image,
    installation: trust.release,
    plan: h(trust.root),
    pair: trust.pair,
    network: trust.network,
    controller: trust.controller,
    external: trust.witnessPin,
  };
  const acceptance = f.signed({
    type: "hc.platform.accept.1",
    environment: "production",
    operation: randomUUID(),
    issued: now - 2000,
    until: now + 600000,
    release: h(release),
    revision: release.revision,
    image: release.image,
    installation: trust.release,
    plan: release.plan,
    pair: trust.pair,
    network: trust.network,
    controller: trust.controller,
    observer: trust.witnessPin,
    inventory: h(empty.decision),
    conditions: {
      scopes: 0,
      management: "verified",
      handoff: "closed",
      observation: "target",
      soak: "cancelled",
      capacity: "unmeasured",
      recoveryObjectives: "unmeasured",
    },
    checks: Object.fromEntries(
      tasks.map((t) => [
        t,
        { record: h(t), at: now - 3000, validUntil: now + 700000 },
      ]),
    ),
  });
  const t = {
    operation: randomUUID(),
    platform: h(acceptance.decision),
    until: now + 180000,
  };
  const installed = f.signed({
    ...f.build(1, inspect(empty, trust)).decision,
    trial: t,
  });
  const state = inspect(installed, trust),
    app = state.decision.products[0].registry[0];
  const mail = {
    from: { address: app.messaging.senders[0].address },
    to: { address: "test@example.org" },
    subject: "Synthetic test",
    text: "Sample",
    html: "",
    purpose: "alert",
    tracking: "disabled",
    expiresAt: new Date(now + 300000).toISOString(),
    version2: { transport: "alerts", parts: "text", extraTo: [], files: [] },
  };
  const d = {
    type: "hc.trial.1",
    environment: "production",
    ...t,
    issued: now,
    inventory: state.digest,
    scope: state.entries[0].scope,
    epoch: 1,
    image: trust.root.image,
    route: leaseRoute(app),
    provider: "ses",
    readiness: h("preflight"),
    message: "msg_" + "a".repeat(24),
    envelope: h(mail),
    maximumMicros: 50,
    attempts: 1,
  };
  const headFor = (s) =>
    b.signed({
      type: "hc.head.1",
      release: trust.release,
      generation: s.decision.generation,
      digest: h(s.decision),
      observed: now,
    });
  const returned = f.build(0, state);
  return {
    trust,
    empty,
    installed,
    state,
    mail,
    release,
    acceptance,
    now,
    packet: f.signed(d),
    d,
    signed: f.signed,
    head: headFor(installed),
    headFor,
    returned,
    build: f.build,
  };
}
