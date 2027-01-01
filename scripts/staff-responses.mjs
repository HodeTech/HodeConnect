// Wire shapes after JSON serialization. PostgreSQL bigint values stay strings.
// Several actions deliberately return the same shape. The initiating command,
// rather than a discriminator added to the response, selects the right schema.
import { statusResponse } from "../dist/src/platform/status.js";
import assert from "node:assert/strict";
import { z } from "zod";
import { fullScope, staffRole } from "../dist/src/platform/plan.js";
import { settings, slug } from "../dist/src/messaging/settings.js";
import { rule } from "../dist/src/messaging/quota.js";
import { providerReport } from "../dist/src/staff/providers.js";
import { comparison, routeChange } from "../dist/src/staff/routes.js";
import { period } from "../dist/src/staff/usage.js";
import { proposal } from "../dist/src/access/proposal.js";
import { capacitySchema } from "../dist/src/access/capacity.js";

function shape(schema) {
  const { $schema, ...wire } = z.toJSONSchema(schema);
  return wire;
}
const ref = (name) => ({ $ref: "#/components/schemas/" + name });
const object = (required, optional = {}) => ({
  type: "object",
  additionalProperties: false,
  required: Object.keys(required),
  properties: { ...required, ...optional },
});
const array = (items, maxItems) => ({
  type: "array",
  items,
  ...(maxItems && { maxItems }),
});
const either = (...anyOf) => ({ anyOf });
const nil = { type: "null" };
const maybe = (schema) => either(schema, nil);
const one = (...values) => ({ enum: values });
const str = { type: "string" },
  bool = { type: "boolean" },
  num = { type: "number" };
const int = { type: "integer" },
  count = { ...int, minimum: 0 },
  revision = { ...int, minimum: 1 };
const decimal = { type: "string", pattern: "^[0-9]+$" };
const time = { type: "string", format: "date-time" },
  dateOrNull = maybe(time);
const uuid = { type: "string", format: "uuid" },
  digest = { type: "string", pattern: "^[a-f0-9]{64}$" };
const scope = shape(fullScope),
  role = shape(staffRole);
const page = (items) => object({ items: array(items, 50), more: bool });
const counts = (fields) =>
  Object.fromEntries(fields.split(" ").map((k) => [k, count]));

const grant = { scope, role, revision, until_at: dateOrNull };
const invite = { id: uuid, role, revision, expires: time };
const profile = object(
  {
    id: uuid,
    person: uuid,
    label: str,
    role: maybe(role),
    scope: maybe(scope),
    revision: maybe(revision),
    until_at: dateOrNull,
    authenticated: time,
    ends: time,
    fresh: bool,
    expires: time,
    readonly: bool,
    testing: bool,
    designs: bool,
    editing: bool,
    editorAvailable: bool,
    freshUntil: time,
    messaging: bool,
    csrf: digest,
    offers: array(object({ ...invite, scope, until_at: dateOrNull })),
    roleRequest: maybe(object({ ...invite, reason: str })),
    sessions: array(
      object({ id: uuid, scope: maybe(scope), touched: time, ends: time }),
    ),
    grants: array(object(grant)),
  },
  {
    destinations: array(object({ scope, domain: str })),
    management: { const: true },
    commercial: { const: true },
    organization: str,
    project: str,
    app: str,
    environment: one("development", "staging", "production"),
    provider: str,
    limitPerMinute: count,
    recipientLimitPerHour: count,
    traceSenders: array(str),
    providerManagement: bool,
    recipientSearch: bool,
    senders: array(str),
  },
);
const members = page(
  object({
    id: uuid,
    label: str,
    role: maybe(role),
    until_at: dateOrNull,
    revision: count,
    last_admin: bool,
    status: one("active", "suspended", "removed", "available", "expired"),
    invitation: maybe(uuid),
    expires: dateOrNull,
    ticket: maybe(str),
    personal: maybe(bool),
    proposed: maybe(role),
    proposed_until: dateOrNull,
    pending: maybe(one("requested", "approved")),
    version: maybe(revision),
  }),
);
const approvals = page(
  object({
    ...invite,
    label: str,
    target: uuid,
    requester: uuid,
    author: str,
    prior: maybe(role),
    reason: str,
    until_at: dateOrNull,
  }),
);
const query = shape(period);
const audit = page({
  ...object({
    seq: decimal,
    at: time,
    actor: maybe(uuid),
    role: str,
    action: str,
    target: str,
    reason: str,
    operation: uuid,
    outcome: str,
    prior: maybe(decimal),
    revision: maybe(decimal),
    details: object(
      { generation: maybe(uuid) },
      {
        ...query.properties,
        action: str,
        until: dateOrNull,
        member: uuid,
        id: uuid,
        role,
        previous: maybe(role),
        membership: maybe(count),
        profile: shape(slug),
        target: shape(routeChange.shape.target),
        state: str,
        revision: count,
        phase: str,
        digest,
        base: maybe(str),
        version: maybe(revision),
        contentVersion: maybe(revision),
        sender: bool,
        recipient: bool,
        days: one(1, 7, 30),
        rows: count,
        asOf: time,
        partial: bool,
      },
    ),
  }),
  // Early installations recorded bootstrap before install was populated.
  if: { properties: { action: one("bootstrap_admin", "bootstrap_approver") } },
  else: { properties: { details: { properties: { generation: uuid } } } },
});

const applied = object({ state: { const: "applied" } });
const replay = object({ state: one("pending", "denied", "applied") });
const membership = (state, extra = {}) =>
  object({ state: { const: state }, revision, ...extra });
const member = { member: uuid };
const decision = { ...member, role };
const invitation = (state) =>
  membership(state, {
    id: uuid,
    previous: maybe(role),
    role,
    membership: count,
  });
const directory = {
  switch: applied,
  close: applied,
  extend: applied,
  request: invitation("approved"),
  requestRole: invitation("requested"),
  assign: membership("active", { ...decision, previous: maybe(role) }),
  accept: membership("active", decision),
  decline: membership("denied", member),
  withdraw: membership("cancelled", member),
  cancel: membership("cancelled", member),
  decide: object({
    state: one("active", "approved", "denied"),
    revision,
    ...decision,
  }),
  suspend: membership("suspended"),
  remove: membership("removed"),
};

const phase = one("draft", "closed", "requested");
const applicationSave = object({ phase, revision, digest });
const limits = object({ second: count, day: count, monthlyMicros: count });
const inventory = object(
  {
    grants: array(
      object({
        id: str,
        key: str,
        sender: str,
        brand: str,
        locale: str,
        version: revision,
        example: str,
        parameters: array(str),
        copies: bool,
      }),
    ),
    keys: array(str),
    reply: maybe({ const: "support" }),
    routes: array(str),
    senders: array(
      object({ profile: str, domain: str }, { addresses: array(str) }),
    ),
    concurrent: count,
    limits,
    tariff: maybe(shape(capacitySchema.shape.tariff)),
  },
  {
    recipientHour: count,
    allocation: maybe(limits),
    apiVersion: { const: 2 },
    messaging: shape(settings),
  },
);
const preview = object({
  until: num,
  observed: time,
  remaining: num,
  second: num,
  ceiling: object({ day: num, second: num }),
  fresh: bool,
  rows: array(
    object(
      {
        domain: str,
        errors: array(str),
        records: array(
          object({
            name: str,
            type: one("CNAME", "MX", "TXT"),
            expected: str,
            observed: array(str, 3),
          }),
        ),
      },
      { ttl: num },
    ),
  ),
});
const stored = { spec: ref("StoredProposal"), digest };
const applicationStatus = object(
  {
    scope,
    create: bool,
    drafts: count,
    preview: maybe(preview),
    inventory: ref("Inventory"),
    items: array(
      object({
        scope,
        phase: one(...phase.enum, "stale"),
        saved_phase: phase,
        revision,
        updated: time,
        ...stored,
      }),
      20,
    ),
    more: bool,
  },
  {
    endpoint: str,
    effective: object(stored),
    generation: revision,
    controlRevision: decimal,
  },
);

const identity = { key: digest, certificate: digest };
const release = {
  generation: revision,
  revision,
  route: str,
  recorded: time,
  mode: one("check", "active"),
};
const controls = object(
  {
    revision: decimal,
    enabled: bool,
    paused: bool,
    stopped: bool,
    peers: array(
      object(
        {
          key: either(digest, { const: "" }),
          certificate: digest,
          certificateRevoked: bool,
          revoked: bool,
          validity: maybe(
            object({ issued: time, renewAt: time, expires: time }),
          ),
        },
        { until: time },
      ),
    ),
    checks: array(
      object({
        id: uuid,
        issued: time,
        completed: dateOrNull,
        generation: revision,
        credential: digest,
        certificate: digest,
        deadline: time,
      }),
      10,
    ),
    releases: array(object(release), 10),
    recent: array(
      object({
        ticket: str,
        action: str,
        revision: decimal,
        recorded: time,
        credential_id: maybe(digest),
      }),
      10,
    ),
    keys: array(
      object(
        { id: digest, expiresAt: time, scopes: array(str), revoked: bool },
        {
          profiles: array(str),
          apiVersion: { const: 2 },
          batch: {
            const: true,
            description:
              "Writer configured for independent submissions. Check active access through extensions.",
          },
          notificationRelay: {
            const: true,
            description:
              "Dedicated notification worker. Excluded from product activity.",
          },
        },
      ),
    ),
  },
  {
    head: object({
      ...release,
      epoch: revision,
      identity_context: str,
      pair: digest,
      after_stop: decimal,
      digest,
      expires: time,
      proposal: digest,
      identities: array(object(identity, { until: time })),
      unexpired: bool,
      requested: bool,
      matches: bool,
    }),
  },
);

const range = { start: time, end: time, asOf: time };
const cost = { currency: str, debit: decimal, held: decimal, attempts: count };
const percentiles = maybe({ ...array(num, 3), minItems: 3 });
const operations = object({
  ...range,
  costs: array(object(cost)),
  simulator: bool,
  summary: object({
    ...counts(
      "admitted accepted delivered complaints bounces soft_bounces suppressed incomplete disputed missing_ack submitted unknown missing_ready delayed expired failed cancelled pending",
    ),
    oldest: maybe(num),
    queue: percentiles,
    handoff: percentiles,
  }),
  rate: maybe(num),
  complaintRate: maybe(num),
  bounceRate: maybe(num),
  feed: one("synthetic", "missing", "stale", "current"),
  arrivals: array(
    object({
      day: { type: "string", format: "date" },
      kind: str,
      count,
      first_event: dateOrNull,
      last_receipt: time,
    }),
  ),
  ages: array(object({ profile: str, state: str, count, seconds: int })),
});
const finance = object({
  ...range,
  invoiceError: bool,
  costs: array(
    object({
      ...cost,
      invoiced: maybe(count),
      adjustment: maybe(int),
      revision: maybe(revision),
      difference: maybe({ type: "string", pattern: "^-?[0-9]+$" }),
    }),
  ),
});
const find = object({
  message: object({
    id: ref("MessageId"),
    state: str,
    profile: str,
    revision,
    admitted: time,
    changed: time,
    due: time,
    deadline: time,
  }),
  timeline: array(
    object({ kind: str, occurred_at: dateOrNull, received_at: dateOrNull }),
    50,
  ),
  truncated: bool,
});

const counter = shape(
  rule.extend({
    used: z.string().regex(/^\d+$/),
    active: z.boolean(),
    reached: z.boolean(),
    incomplete: z.literal(true).optional(),
  }),
);
const simulate = object({
  scope,
  revision: count,
  rules: array(ref("Counter"), 32),
});
const measures = {
  ...counts(
    "intents admitted sent delivered bounced complained suppressed uncertain pending failed stopped attempts",
  ),
  undated: bool,
};
const money = { debit: decimal, held: decimal };
const dimensions = Object.fromEntries(
  "mode family contract content sender locale notification variant"
    .split(" ")
    .map((k) => [k, maybe(str)]),
);
const row = (level, extra) => ({
  ...object({ level: { const: level }, ...measures, ...extra }, money),
  dependentRequired: { debit: ["held"], held: ["debit"] },
});
const health = object({
  ...counts(
    "pending scheduled uncertain cancelling admitted failed sent delivered bounced complained",
  ),
  api: dateOrNull,
  feed: dateOrNull,
  oldest: dateOrNull,
  last_sent: dateOrNull,
  dispatch_seconds: maybe(num),
  delivery_seconds: maybe(num),
});
const usage = {
  ...query,
  required: [
    ...query.required,
    "scope",
    "asOf",
    "earliest",
    "total",
    "series",
    "items",
    "partial",
    "revision",
    "history",
    "rules",
  ],
  properties: {
    ...query.properties,
    scope,
    asOf: time,
    earliest: time,
    partial: bool,
    revision: count,
    total: ref("UsageTotal"),
    series: array(ref("UsageBucket")),
    items: array(ref("UsageItem"), 2500),
    comparison: array(
      object({ scope, asOf: time, partial: bool, total: row(3, {}) }),
    ),
    history: array(
      object({
        revision,
        actor: str,
        recorded: time,
        rules: array(ref("Rule"), 32),
      }),
      10,
    ),
    rules: array(ref("Counter"), 32),
    health,
  },
};

const receipt = object({
  id: { type: "string", pattern: "^sub_[a-zA-Z0-9_-]{24}$" },
  recipients: {
    ...array(object({ messageId: ref("MessageId") })),
    minItems: 1,
  },
});
const actions = {
  ...directory,
  applicationSave,
  profile,
  members,
  approvals,
  audit,
  applicationStatus,
  controls,
  report: either(ref("OperationsReport"), ref("FinanceReport")),
  overview: object(
    {
      start: time,
      end: time,
      apps: array(
        either(
          object({ scope, status: one("management", "unavailable") }),
          object({
            scope,
            synthetic: bool,
            restriction: one("none", "disabled", "paused", "stopped"),
            profiles: count,
            lastApi: dateOrNull,
            lastFeed: dateOrNull,
            daily: array(
              object({
                day: { type: "string", format: "date" },
                synthetic: bool,
                total: count,
                delivered: count,
                pending: count,
                attention: count,
              }),
              60,
            ),
          }),
        ),
      ),
    },
    { platform: shape(statusResponse) },
  ),
  trace: object({
    items: array(
      object({
        id: ref("MessageId"),
        state: str,
        profile: str,
        admitted: time,
      }),
      50,
    ),
    more: bool,
  }),
  find,
  usage,
  simulate,
  providers: shape(providerReport),
  providerSave: either(ref("Revision"), ref("Replay")),
  providerCheck: ref("Validation"),
  providerTest: either(ref("Receipt"), ref("TrialReceipt"), ref("Replay")),
  routeCheck: shape(comparison),
  routeChange: either(ref("Revision"), ref("Replay")),
  trial: ref("Validation"),
  designRead: ref("DesignView"),
  trialSend: either(ref("Receipt"), ref("TrialReceipt"), ref("Replay")),
  designWrite: either(ref("DesignChange"), ref("Revision"), ref("Replay")),
  quota: either(ref("Revision"), ref("Replay")),
  ...Object.fromEntries(
    ["pause", "stop", "revoke", "certificate", "probe"].map((name) => [
      name,
      either(ref("ControlsResponse"), ref("Replay")),
    ]),
  ),
};

const responseName = (action) =>
  action[0].toUpperCase() + action.slice(1) + "Response";
const result = either(
  object({ state: one("pending", "denied"), result: nil }),
  object({
    state: { const: "applied" },
    result: either(
      nil,
      ref("Revision"),
      ref("TrialReceipt"),
      ...[...Object.keys(directory), "applicationSave"].map((name) =>
        ref(responseName(name)),
      ),
    ),
  }),
);

export function staffResponses(product, request) {
  const { Submission, Design, Selection, Receipt, MessageId, TemplateResult } =
    product.components.schemas;
  const read = TemplateResult.oneOf.filter(
    (item) => !item.required.includes("action"),
  );
  const change = TemplateResult.oneOf.filter((item) =>
    item.required.includes("action"),
  );
  assert.equal(change.length, 1);
  assert.equal(read.length, 4);
  const schemas = {
    Submission,
    Design,
    Selection,
    Receipt,
    MessageId,
    DesignView: { oneOf: read },
    DesignChange: change[0],
    Validation:
      product.paths["/v2/messages/validate"].post.responses[200].content[
        "application/json"
      ].schema,
    StoredProposal: shape(proposal),
    Inventory: {
      ...inventory,
      properties: {
        ...inventory.properties,
        oneClickOrigins:
          product.paths["/v2/capabilities"].get.responses[200].content[
            "application/json"
          ].schema.properties.oneClickOrigins,
      },
    },
    OperationsReport: operations,
    FinanceReport: finance,
    Rule: shape(rule),
    Counter: counter,
    UsageTotal: row(3, { ...dimensions, bucket: nil }),
    UsageBucket: row(2, { ...dimensions, bucket: time }),
    UsageItem: row(1, { ...dimensions, bucket: nil }),
    Revision: object({ revision }),
    Replay: replay,
    TrialReceipt: receipt,
  };
  const byAction = {};
  for (const [name, response] of Object.entries({ ...actions, result })) {
    schemas[responseName(name)] = response;
    byAction[name] = ref(responseName(name));
  }
  const declared = request.properties.command.anyOf.flatMap((group) =>
    group.oneOf.flatMap(
      ({ properties: { action } }) => action.enum ?? [action.const],
    ),
  );
  assert.deepEqual(new Set(Object.keys(byAction)), new Set(declared));
  // e.g. close, switch and extend all acknowledge with {state:"applied"}.
  return { schemas, byAction, success: either(...Object.values(byAction)) };
}
