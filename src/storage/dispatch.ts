import { ensureCurrent } from "./catalog.js";
import { edition } from "../messages/catalog.js";
import { randomInt } from "node:crypto";
import { type App } from "../access/registry.js";
import { policy } from "../access/control.js";
import { Vault, opaque } from "../access/vault.js";
import { Problem } from "../messages/model.js";
import { submission } from "../api/openapi.js";
import { binding, legacyBinding, render } from "../messages/render.js";
import { matchesTemplate } from "../messages/templates.js";
import { settlement, waiting } from "../messages/transitions.js";
import { type Tx, type Row, columns, move, blocked } from "./transaction.js";
import type { DispatchResult } from "../../contracts/provider.js";
export async function claim(
  t: Tx,
  app: App,
  vault: Vault,
  clock: () => number,
) {
  ensureCurrent(t, app);
  if (!app.enabled || (await policy(t.db, t.s)).paused) return;
  t.now = new Date(clock());
  const { db, s, now } = t;
  const r = (
    await db.query<
      Row & {
        content_pin: string | null;
        payload: Buffer | null;
        route: string;
        evidence_route: string | null;
        recipient: string;
      }
    >(
      `select ${columns},payload,route,evidence_route,recipient,content_pin from hm_message where scope=$1 and state=any($2)
   and due<=$3 and deadline>$3 order by priority,due,id limit 1 for update`,
      [s, waiting, now],
    )
  ).rows[0];
  if (!r) return;
  if (await blocked(t, r.recipient)) {
    await move(t, r, "suppressed", "policy");
    return;
  }
  if (!r.payload) {
    await move(t, r, "failed", "policy");
    return;
  }
  const attempt = opaque("att");
  // Key or integrity failures abort the transaction. Only a deciphered, incompatible
  // submission is a per-record policy rejection and may let the next job proceed.
  const input = vault.open(s, r.id, r.payload);
  let body;
  try {
    body = submission(input);
  } catch (error) {
    if (!(error instanceof Problem) || error.status !== 422) throw error;
    await move(t, r, "failed", "policy");
    return;
  }
  const expected =
    r.evidence_route === null ? legacyBinding(app) : binding(app, body);
  if (
    (app.catalog
      ? !r.content_pin || !edition(app.catalog, body, r.content_pin)
      : r.content_pin !== null) ||
    expected !== r.route ||
    body.sender !== r.profile ||
    !matchesTemplate(body)
  ) {
    await move(t, r, "failed", "policy");
    return;
  }
  const mail = render(app, body, attempt, r.content_pin ?? undefined);
  await move(t, r, "dispatching", "dispatch", { attempt });
  return { ...mail, traceParent: r.trace_parent };
}
export async function settle(t: Tx, attempt: string, result: DispatchResult) {
  const { db, s, now } = t;
  const r = (
    await db.query<Row & { tries: number }>(
      `select ${columns},tries from hm_message where scope=$1 and attempt=$2`,
      [s, attempt],
    )
  ).rows[0];
  if (!r) return;
  const decision = settlement(
    r.state,
    result,
    now,
    r.deadline,
    r.tries,
    r.profile === "accounts" ? 2 : 3,
    randomInt(500),
  );
  if (!decision) return;
  return move(
    t,
    r,
    decision.state,
    r.state === "unknown" ? "reconciliation" : "dispatch",
    decision,
  );
}
