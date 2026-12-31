import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fixture } from "./fixture.mjs";
import { change } from "./change.mjs";
import { fingerprint } from "../../dist/src/platform/plan.js";

export async function checkJournal(pool) {
  const db = await pool.connect();
  try {
    await db.query("create role hc_inventory;create role hc_supervisor");
    await db.query(readFileSync("infra/host/inventory.sql", "utf8"));
    await db.query("set role hc_inventory");
    const { trust, genesis, build } = fixture();
    let current = null,
      last = null,
      cut = null;
    const host = {
      current: () => current,
      previous: () => last,
      witness: () => current?.digest ?? null,
      perform: async (expected, next) => {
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
    await run(genesis);
    for (const [index, phase] of [
      "prepare",
      "close",
      "install",
      "verify",
      "witness",
    ].entries()) {
      cut = phase;
      const packet = build(index % 2 ? 0 : 1, current, index + 1);
      await assert.rejects(run(packet), /interrupted/);
      await assert.rejects(run(genesis));
      cut = null;
      assert.equal((await run(packet)).phase, "committed");
      assert.equal((await run(packet)).phase, "committed");
      if (index % 2) await assert.rejects(run(build(1, current, 1)), /Retired/);
    }
    await db.query("reset role;set role hc_supervisor");
    await assert.rejects(db.query("delete from hc_control.changes"), {
      code: "42501",
    });
  } finally {
    db.release(true);
  }
}
