import { randomUUID } from "node:crypto";
import { fixture } from "./fixture.mjs";
import { fingerprint as h } from "../../dist/src/platform/plan.js";
import { leaseRoute } from "../../dist/src/messages/render.js";
import { iso } from "../../dist/src/messages/model.js";
import { inspect } from "./inventory.mjs";
import { tasks } from "./qualification.mjs";
export function demonstration() {
  const f = fixture(),
    b = fixture(),
    now = Date.now(),
    empty = f.signed({
      ...f.genesis.decision,
      issued: now - 1800000,
      until: now - 1000,
    });
  const trust = {
    ...f.trust,
    genesis: h(empty.decision),
    pair: h("pair"),
    network: h("network"),
    controller: h("controller"),
    witnessPin: b.trust.owner,
    witnessKey: b.trust.key,
    vpn: h("vpn"),
  };
  const release = {
    type: "hc.platform.release.1",
    environment: "production",
    issued: now - 1799000,
    until: now - 1000,
    operation: randomUUID(),
    sequence: 1,
    kind: "forward",
    previous: null,
    previousInventory: null,
    inventory: trust.genesis,
    artifact: h("artifact"),
    archive: h("archive"),
    panel: h("panel"),
    contracts: h("contracts"),
    sql: h("sql"),
    backup: h("backup"),
    vpn: trust.vpn,
    pullRequest: 1,
    run: 2,
    verification: 3,
    attempt: 1,
    allow: "management-only",
    revision: "a".repeat(40),
    image: trust.root.image,
    installation: trust.release,
    plan: h(trust.root),
    pair: trust.pair,
    network: trust.network,
    controller: trust.controller,
    external: trust.witnessPin,
  };
  const evidence = (subject, task, at) =>
    b.signed({
      type: "hc.evidence.1",
      environment: "production",
      subject,
      task,
      at,
      validUntil: now + 700000,
      passed: true,
      record: h(task),
    });
  const records = Object.fromEntries(
    tasks.map((t) => [
      "evidence/" + t + ".json",
      evidence(h(release), t, now - 3000),
    ]),
  );
  records["release.json"] = f.signed(release);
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
        {
          record: h(records["evidence/" + t + ".json"].decision),
          at: now - 3000,
          validUntil: now + 700000,
        },
      ]),
    ),
  });
  const t = {
    operation: randomUUID(),
    platform: h(acceptance.decision),
    until: now + 180000,
  };
  const installation = f.build(1, inspect(empty, trust)).decision;
  const [product] = installation.products;
  product.registry[0].credentials[0].expiresAt = iso(t.until);
  product.plan.registry = h(product.registry);
  installation.assignments[0].identity.plan = h(product.plan);
  const installed = f.signed({
    ...installation,
    trial: t,
  });
  const state = inspect(installed, trust),
    app = state.decision.products[0].registry[0];
  const mail = {
    from: { address: app.messaging.senders[0].address },
    to: { address: "test@" + randomUUID() + ".org" },
    subject: "Synthetic test",
    text: "Sample",
    html: "",
    purpose: "alert",
    tracking: "disabled",
    expiresAt: iso(now + 300000),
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
    maximumMicros: 102,
    attempts: 1,
  };
  const headFor = (s, observed = now) =>
    b.signed({
      type: "hc.head.1",
      release: trust.release,
      generation: s.decision.generation,
      digest: h(s.decision),
      observed,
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
    admissionHead: headFor(installed, now - 200),
    evidence,
    records,
    headFor,
    returned,
    build: f.build,
  };
}
