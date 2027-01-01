import {
  accessWitness,
  credentialId,
  certificateId,
  policy as controlPolicy,
} from "./control.js";
import { createPublicKey, verify, X509Certificate } from "node:crypto";
import { canonicalize } from "json-canonicalize";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { fingerprint, fullScope } from "../platform/plan.js";
import { scope, type App, type Caller } from "./registry.js";
import { Problem } from "../messages/model.js";
import {
  flexible,
  proposal,
  matchesProvision,
  commercialProposal,
} from "./proposal.js";
import { commercial } from "./commercial.js";
import { eligible, evidence } from "./provider.js";
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const counter = z.int().positive().max(2147483647);
const policy = z.strictObject({
  scope: fullScope,
  registry: hash,
  epoch: counter,
  afterStop: z
    .string()
    .regex(/^[1-9]\d{0,17}$/)
    .optional(),
  issuer: hash,
  validUntil: z.iso.datetime(),
  mode: z.enum(["check", "active"]),
  revision: counter,
  proposal: hash,
  request: z
    .strictObject({ operation: z.uuid(), generation: z.uuid(), spec: proposal })
    .optional(),
  provider: evidence.optional(),
  clientCertificates: z
    .array(z.string().max(16384).base64())
    .min(1)
    .max(2)
    .optional(),
  trust: hash,
});
import { verifyPrivileges } from "./database.js";
const extra = z
  .array(z.strictObject({ credential: hash, certificate: hash }))
  .max(5)
  .optional();
const leaf = z.strictObject({
  policy: hash,
  generation: counter,
  notBefore: z.iso.datetime(),
  expires: z.iso.datetime(),
  certificate: hash,
  credential: hash,
  extra,
  previous: z
    .strictObject({
      certificate: hash,
      credential: hash,
      extra,
      until: z.iso.datetime(),
    })
    .optional(),
});
const record = z.strictObject({
  policy,
  approval: z.string(),
  leaf,
  signature: z.string(),
});
type Binding = z.infer<typeof record> & { digest: string; root: string };
const current = new WeakMap<App, Binding>();
export const specFor = (app: App) => binding(app)?.policy.request?.spec;
export const binding = (app: App) => current.get(app);
// Discovery remains available to check-mode clients, but it cannot serve
// as authorization for an outbound delivery. Called after bound() succeeds.
export function notificationApproval({ app, key }: Caller) {
  const grant = binding(app);
  const enabled = grant
    ? grant.policy.mode === "active"
    : app.environment === "development";
  return enabled ? (key.notifications ?? null) : null;
}
type ExtraSlots = z.infer<typeof extra>;
const pairPin = ({
  certificate,
  credential,
  extra,
}: {
  certificate: string;
  credential: string;
  extra?: ExtraSlots;
}) => fingerprint({ certificate, credential, extras: extra ?? [] });
function signed(pem: string, data: unknown, signature: string) {
  const key = createPublicKey(pem);
  if (
    key.asymmetricKeyType !== "ed25519" ||
    !verify(
      null,
      Buffer.from(canonicalize(data)),
      key,
      Buffer.from(signature, "base64url"),
    )
  )
    throw new Error("Invalid authority");
  return fingerprint(
    key.export({ type: "spki", format: "der" }).toString("base64"),
  );
}
function verifyRequest(
  app: App,
  p: Binding["policy"],
  now: number,
  end: number,
) {
  const request = p.request;
  if (
    !request &&
    (app.environment === "production" || p.mode === "active" || p.provider)
  )
    throw new Error("Missing application policy");
  if (request) {
    if (
      fingerprint({
        scope: p.scope,
        phase: "requested",
        revision: p.revision,
        ...request,
      }) !== p.proposal ||
      (app.route.type === "ses-production" &&
        request.spec.route !== app.route.type) ||
      (request.spec.provision &&
        !matchesProvision(app, request.spec.provision)) ||
      !commercialProposal(app, request.spec) ||
      (request.spec.apiVersion === 2 && !flexible(app)) ||
      (p.mode === "active" &&
        !eligible(app, request.spec, p.provider, now, end))
    )
      throw new Error("Unapproved application policy");
  }
}
function verifySlot(
  app: App,
  pair: { credential: string; certificate: string },
  request: Binding["policy"]["request"],
  until: number,
) {
  const key = app.credentials.find((k) => k.sha256 === pair.credential);
  if (
    key?.scopes.length !== 1 ||
    (request && key.apiVersion !== request.spec.apiVersion) ||
    (request && !request.spec.keys.includes(key.scopes[0]!)) ||
    Date.parse(key.expiresAt) < until
  )
    throw new Error("Invalid workload credential");
  // Keep the explicit production review as a ceiling until the next independent release.
  if (
    app.route.type !== "sink" &&
    pair.certificate !== app.workload &&
    pair.certificate !== app.nextWorkload
  )
    throw new Error("Review the provider workload");
  return key;
}
// Only public DER leaves are accepted. A past successful probe does not
// guarantee that the cancellation client can connect until the next renewal.
function verifyCommercialClients(b: z.infer<typeof record>) {
  const clients = new Set(
    [b.leaf, ...(b.leaf.extra ?? [])].map((p) => p.certificate),
  );
  for (const der of b.policy.clientCertificates ?? []) {
    const cert = new X509Certificate(Buffer.from(der, "base64"));
    const start = Date.parse(cert.validFrom),
      end = Date.parse(cert.validTo);
    if (
      cert.ca ||
      !cert.keyUsage?.includes("1.3.6.1.5.5.7.3.2") ||
      cert.raw.toString("base64") !== der ||
      !clients.delete(cert.fingerprint256.replaceAll(":", "").toLowerCase()) ||
      !(
        start <= Date.parse(b.leaf.notBefore) &&
        end >= Date.parse(b.leaf.expires) &&
        end - start <= 86400000
      )
    )
      throw new Error("Invalid commercial client certificate");
  }
  if (clients.size) throw new Error("Missing commercial client certificate");
}
function verifyGroup(
  app: App,
  group: Pick<Binding["leaf"], "credential" | "certificate" | "extra">,
  request: Binding["policy"]["request"],
  until: number,
  overlap: { credential: string; certificate: string }[],
) {
  const covered = new Set<string>();
  const seen = new Set<string>();
  let productSlots = 0,
    hasRelay = false,
    hasReader = false;
  for (const pair of [group, ...(group.extra ?? [])]) {
    if (
      overlap.some(
        (old) =>
          old.credential === pair.credential ||
          old.certificate === pair.certificate,
      )
    )
      throw new Error("Invalid overlap");
    if (seen.has(pair.credential)) throw new Error("Duplicate slot");
    seen.add(pair.credential);
    const key = verifySlot(app, pair, request, until);
    if (key.notifications) {
      hasRelay = true;
    } else {
      productSlots++;
      const right = key.scopes[0]!;
      if (right === "events.read") hasReader = true;
      covered.add(right);
    }
  }
  if (productSlots > 5) throw new Error("At most five product slots");
  if (hasRelay && !hasReader)
    throw new Error("Notification relay needs an independent product reader");
  return covered;
}
function verifySlots(
  app: App,
  l: Binding["leaf"],
  request: Binding["policy"]["request"],
  end: number,
) {
  const covered = new Set<string>();
  const retiring = l.previous ? [l.previous, ...(l.previous.extra ?? [])] : [];
  for (const group of [l, ...(l.previous ? [l.previous] : [])]) {
    const rights = verifyGroup(
      app,
      group,
      request,
      "until" in group ? Date.parse(group.until) : end,
      group === l ? retiring : [],
    );
    if (group === l) for (const right of rights) covered.add(right);
  }
  if (request?.spec.keys.some((right) => !covered.has(right)))
    throw new Error("Missing requested workload right");
}
export function verifyBinding(
  app: App,
  input: unknown,
  root: string,
  issuer: string,
  epoch: number,
  trust: string,
  {
    expectedRoot,
    now = Date.now(),
  }: { expectedRoot?: string | undefined; now?: number } = {},
): Binding {
  const r = record.parse(input);
  const p = r.policy,
    l = r.leaf;
  const owner = signed(root, p, r.approval),
    agent = signed(issuer, l, r.signature);
  const start = Date.parse(l.notBefore),
    end = Date.parse(l.expires);
  if (
    !app.workload ||
    (!app.enabled && app.route.type !== "ses-production") ||
    owner === agent ||
    ((app.environment === "production" || expectedRoot !== undefined) &&
      owner !== expectedRoot) ||
    p.issuer !== agent ||
    p.scope !== scope(app) ||
    p.registry !== fingerprint(app) ||
    p.epoch !== epoch ||
    p.trust !== trust ||
    l.policy !== fingerprint(p) ||
    start > now ||
    end <= now ||
    end > Date.parse(p.validUntil) ||
    end - start > 86400000
  )
    throw new Error("Binding mismatch");
  verifyRequest(app, p, now, end);
  verifySlots(app, l, p.request, end);
  if (commercial(app.route)) verifyCommercialClients(r);
  else if (p.clientCertificates)
    throw new Error("Unexpected client certificates");
  if (
    l.previous &&
    (commercial(app.route) ||
      (app.route.type === "ses-production" && p.mode === "active") ||
      l.generation === 1 ||
      Date.parse(l.previous.until) <= start ||
      Date.parse(l.previous.until) > Math.min(start + 900000, end))
  )
    throw new Error("Invalid overlap");
  return { ...r, root: owner, digest: fingerprint({ policy: p, leaf: l }) };
}
export function installBinding(
  app: App,
  ...args: Parameters<typeof verifyBinding> extends [App, ...infer R]
    ? R
    : never
) {
  const verified = verifyBinding(app, ...args);
  refreshers.delete(app);
  return commitBinding(app, verified);
}

function commitBinding(app: App, verified: Binding) {
  for (const extra of [verified.leaf.extra, verified.leaf.previous?.extra])
    if (extra) {
      extra.forEach(Object.freeze);
      Object.freeze(extra);
    }
  if (verified.leaf.previous) Object.freeze(verified.leaf.previous);
  Object.freeze(verified.leaf);
  function freeze(x: unknown) {
    if (x && typeof x === "object") {
      Object.values(x).forEach(freeze);
      Object.freeze(x);
    }
  }
  freeze(verified.policy);
  Object.freeze(verified);
  current.set(app, verified);
  return verified;
}
export function matchPeer(caller: Caller, peer: string, now: number) {
  const l = binding(caller.app)?.leaf;
  if (!l) return caller.app.workload === peer;
  const pair = (x: {
    certificate: string;
    credential: string;
    extra?: ExtraSlots;
  }) =>
    [x, ...(x.extra ?? [])].some(
      (p) => p.certificate === peer && p.credential === caller.key.sha256,
    );
  return (
    now >= Date.parse(l.notBefore) &&
    now < Date.parse(l.expires) &&
    (pair(l) ||
      !!(l.previous && now < Date.parse(l.previous.until) && pair(l.previous)))
  );
}
// Only the original, independently pinned runtime may follow consecutive
// provider renewals. A controller must still approve and publish each one.
type Head = {
  generation: number;
  digest: string;
  expires: Date;
  mode: string;
  observed: Date;
  recorded: Date;
  identities: unknown;
  pair: string;
  identity_context: string;
  after_stop: string;
  provider_observed: Date | null;
  continuity: string | null;
  epoch: number;
  revision: number;
  proposal: string;
  registry: string;
  authority: string;
};
const refreshers = new WeakMap<
  App,
  { witness: string; read: (now: number) => Binding }
>();
export function followRenewals(
  app: App,
  read: () => unknown,
  root: string,
  issuer: string,
) {
  const first = binding(app);
  if (app.route.type !== "ses-production" || first?.policy.mode !== "active")
    return;
  refreshers.set(app, {
    witness: hash.parse(process.env.HC_ACCESS_WITNESS),
    read: (now) =>
      verifyBinding(
        app,
        read(),
        root,
        issuer,
        first.policy.epoch,
        first.policy.trust,
        { expectedRoot: first.root, now },
      ),
  });
}
export const followsRenewals = (app: App) => refreshers.has(app);
export const expectedWitness = (app: App) =>
  refreshers.get(app)?.witness ?? process.env.HC_ACCESS_WITNESS;
export function continuity(b: Binding) {
  const {
    provider,
    validUntil: _until,
    clientCertificates,
    ...fixed
  } = b.policy;
  return fingerprint({
    // The signed policy retains its exact representation. Only comparisons
    // between renewals treat the verified public certificates as a set.
    fixed: clientCertificates
      ? {
          ...fixed,
          clientCertificates: [...clientCertificates].sort((a, b) => {
            if (a === b) return 0;
            return a < b ? -1 : 1;
          }),
        }
      : fixed,
    root: b.root,
    pair: pairPin(b.leaf),
    oneClick: provider?.oneClickVerified === true,
    ...(provider?.commercialApproved && {
      commercialApproved: true,
      oneClickDkim: provider.oneClickDkim,
      reputationIsolated: provider.reputationIsolated === true,
    }),
    noReply: provider?.noReplyApproved === true,
  });
}

async function renew(db: PoolClient, app: App, prior: Binding, row: Head) {
  const source = refreshers.get(app);
  if (
    !source ||
    row.generation !== prior.leaf.generation + 1 ||
    row.mode !== "active" ||
    +row.expires <= +row.observed
  )
    return;
  const next = source.read(+row.observed);
  if (
    !sameHead(row, next) ||
    next.digest !== row.digest ||
    next.leaf.generation !== row.generation ||
    Date.parse(next.leaf.expires) !== +row.expires ||
    Date.parse(next.leaf.notBefore) > +row.recorded ||
    +row.recorded >= Date.parse(prior.leaf.expires) ||
    !next.policy.provider ||
    !prior.policy.provider ||
    Date.parse(next.policy.provider.observed) <=
      Date.parse(prior.policy.provider.observed) ||
    continuity(next) !== continuity(prior)
  )
    throw new Error("Invalid provider renewal");
  const witness = await accessWitness(db, scope(app), undefined, {
    witness: source.witness,
    head: [prior.leaf.generation, prior.digest, prior.policy.afterStop ?? "0"],
    next: [row.generation, row.digest, next.policy.afterStop ?? "0"],
  });
  // Concurrent reads of the same published generation can finish out of order.
  if (binding(app) !== prior || refreshers.get(app) !== source) return;
  source.witness = witness;
  commitBinding(app, next);
}

function sameHead(row: Head, b: Binding) {
  return (
    row.pair === pairPin(b.leaf) &&
    row.identity_context === identityContext(b) &&
    row.after_stop === (b.policy.afterStop ?? "0") &&
    row.authority === b.leaf.policy &&
    row.epoch === b.policy.epoch &&
    row.revision === b.policy.revision &&
    row.proposal === b.policy.proposal &&
    row.registry === b.policy.registry &&
    fingerprint(row.identities) === fingerprint(identities(b.leaf)) &&
    (!b.policy.provider ||
      (row.continuity === continuity(b) &&
        row.provider_observed?.getTime() ===
          Date.parse(b.policy.provider.observed)))
  );
}
// The service scope lock is already held. The authoritative head never falls
// back to a previous generation when the newest record expires.
export async function bound(
  db: PoolClient,
  app: App,
  caller?: Caller,
  check = false,
) {
  const row = (
    await db.query<Head>(
      "select digest,mode,generation,expires,recorded,identities,pair,identity_context,after_stop,provider_observed,continuity,epoch,revision,proposal,registry,authority,clock_timestamp() observed from hm_binding where scope=$1 order by generation desc limit 1",
      [scope(app)],
    )
  ).rows[0];
  let state = binding(app);
  if (!row && !state) return;
  if (
    row &&
    state &&
    row.generation > state.leaf.generation &&
    followsRenewals(app)
  ) {
    try {
      await renew(db, app, state, row);
    } catch {
      throw new Problem(503, "unavailable", undefined, 1);
    }
    state = binding(app);
  }
  if (
    !state ||
    !row ||
    !sameHead(row, state) ||
    state.digest !== row.digest ||
    state.leaf.generation !== row.generation ||
    Date.parse(state.leaf.expires) !== +row.expires ||
    Date.parse(state.leaf.notBefore) > +row.observed ||
    +row.expires <= +row.observed ||
    state.policy.mode !== row.mode ||
    (!check && row.mode !== "active") ||
    (caller && (!caller.peer || !matchPeer(caller, caller.peer, +row.observed)))
  )
    throw new Problem(403, "forbidden");
}
async function verifyArchived(db: PoolClient, s: string, b: Binding) {
  const request = b.policy.request;
  if (request) {
    await db.query("select pg_advisory_xact_lock_shared(78001,1)");
    await db.query(
      "select set_config('hc.anchor',$1,true),pg_advisory_xact_lock(78002,hashtext($1))",
      [s],
    );
    if (
      !(
        await db.query(
          "select from staff.requested where scope=$1 and revision=$2 and generation=$3 and operation=$4 and digest=$5",
          [
            s,
            b.policy.revision,
            request.generation,
            request.operation,
            b.policy.proposal,
          ],
        )
      ).rowCount
    )
      throw new Error("Missing current archived request");
  }
}
function identityContext(b: Binding) {
  return fingerprint({
    registry: b.policy.registry,
    trust: b.policy.trust,
    issuer: b.policy.issuer,
    root: b.root,
  });
}

function identities(leaf: Binding["leaf"]) {
  return [leaf, ...(leaf.previous ? [leaf.previous] : [])].flatMap((group) =>
    [group, ...(group.extra ?? [])].map((pair) => ({
      key: credentialId(pair.credential),
      certificate: certificateId(pair.certificate),
      ...("until" in group ? { until: group.until } : {}),
    })),
  );
}
// A generation in check mode can carry a previous pair only for the
// limited transition. Never promote that pair or require a probe from it.
export async function requireActivation(db: PoolClient, b: Binding) {
  const ok = await db.query(
    `select 1 from hm_binding h where scope=$1 and generation=$2 and expires>clock_timestamp()
      and route='ses-production' and pair=$3 and epoch=$4 and proposal=$5 and identity_context=$6
      and jsonb_path_query_array(h.identities,'$[*] ? (!exists(@.until))')=$7::jsonb
      and ((mode='active' and provider_observed<$8 and continuity=$9) or (mode='check' and not exists(
        select from jsonb_array_elements($7::jsonb) i where not exists(
          select from hm_probe p where p.scope=h.scope and p.generation=h.generation
          and p.credential=i->>'key' and p.certificate=i->>'certificate'
          and p.completed between clock_timestamp()-interval '10 minutes' and clock_timestamp()))))`,
    [
      b.policy.scope,
      b.leaf.generation - 1,
      pairPin(b.leaf),
      b.policy.epoch,
      b.policy.proposal,
      identityContext(b),
      JSON.stringify(identities(b.leaf)),
      b.policy.provider?.observed,
      continuity(b),
    ],
  );
  if (!ok.rowCount) throw new Error("Fresh per-identity checks required");
}
function verifyOverlap(b: Binding, old: (Head & { pair: string }) | undefined) {
  const previous = b.leaf.previous;
  if (
    previous &&
    (!old ||
      old.pair !== pairPin(previous) ||
      old.authority !== b.leaf.policy ||
      old.epoch !== b.policy.epoch ||
      old.mode !== b.policy.mode ||
      Date.parse(previous.until) > +old.expires ||
      +old.observed >= Date.parse(previous.until))
  )
    throw new Error("Unapproved overlap");
}
async function requireMaintenance(
  db: PoolClient,
  app: App,
  s: string,
  b: Binding,
  old?: Head,
) {
  // Replacing a commercial identity or returning from expired access
  // goes through check mode. Keep the queue paused through reactivation
  // until an operator explicitly resumes after reconciliation.
  if (
    commercial(app.route) &&
    old &&
    (b.policy.mode === "check" ||
      (old.mode === "check" && old.generation > 1)) &&
    !(await controlPolicy(db, s)).paused
  )
    throw new Error("Pause commercial delivery before requalification");
}
async function verifyPublication(
  db: PoolClient,
  s: string,
  b: Binding,
  old?: Head,
) {
  if (
    b.policy.provider &&
    !(
      await db.query(
        "select from (select clock_timestamp() t) q where t >= $1::timestamptz",
        [b.policy.provider.observed],
      )
    ).rowCount
  )
    throw new Error("Future observation");
  if (
    old?.digest === b.digest &&
    (
      await db.query(
        `select from hm_binding b where b.scope=$1 and b.digest=$2 and exists(
       select from hm_control c where c.scope=b.scope and ((c.action='stop' and c.revision>b.after_stop)
       or exists(select from jsonb_array_elements(b.identities) i where c.credential_id in (i->>'key',i->>'certificate'))))`,
        [s, b.digest],
      )
    ).rowCount
  )
    throw new Error("Stopped identity");
}
// Activation may cross the previous grant's deadline. Compare the primary's
// actual publication time against both ends of the handoff.
function verifyPublicationWindow(
  b: Binding,
  old: Head | undefined,
  recorded: Date | undefined,
) {
  if (
    !recorded ||
    !old ||
    +recorded >= +old.expires ||
    +recorded < Date.parse(b.leaf.notBefore)
  )
    throw new Error("No active publication window");
}
export async function publishBinding(pool: Pool, app: App) {
  const b = binding(app);
  if (!b) throw new Error("Missing binding");
  const db = await pool.connect();
  try {
    await db.query("begin;set local lock_timeout='3s'");
    const s = scope(app);
    const request = b.policy.request;
    await verifyArchived(db, s, b);
    await db.query(
      "select set_config('hodeconnect.scope',$1,true),pg_advisory_xact_lock(hashtextextended($1,0))",
      [s],
    );
    if (!(await verifyPrivileges(db, "platform")))
      throw new Error("Unverified publisher");
    if (app.environment === "production")
      await accessWitness(db, s, process.env.HC_ACCESS_WITNESS ?? "");
    const old = (
      await db.query(
        "select digest,generation,pair,authority,epoch,mode,expires,clock_timestamp() observed from hm_binding where scope=$1 order by generation desc limit 1",
        [s],
      )
    ).rows[0];
    await verifyPublication(db, s, b, old);
    if (old?.digest !== b.digest) {
      await requireMaintenance(db, app, s, b, old);
      const activating =
        app.route.type === "ses-production" && b.policy.mode === "active";
      if (activating) await requireActivation(db, b);
      // An overlap can carry only the last live identity forward, and never
      // extend its approved lifetime or promote a check-only identity.
      verifyOverlap(b, old);
      const published = await db.query<{ recorded: Date }>(
        "insert into hm_binding(scope,generation,digest,pair,epoch,revision,proposal,expires,mode,authority,monthly,route,identities,identity_context,after_stop,registry,flexible,provider_observed,continuity) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) returning recorded",
        [
          s,
          b.leaf.generation,
          b.digest,
          pairPin(b.leaf),
          b.policy.epoch,
          b.policy.revision,
          b.policy.proposal,
          b.leaf.expires,
          b.policy.mode,
          b.leaf.policy,
          request?.spec.monthlyMicros,
          request?.spec.route ?? app.route.type,
          JSON.stringify(identities(b.leaf)),
          identityContext(b),
          b.policy.afterStop ?? "0",
          b.policy.registry,
          request?.spec.apiVersion === 2,
          b.policy.provider?.observed,
          b.policy.provider ? continuity(b) : null,
        ],
      );
      if (activating)
        verifyPublicationWindow(b, old, published.rows[0]?.recorded);
    } else if (+old.observed >= +old.expires)
      throw new Error("Expired binding");
    await db.query("commit");
  } catch (e) {
    await db.query("rollback").catch(() => {});
    throw e;
  } finally {
    db.release();
  }
}
