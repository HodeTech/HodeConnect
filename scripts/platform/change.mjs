import { candidate, inspect, requireState } from "./inventory.mjs";
import { fingerprint } from "../../dist/src/platform/plan.js";
// A session-level lock spans side effects. Each effect must verify read-back,
// accept the same operation on restart, and keep the changed scopes closed.
export async function change(db, packet, trust, host) {
  const locked = await db.query("select pg_try_advisory_lock(42107,1) ok");
  requireState(locked.rows[0].ok, "Change in progress");
  try {
    const read = async () =>
      (
        await db.query(
          "select *,generation::int as number from hc_control.changes order by generation desc limit 1",
        )
      ).rows[0];
    let row = await read();
    const input = inspect(packet, trust),
      d = input.decision;
    const prior = await host.current();
    const remote = await host.witness();
    if (row?.phase === "committed" && row.operation === d.operation) {
      requireState(
        row.digest === input.digest &&
          remote === row.digest &&
          prior?.digest === row.digest,
      );
      return row;
    }
    const resuming = row && row.phase !== "committed";
    if (resuming)
      requireState(
        row.digest === input.digest && row.operation === d.operation,
      );
    else
      requireState(
        (row?.digest ?? null) === (prior?.digest ?? null) &&
          (row?.number ?? 0) === (prior?.decision.generation ?? 0),
      );
    const switched = resuming && row.phase === "witness";
    requireState(
      remote === d.previous || (switched && remote === input.digest),
    );
    const previous =
      switched && prior?.digest === input.digest
        ? await host.previous(d.previous)
        : prior;
    async function now() {
      return +(await db.query("select clock_timestamp() as at")).rows[0].at;
    }
    const { next, delta } = candidate(packet, trust, previous, await now());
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
    if (!resuming) {
      await db.query(
        "insert into hc_control.changes(generation,operation,digest,phase) values($1,$2,$3,'prepare')",
        [d.generation, d.operation, next.digest],
      );
      row = await read();
    }
    const phases = [
      "prepare",
      "close",
      "install",
      "verify",
      "witness",
      "committed",
    ];
    while (row.phase !== "committed") {
      const phase = row.phase;
      requireState(
        (await now()) < d.until,
        "Change expired, reconcile before proceeding",
      );
      const expected = {
        operation: d.operation,
        digest: next.digest,
        phase,
        delta,
      };
      const result = await host.perform(expected, next);
      requireState(result === fingerprint(expected), "Unconfirmed change");
      if (phase === "close") {
        for (const x of delta.stop)
          await db.query(
            "insert into hc_control.retired values($1,$2) on conflict do nothing",
            [x.id, x.epoch],
          );
      }
      if (phase === "witness")
        requireState(
          (await host.current())?.digest === next.digest &&
            (await host.witness()) === next.digest,
        );
      const advanced = await db.query(
        "update hc_control.changes set phase=$1,updated=clock_timestamp() where operation=$2 and phase=$3 and clock_timestamp()<to_timestamp($4::double precision/1000) returning *",
        [phases[phases.indexOf(phase) + 1], d.operation, phase, d.until],
      );
      requireState(advanced.rowCount === 1);
      row = advanced.rows[0];
    }
    return row;
  } finally {
    await db.query("select pg_advisory_unlock(42107,1)");
  }
}
