import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fixture } from "./fixture.mjs";
import { change } from "./change.mjs";
import { fingerprint } from "../../dist/src/platform/plan.js";

export async function checkJournal(pool) {
  const db = await pool.connect();
  try {
    await db.query("create role hc_inventory;create role hc_supervisor");
    await db.query("set role hm_migrator");
    await db.query(readFileSync("infra/host/inventory.sql", "utf8"));
    await db.query(readFileSync("infra/host/trial.sql", "utf8"));
    await db.query("reset role");
    await (await import("./trial-check.mjs")).checkTrial(db, pool);
    await (await import("./renew-check.mjs")).checkRenewal(db);
    await db.query("set role hc_inventory");
    for (const invalid of ["f".repeat(63), "A".repeat(64), "f".repeat(65)]) {
      await assert.rejects(
        db.query("insert into hc_control.removed values ($1)", [invalid]),
        { code: "23514" },
      );
    }
    const { trust, genesis, build, signed } = fixture();
    let current = null,
      last = null,
      cut = null;
    const host = {
      current: () => current,
      previous: () => last,
      witness: () => current?.digest ?? null,
      perform: async (expected, next) => {
        assert.ok(Number.isSafeInteger(expected.entered));
        if (
          expected.phase === "witness" &&
          current !== next &&
          current?.digest !== next.digest
        ) {
          last = current;
          current = next;
        }
        if (cut === expected.phase) throw new Error("interrupted");
        return fingerprint(expected);
      },
    };
    const run = (p) => change(db, p, trust, host);
    const other = await pool.connect();
    try {
      await other.query("select pg_advisory_lock(42107,1)");
      await assert.rejects(run(genesis), /Change in progress/);
    } finally {
      await other.query("select pg_advisory_unlock(42107,1)");
      other.release(true);
    }
    const started = run(genesis);
    await assert.rejects(run(genesis), /Exclusive/);
    await started;
    await assert.rejects(
      db.query(
        "update hc_control.changes set phase='prepare' where generation=1",
      ),
      { code: "23514" },
    );
    for (const phase of [
      "unknown",
      "close",
      "install",
      "verify",
      "witness",
      "committed",
    ]) {
      await assert.rejects(
        db.query(
          "insert into hc_control.changes(generation,operation,digest,phase) values(2,gen_random_uuid(),repeat('e',64),$1)",
          [phase],
        ),
        { code: "23514" },
      );
    }
    for (const [index, phase] of [
      "prepare",
      "close",
      "install",
      "verify",
      "witness",
    ].entries()) {
      cut = phase;
      const packet = build(index % 2 ? 0 : 1, current, index + 1, index > 1);
      await assert.rejects(run(packet), /interrupted/);
      await assert.rejects(run(genesis));
      cut = null;
      assert.equal((await run(packet)).phase, "committed");
      assert.equal((await run(packet)).phase, "committed");
      if (index % 2) {
        await assert.rejects(
          run(build(1, current, 1, true)),
          /Retired scope epoch/,
        );
        await assert.rejects(run(build(1, current, 99)), /Retired identity/);
      }
    }
    const end = build(0, current).decision;
    const now = +(await db.query("select clock_timestamp() as at")).rows[0].at;
    end.until = now - 10;
    end.issued = now - 1000;
    const expired = signed(end);
    const grant = signed({
      type: "hc.inventory.resume.1",
      digest: fingerprint(end),
      operation: end.operation,
      issued: now - 1,
      until: now + 30000,
    });
    await assert.rejects(
      change(db, expired, trust, host, grant),
      /pending operation/,
    );
    await db.query(
      "insert into hc_control.changes(generation,operation,digest,phase) values($1,$2,$3,'prepare')",
      [end.generation, end.operation, fingerprint(end)],
    );
    await assert.rejects(run(expired), /expired/);
    await assert.rejects(
      change(
        db,
        expired,
        trust,
        host,
        signed({ ...grant.decision, digest: trust.genesis }),
      ),
    );
    assert.equal(
      (await change(db, expired, trust, host, grant)).phase,
      "committed",
    );
    await db.query("reset role;set role hc_supervisor");
    await assert.rejects(db.query("delete from hc_control.changes"), {
      code: "42501",
    });
  } finally {
    db.release(true);
  }
}
