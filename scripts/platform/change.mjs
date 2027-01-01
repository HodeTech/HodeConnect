import {
  candidate,
  identities,
  inWindow,
  inspect,
  history,
  requireState,
} from "./inventory.mjs";
import { fingerprint } from "../../dist/src/platform/plan.js";

const phases = [
  "prepare",
  "close",
  "install",
  "verify",
  "witness",
  "committed",
];
const clients = new WeakSet();

async function retirement(db, previous, next, delta) {
  const old = identities(previous),
    desired = identities(next);
  for (const [digest, scope] of desired)
    requireState(
      !old.has(digest) || old.get(digest) === scope,
      "Transferred identity",
    );
  const retired = await db.query(
    "select 1 from hc_control.removed where digest=any($1::text[]) limit 1",
    [[...desired.keys()]],
  );
  requireState(!retired.rowCount, "Retired identity");
  for (const x of delta.start)
    requireState(
      !(
        await db.query(
          "select 1 from hc_control.retired where instance=$1 and epoch>=$2",
          [x.id, x.epoch],
        )
      ).rowCount,
      "Retired scope epoch",
    );
  return [...old.keys()].filter((d) => !desired.has(d));
}
async function close(db, delta, removed) {
  await db.query(
    "with retired as (insert into hc_control.retired select * from unnest($1::text[], $2::integer[]) on conflict do nothing) insert into hc_control.removed select unnest($3::text[]) on conflict do nothing",
    [delta.stop.map((x) => x.id), delta.stop.map((x) => x.epoch), removed],
  );
}
async function clock(db) {
  const row = (
    await db.query(
      "select clock_timestamp() as at where not pg_is_in_recovery() and current_user='hc_inventory'",
    )
  ).rows[0];
  requireState(
    row && Math.abs(Date.now() - row.at) <= 2000,
    "Primary clock or identity unavailable",
  );
  return +row.at;
}

async function predecessor(rows, input, prior, remote, host, continuation) {
  const [row] = rows;
  const d = input.decision;
  const resuming = row && row.phase !== "committed";
  if (resuming)
    requireState(
      row.digest === input.digest &&
        row.operation === d.operation &&
        row.number === d.generation,
    );
  else
    requireState(
      continuation === undefined,
      "Continuation requires pending operation",
    );
  const before = resuming ? rows[1] : row;
  requireState(
    (before?.number ?? 0) + 1 === d.generation &&
      (before?.digest ?? null) === d.previous &&
      (!before || before.phase === "committed"),
  );
  const switched = resuming && row.phase === "witness";
  requireState(remote === d.previous || (switched && remote === input.digest));
  const previous =
    switched && prior?.digest === input.digest
      ? await host.previous(d.previous)
      : prior;
  return { resuming, previous };
}
async function apply(db, packet, trust, host, continuation) {
  await clock(db);
  const rows = (
    await db.query(
      "select *,generation::int as number from hc_control.changes order by generation desc limit 2",
    )
  ).rows;
  let [row] = rows;
  const input =
      row?.phase === "committed" && row.operation === packet.decision.operation
        ? history(packet, trust, row.digest)
        : inspect(packet, trust),
    d = input.decision;
  const prior = await host.current(),
    remote = await host.witness();
  if (row?.phase === "committed" && row.operation === d.operation) {
    requireState(
      row.number === d.generation &&
        row.digest === input.digest &&
        remote === row.digest &&
        prior?.digest === row.digest,
    );
    return row;
  }
  const { resuming, previous } = await predecessor(
    rows,
    input,
    prior,
    remote,
    host,
    continuation,
  );
  const { next, delta, authorization } = candidate(
    packet,
    trust,
    previous,
    await clock(db),
    continuation,
  );
  const removed = await retirement(db, previous, next, delta);
  const times = [authorization.issued, authorization.until];
  if (!resuming) {
    const inserted = await db.query(
      "insert into hc_control.changes(generation,operation,digest,phase) select $1,$2,$3,'prepare' where clock_timestamp()>=to_timestamp($4::double precision/1000) and clock_timestamp()<to_timestamp($5::double precision/1000) returning *",
      [d.generation, d.operation, next.digest, ...times],
    );
    requireState(inserted.rowCount === 1);
    row = inserted.rows[0];
  }
  while (row.phase !== "committed") {
    const phase = row.phase;
    inWindow(authorization, await clock(db));
    const expected = {
      operation: d.operation,
      digest: next.digest,
      entered: Math.max(+row.updated, authorization.issued),
      phase,
      delta,
    };
    const expectedDigest = fingerprint(expected);
    const result = await host.perform(expected, next);
    requireState(result === expectedDigest, "Unconfirmed change");
    if (phase === "close") await close(db, delta, removed);
    if (phase === "witness")
      requireState(
        (await host.current())?.digest === next.digest &&
          (await host.witness()) === next.digest,
      );
    const advanced = await db.query(
      "update hc_control.changes set phase=$1,updated=clock_timestamp() where operation=$2 and phase=$3 and clock_timestamp()>=to_timestamp($4::double precision/1000) and clock_timestamp()<to_timestamp($5::double precision/1000) and digest=$6 returning *",
      [
        phases[phases.indexOf(phase) + 1],
        d.operation,
        phase,
        ...times,
        next.digest,
      ],
    );
    requireState(advanced.rowCount === 1);
    row = advanced.rows[0];
  }
  return row;
}

// The caller supplies a dedicated, connected pg.Client. Session advisory locks
// are reentrant on the same connection, so exclude concurrent local calls too.
export async function change(db, packet, trust, host, continuation) {
  requireState(
    !clients.has(db) && typeof db.totalCount !== "number",
    "Exclusive client required",
  );
  clients.add(db);
  try {
    const locked = await db.query("select pg_try_advisory_lock(42107,1) ok");
    requireState(locked.rows[0].ok, "Change in progress");
    try {
      return await apply(db, packet, trust, host, continuation);
    } finally {
      await db.query("select pg_advisory_unlock(42107,1)");
    }
  } finally {
    clients.delete(db);
  }
}
