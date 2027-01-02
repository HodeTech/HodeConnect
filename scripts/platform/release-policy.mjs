// Shared by the controller CLI and the installer. Never import the running
// entry module from a deployment awaiting that same module's evaluation.
import { readFileSync } from "node:fs";
import { fingerprint } from "../../dist/src/platform/plan.js";
import { bundle, transaction } from "../deploy.mjs";
import {
  authenticated,
  history,
  inWindow,
  inspect,
  requireState,
} from "./inventory.mjs";
import { release } from "./release-schema.mjs";

export function contracts() {
  return fingerprint(
    [
      "openapi.yaml",
      "v2.openapi.json",
      "staff.openapi.json",
      "templates.openapi.yaml",
    ].map((f) => readFileSync("contracts/" + f, "utf8")),
  );
}
function rights(d) {
  const { network, applications, products, assignments } = d;
  return fingerprint({
    network,
    applications: applications.map(({ vault, ...x }) => x),
    products: products.map(({ plan, ...p }) => ({
      ...p,
      plan: { ...plan, image: null },
    })),
    assignments: assignments.map(({ identity, ...a }) => ({
      ...a,
      identity: { ...identity, image: null, plan: null },
    })),
  });
}
export function authorizePair(packet, c, now) {
  const { trust } = c;
  const d = authenticated(release, packet, trust.key, trust.owner);
  validateDecision(d, c, now);
  return d;
}
export function validateDecision(d, c, now) {
  const { trust } = c;
  inWindow(d, now);
  const current = inspect(c.next, trust);
  const n = current.decision;
  requireState(!n.trial && !c.prior?.decision?.trial);
  requireState(
    d.installation === trust.release &&
      d.plan === fingerprint(trust.root) &&
      d.image === trust.root.image &&
      d.inventory === current.digest &&
      d.sql === bundle &&
      d.contracts === contracts() &&
      d.pair === trust.pair &&
      d.network === trust.network &&
      d.controller === trust.controller &&
      d.backup === trust.backup &&
      d.external === trust.witnessPin &&
      d.vpn === trust.vpn &&
      new Set([
        d.external,
        d.vpn,
        trust.owner,
        trust.root.solo.recoveryKey,
        trust.root.trustRoot,
      ]).size === 5 &&
      n.previous === d.previousInventory &&
      n.issued <= d.issued &&
      n.until >= d.until,
  );
  if (d.previous === null)
    requireState(d.kind === "forward" && current.entries.length === 0);
  if (d.previousInventory === null) {
    requireState(
      d.previous === null &&
        c.prior === null &&
        d.previousInventory === null &&
        current.entries.length === 0 &&
        n.generation === 1,
    );
  } else {
    const priorTrust = c.previousTrust;
    requireState(
      priorTrust?.owner === trust.owner &&
        priorTrust.root.solo.releaseKey === trust.owner,
    );
    const p = history(
      c.prior,
      { ...priorTrust, key: trust.key },
      d.previousInventory,
    ).decision;
    requireState(
      d.previousInventory === fingerprint(p) &&
        n.generation === p.generation + 1 &&
        rights(n) === rights(p),
    );
  }
  return current;
}
export async function inventoryPredecessor(db, d) {
  const {
    rows: [p],
  } = await db.query(
    "select digest,phase,generation::int from hc_control.changes order by generation desc limit 1",
  );
  requireState(
    (p?.digest ?? null) === d.previousInventory &&
      (!p || p.phase === "committed"),
  );
  return p;
}
export async function recordInventory(db, c, d) {
  await transaction(db, async () => {
    const p = await inventoryPredecessor(db, d);
    const n = inspect(c.next, c.trust);
    const {
      rows: [time],
    } = await db.query("select clock_timestamp() as at");
    inWindow(d, +time.at);
    requireState(
      n.digest === d.inventory &&
        n.decision.generation === (p?.generation ?? 0) + 1,
    );
    await db.query(
      "insert into hc_control.changes(generation,operation,digest,phase) values($1,$2,$3,'committed')",
      [n.decision.generation, n.decision.operation, n.digest],
    );
  });
}
