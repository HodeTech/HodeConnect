import { fingerprint } from "../platform/plan.js";
import { v1Namespace } from "../shared/protocol.js";
import type { Pool, PoolClient } from "pg";
import { verifyPrivileges } from "./database.js";
import { z } from "zod";
import { digest, scope, type App } from "./registry.js";

// A public identifier derived from the verifier. Never emit either token or verifier.
export const credentialId = (verifier: string) =>
  digest(v1Namespace + ":credential:v1:" + verifier);
export const certificateId = (peer: string) =>
  digest(v1Namespace + ":certificate:v1:" + peer);
export const stoppedSql = `exists(select from public.hm_control c where c.scope=$1 and c.action='stop'
 and c.revision>coalesce((select after_stop from public.hm_binding where scope=$1 order by generation desc limit 1),0))`;
export async function policy(
  db: PoolClient,
  s: string,
  id?: string,
  certificate?: string,
) {
  const result = await db.query<{
    stopped: boolean;
    paused: boolean;
    revoked: boolean;
    revision: string;
  }>(
    `select ${stoppedSql} stopped, coalesce((select action='pause' from public.hm_control
    where scope=$1 and action in ('pause','resume') order by revision desc limit 1),false) as paused,
    exists(select 1 from public.hm_control where scope=$1 and credential_id in ($2,$3)) as revoked,
    coalesce((select max(revision) from public.hm_control where scope=$1),0)::text as revision`,
    [s, id, certificate],
  );
  const p = result.rows[0]!;
  return { ...p, paused: p.stopped || p.paused };
}

type Head = [number, string, string];
async function accessState(db: PoolClient, s: string) {
  const {
    rows: [state],
  } = await db.query<{
    head: Head | null;
    revision: string | null;
    stopped: string | null;
  }>(
    `select
    (select jsonb_build_array(generation,digest,after_stop::text) from hm_binding where scope=$1 order by generation desc limit 1) as head,
    max(revision)::text as revision, max(revision) filter(where action='stop')::text as stopped
    from hm_control where scope=$1`,
    [s],
  );
  if (!state) throw new Error("Access state unavailable");
  return state;
}

// Only complete a prior attempt across one pause or revocation. The worker
// may record the provider result or return an unsent reservation. It must
// never adopt the changed controls or start another handoff here.
export async function canFinishAttempt(
  db: PoolClient,
  s: string,
  expected: string,
) {
  const state = await accessState(db, s);
  const { rows } = await db.query<{ revision: string; action: string }>(
    "select revision::text,action from hm_control where scope=$1 order by hm_control.revision desc limit 2",
    [s],
  );
  if (!rows[0] || !["pause", "revoke"].includes(rows[0].action)) return false;
  return (
    fingerprint({ scope: s, ...state, revision: rows[1]?.revision ?? null }) ===
    expected
  );
}

// A missing file may be retried only on the immediate successor with no
// changes to the controls pinned by the independent witness.
export async function renewalPossible(
  db: PoolClient,
  s: string,
  prior: Head,
  witness: string,
) {
  const state = await accessState(db, s);
  return (
    state.head?.[0] === prior[0] + 1 &&
    state.head[2] === prior[2] &&
    fingerprint({ scope: s, ...state, head: prior }) === witness
  );
}

// Compare with the independently retained decision under the same scope lock.
export async function accessWitness(
  db: PoolClient,
  s: string,
  expected?: string,
  advance?: {
    witness: string;
    head: Head;
    next: Head;
  },
) {
  const state = await accessState(db, s);
  // Reconstruct the prior witness with the independently pinned prior head.
  // Never absorb a concurrent pause, stop, revocation or restore as a renewal.
  if (
    advance &&
    (fingerprint({ scope: s, ...state, head: advance.head }) !==
      advance.witness ||
      fingerprint(state.head) !== fingerprint(advance.next))
  )
    throw new Error("Access controls changed");
  const witness = fingerprint({ scope: s, ...state });
  if (expected !== undefined && witness !== expected)
    throw new Error("Access witness mismatch");
  return witness;
}
const revision = z.string().regex(/^(0|[1-9]\d{0,17})$/);
const ticket = z.string().regex(/^[A-Z][A-Z\d]{1,11}-[1-9]\d{0,11}$/);
const command = z.union([
  z.tuple([z.literal("status"), z.string()]),
  z.tuple([z.enum(["pause", "resume", "stop"]), z.string(), revision, ticket]),
  z.tuple([
    z.enum(["revoke", "certificate", "probe"]),
    z.string(),
    revision,
    ticket,
    z.string().regex(/^[a-f0-9]{64}$/),
  ]),
]);

export class ControlConflict extends Error {}
export async function control(pool: Pool, apps: App[], args: string[]) {
  const [action, s, expected, issue, id] = command.parse(args);
  const match = apps.find((a) => scope(a) === s);
  if (!match) throw new Error("Unknown scope");
  const app = match;
  const keys = app.credentials.map((c) => ({
    id: credentialId(c.sha256),
    expiresAt: c.expiresAt,
    scopes: c.scopes,
    ...(c.batch && { batch: true as const }),
    ...(c.notifications && { notificationRelay: true as const }),
    ...(c.profiles && { profiles: c.profiles }),
    ...(c.apiVersion ? { apiVersion: c.apiVersion } : {}),
  }));

  const db = await pool.connect();
  let discard = false;
  try {
    await db.query("begin isolation level read committed");
    await db.query("set local lock_timeout='3s'");
    await db.query(
      `select set_config('hodeconnect.scope',$1,true),pg_advisory_xact_lock${action === "status" ? "_shared" : ""}(hashtextextended($1,0))`,
      [s],
    );
    if (
      !(await verifyPrivileges(db, "operator")) ||
      !(await db.query("select 1 from public.hm_stream where scope=$1", [s]))
        .rowCount
    )
      throw new Error("Scope or role unavailable");
    type Identity = { key: string; certificate: string; until?: string };
    const head = (
      await db.query<{
        epoch: number;
        identity_context: string;
        pair: string;
        after_stop: string;
        digest: string;
        generation: number;
        revision: number;
        route: string;
        requested: boolean;
        matches: boolean;
        mode: string;
        expires: Date;
        unexpired: boolean;
        recorded: Date;
        proposal: string;
        identities: Identity[];
      }>(
        "select epoch,identity_context,pair,after_stop,digest,generation,revision,route,mode,expires,expires>clock_timestamp() as unexpired,recorded,proposal,identities,(monthly is not null or flexible) as requested,registry=$2 as matches from hm_binding where scope=$1 order by generation desc limit 1",
        [s, fingerprint(app)],
      )
    ).rows[0];
    const peers =
      head?.identities ??
      (app.workload
        ? [{ key: "", certificate: certificateId(app.workload) }]
        : []);
    const certificates = [app.workload, app.nextWorkload].flatMap((cert) =>
      cert ? [certificateId(cert)] : [],
    );
    if (
      id &&
      !(action === "certificate"
        ? certificates.includes(id) || peers.some((x) => x.certificate === id)
        : keys.some((x) => x.id === id))
    )
      throw new ControlConflict("Unknown identity");
    async function applyChange() {
      const before = await policy(db, s, id);
      if (action !== "status") {
        if (
          expected !== before.revision ||
          before.revoked ||
          (before.stopped && ["resume", "stop", "probe"].includes(action)) ||
          (action === "resume" && !before.paused) ||
          (action === "pause" && before.paused)
        )
          throw new ControlConflict("Refresh status before acting");
        if (action === "probe") {
          await startProbe();
        } else {
          await recordChange();
        }
      }
    }
    async function startProbe() {
      const pair = peers.find((x) => !x.until && x.key === id);
      if (
        !head ||
        !app.enabled ||
        !head.matches ||
        !pair ||
        (!head.requested &&
          keys.find((k) => k.id === id)?.scopes.includes("messages.write")) ||
        (await policy(db, s, id, pair.certificate)).revoked ||
        !(
          await db.query(
            `insert into hm_probe(scope,generation,credential,certificate)
            select $1,$2,$3,$4 where clock_timestamp()<$5::timestamptz and not exists(
              select from hm_probe where scope=$1 and issued>clock_timestamp()-interval '2 minutes'
               and (completed is null or credential=$3 or completed>clock_timestamp()-interval '5 seconds'))`,
            [s, head.generation, id, pair.certificate, head.expires],
          )
        ).rowCount
      )
        throw new ControlConflict("Check unavailable");
    }
    async function recordChange() {
      if (action === "stop") {
        const blocked = new Set([
          ...keys.map((k) => k.id),
          ...peers.flatMap((p) => [p.key, p.certificate]).filter(Boolean),
          ...certificates,
        ]);
        for (const identifier of blocked) {
          await db.query(
            `insert into public.hm_control(scope,revision,action,ticket,credential_id)
          select $1,coalesce(max(revision),0)+1,'revoke',$2,$3 from public.hm_control where scope=$1
          having not coalesce(bool_or(credential_id=$3),false)`,
            [s, issue, identifier],
          );
        }
      }
      await db.query(
        `insert into public.hm_control(scope,revision,action,ticket,credential_id)
     values ($1,$2::bigint+1,$3,$4,$5)`,
        [
          s,
          action === "stop" ? (await policy(db, s)).revision : expected,
          action === "certificate" ? "revoke" : action,
          issue,
          id,
        ],
      );
    }
    await applyChange();
    const { paused, revision, stopped } = await policy(db, s);
    const records = await db.query<{ credential_id: string }>(
      "select credential_id from public.hm_control where scope=$1 and action='revoke' and credential_id=any($2::text[])",
      [
        s,
        [
          ...keys.map((k) => k.id),
          ...peers.flatMap((p) => [p.certificate, p.key]),
        ],
      ],
    );
    const revoked = new Set(records.rows.map((r) => r.credential_id));
    const witness = await accessWitness(db, s);
    const latestStop = (
      await db.query(
        "select max(revision) as revision from hm_control where scope=$1 and action='stop'",
        [s],
      )
    ).rows[0].revision;
    const recent = await db.query(
      "select revision,action,ticket,actor,recorded,credential_id from public.hm_control where scope=$1 order by revision desc limit 10",
      [s],
    );
    const releases = await db.query(
      "select generation,revision,route,recorded,mode from hm_binding where scope=$1 order by generation desc limit 10",
      [s],
    );
    const checks = await db.query(
      "select id,issued,completed,generation,credential,certificate,issued+interval '2 minutes' deadline from hm_probe where scope=$1 order by issued desc limit 10",
      [s],
    );
    await db.query("commit");
    return {
      scope: s,
      enabledInRegistry: app.enabled,
      revision,
      paused,
      stopped,
      checks: checks.rows,
      releases: releases.rows,
      head,
      peers: peers.map((x) => ({
        ...x,
        certificateRevoked: revoked.has(x.certificate),
        revoked: revoked.has(x.certificate) || revoked.has(x.key),
      })),
      keys: keys.map((k) => ({ ...k, revoked: revoked.has(k.id) })),
      witness,
      latestStop,
      recent: recent.rows,
    };
  } catch (error) {
    try {
      await db.query("rollback");
    } catch {
      discard = true;
    }
    throw error;
  } finally {
    db.release(discard);
  }
}
