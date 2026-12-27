// Installed independently with the owner controller. Never part of the panel.
import { createHash, createPublicKey, verify } from "node:crypto";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { canonicalize } from "json-canonicalize";
import { Client } from "pg";
import { z } from "zod";
import { privateDatabase } from "../dist/src/access/keys.js";
import { protectedFile } from "../dist/src/access/tls.js";
import { portfolio } from "../dist/src/platform/portfolio.js";
import { bind, fingerprint, validatePlan } from "../dist/src/platform/plan.js";
import { decode } from "../dist/src/shared/json.js";
import { reason } from "../dist/src/staff/common.js";
import { readProducts, transaction, verifyOwner } from "./deploy.mjs";

const schema = z.strictObject({
  policy: z.literal("hc-recover-owner-v1"),
  plan: z.string().regex(/^[0-9a-f]{64}$/),
  generation: z.uuid(),
  suspension: z.uuid(),
  products: z
    .array(z.strictObject({ scope: z.string(), suspension: z.uuid() }))
    .min(1)
    .max(31)
    .optional(),
  factor: z.int().positive(),
  ticket: reason,
  issued: z.iso.datetime(),
  expires: z.iso.datetime(),
});
function requireRecovery(ok) {
  if (!ok) throw new Error("Recovery held");
}
function authorize(plan, input, pem, signature) {
  const d = schema.parse(input);
  const now = Date.now();
  const key = createPublicKey(pem);
  const pin = createHash("sha256")
    .update(key.export({ type: "spki", format: "der" }))
    .digest("hex");
  requireRecovery(
    plan.solo?.recoveryKey === pin &&
      plan.scopes.length === 1 &&
      d.plan === fingerprint(plan) &&
      d.generation === plan.generation &&
      key.asymmetricKeyType === "ed25519" &&
      Date.parse(d.issued) <= now &&
      now < Date.parse(d.expires) &&
      Date.parse(d.expires) - Date.parse(d.issued) <= 600000 &&
      verify(
        null,
        Buffer.from(canonicalize(d)),
        key,
        Buffer.from(signature.toString().trim(), "base64url"),
      ),
  );
  return d;
}
export async function reinstate(db, value, input, pem, signature, products) {
  const plan = validatePlan(value);
  const d = authorize(plan, input, pem, signature);
  const scopes = plan.products
    ? portfolio(plan, products).plan.entries.map((x) => x.scope)
    : [];
  const claims = [
    { scope: plan.scopes[0], suspension: d.suspension },
    ...(d.products ?? []),
  ];
  requireRecovery(
    !!plan.products === (products !== undefined) &&
      scopes.length === claims.length - 1 &&
      scopes.every((s, i) => s === claims[i + 1].scope),
  );
  await verifyOwner(db, plan);
  await transaction(db, async () => {
    requireRecovery(
      (await db.query("select pg_try_advisory_xact_lock(78001,3) as ok"))
        .rows[0].ok,
    );
    await db.query("select pg_advisory_xact_lock(78001,1)");
    const selected = [];
    for (const claim of claims) {
      const members = await db.query(
        `select p.subject,m.person,m.revision from staff.member m
       join staff.person p on p.id=m.person
       join staff.eligible e on e.scope=m.scope and e.person=m.person
       join staff.event ev on ev.scope=m.scope and ev.target=m.person::text and ev.revision=m.revision
       where m.scope=$1 and m.status='suspended' and m.role='admin' and m.until_at is null
       and p.issuer=$2 and p.enabled and p.factor=$3
       and ev.operation=$4 and ev.action='recovery_suspend' and ev.role='owner'
       and ev.outcome='locked' and ev.details->>'generation'=$5
       for update of m,p,e`,
        [claim.scope, plan.issuer, d.factor, claim.suspension, d.generation],
      );
      const [member] = members.rows;
      requireRecovery(
        members.rowCount === 1 &&
          fingerprint({ issuer: plan.issuer, sub: member.subject }) ===
            plan.solo.adminSubject,
      );
      selected.push({ ...member, scope: claim.scope });
    }
    const unlock = await db.query(
      `update staff.install set locked=false where singleton and locked and readonly
       and issuer=$1 and generation=$2 and clock_timestamp() >= $3::timestamptz and clock_timestamp() < $4::timestamptz
       and synced between clock_timestamp()-interval '60 seconds' and clock_timestamp()
       and not exists(select from staff.member where status='active')
       and not exists(select from staff.sessions) and not exists(select from staff.challenge)
       and not exists(select from staff.operation where state='pending')`,
      [plan.issuer, d.generation, d.issued, d.expires],
    );
    requireRecovery(unlock.rowCount === 1);
    for (const member of selected) {
      const change = await db.query(
        `with restored as (
         update staff.member set status='active',revision=revision+1,started=clock_timestamp()
         where person=$1 and scope=$2 and revision=$3 returning scope,person,revision)
       insert into staff.event(scope,role,action,target,reason,operation,outcome,revision,details)
       select scope,'owner','reinstate',person::text,$4,gen_random_uuid(),'readonly',revision,
         jsonb_build_object('generation',$5::uuid,'decision',$6::text) from restored`,
        [
          member.person,
          member.scope,
          member.revision,
          d.ticket,
          d.generation,
          fingerprint(d),
        ],
      );
      requireRecovery(change.rowCount === 1);
    }
  });
}
async function main() {
  const inbox = "/run/hodeconnect/recovery";
  const read = (name) => protectedFile(join(inbox, name), 1048576);
  const plan = bind(
    decode(read("plan")),
    decode(protectedFile("/etc/hodeconnect/machine")),
    decode(read("registry")),
  );
  const connectionString = privateDatabase("/etc/hodeconnect/hm_migrator");
  const uri = new URL(connectionString);
  requireRecovery(
    uri.username === "hm_migrator" &&
      uri.hostname === "db." + plan.domain &&
      uri.pathname === "/" + plan.database &&
      uri.searchParams.get("sslmode") === "verify-full",
  );
  const db = new Client({
    connectionString,
    connectionTimeoutMillis: 5000,
    statement_timeout: 15000,
  });
  await db.connect();
  try {
    await reinstate(
      db,
      plan,
      decode(read("decision")),
      protectedFile("/etc/hodeconnect/recovery.key"),
      read("recovery.signature"),
      plan.products ? readProducts(join(inbox, "products")) : undefined,
    );
  } finally {
    await db.end();
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main().catch(() => {
    console.error(
      "Recovery unconfirmed. Keep access frozen and inspect the owner audit.",
    );
    process.exitCode = 1;
  });
