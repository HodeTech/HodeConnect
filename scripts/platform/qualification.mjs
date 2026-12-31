// Separate decisions for an idle platform and a one-shot delivery. Evidence
// digests point to restricted records. The signer must review the originals.
import { z } from "zod";
import { fullScope, fingerprint } from "../../dist/src/platform/plan.js";
import { registry } from "../../dist/src/access/registry.js";
import { leaseRoute } from "../../dist/src/messages/render.js";
import { trialMail } from "../../dist/src/platform/trial.js";
import {
  authenticated,
  hash,
  windowFields,
  serial,
  inWindow,
  inspect,
  requireState,
  candidate,
} from "./inventory.mjs";
import { approve, distinct } from "./approve.mjs";
import { readTrust } from "./apply.mjs";
import { proofWindow } from "./proof.mjs";

export const tasks = Array.from({ length: 12 }, (_, i) => "T" + (117 + i));
const evidence = z.strictObject({
  at: serial,
  validUntil: serial,
  record: hash,
});
export const platform = z.strictObject({
  type: z.literal("hc.platform.accept.1"),
  environment: z.literal("production"),
  ...windowFields,
  release: hash,
  revision: z.string().regex(/^[a-f0-9]{40}$/),
  image: hash,
  inventory: hash,
  installation: hash,
  plan: hash,
  pair: hash,
  network: hash,
  controller: hash,
  observer: hash,
  conditions: z.strictObject({
    scopes: z.literal(0),
    management: z.literal("verified"),
    handoff: z.literal("closed"),
    observation: z.literal("target"),
    soak: z.literal("cancelled"),
    capacity: z.literal("unmeasured"),
    recoveryObjectives: z.literal("unmeasured"),
  }),
  checks: z.strictObject(Object.fromEntries(tasks.map((t) => [t, evidence]))),
});
export function accepted(packet, c, now) {
  const { trust } = c;
  const d = authenticated(platform, packet, trust.key, trust.owner);
  const empty = inspect(c.empty, trust);
  requireState(
    d.issued <= now &&
      now < d.until &&
      d.issued < d.until &&
      Number.isFinite(+new Date(d.until)) &&
      !empty.entries.length &&
      d.inventory === empty.digest &&
      d.image === trust.root.image &&
      d.plan === fingerprint(trust.root) &&
      d.installation === trust.release &&
      d.pair === trust.pair &&
      d.network === trust.network &&
      d.controller === trust.controller &&
      d.observer === trust.witnessPin &&
      d.observer !== trust.owner,
  );
  const checks = Object.values(d.checks);
  requireState(
    new Set(checks.map((x) => x.record)).size === tasks.length &&
      checks.every(
        (x) =>
          x.at <= d.issued &&
          d.until <= x.validUntil &&
          Number.isFinite(+new Date(x.validUntil)),
      ),
  );
  return d;
}
export const trial = z.strictObject({
  type: z.literal("hc.trial.1"),
  environment: z.literal("production"),
  ...windowFields,
  platform: hash,
  inventory: hash,
  scope: fullScope,
  epoch: serial,
  image: hash,
  route: hash,
  provider: z.literal("ses"),
  readiness: hash,
  message: z.string().regex(/^msg_[A-Za-z0-9_-]{24}$/),
  envelope: hash,
  maximumMicros: serial,
  attempts: z.literal(1),
});
export function approved(packet, c, now) {
  const { trust } = c;
  const a = accepted(c.acceptance, c, now);
  const d = authenticated(trial, packet, trust.key, trust.owner);
  inWindow(d, now);
  const { next } = candidate(c.installed, trust, inspect(c.empty, trust), now);
  const e = next.entries[0],
    v = next.decision.trial;
  requireState(
    v &&
      v.operation === d.operation &&
      v.platform === d.platform &&
      d.platform === fingerprint(a) &&
      d.inventory === next.digest &&
      d.scope === e.scope &&
      d.epoch === e.epoch &&
      a.issued <= next.decision.issued &&
      d.issued >= next.decision.issued &&
      d.until <= Math.min(v.until, a.until) &&
      d.image === a.image,
  );
  const [app] = registry(next.decision.products[0].registry);
  requireState(d.route === leaseRoute(app));
  return { d, next, a, app };
}
export function preview(packet, c, now, raw) {
  const { d, app } = approved(packet, c, now);
  const mail = trialMail.parse(raw);
  requireState(
    d.envelope === fingerprint(mail) &&
      d.until <= Date.parse(mail.expiresAt) &&
      app.messaging.senders.some(
        (s) =>
          s.address === mail.from.address &&
          s.transport === mail.version2.transport &&
          ((s.class === "notification" && mail.purpose === "alert") ||
            (s.class === "transactional" && mail.purpose === "transactional")),
      ),
  );
  return mail;
}
async function sign(mode, dir, signing, out) {
  distinct([dir, signing, out]);
  const { read, trust } = readTrust(dir);
  const c = { trust, empty: read("empty.json") };
  if (mode === "platform") {
    const d = platform.parse(read("decision.json"));
    console.log(
      "Yalnız boş platform · Ürün kapasitesi ve kurtarma süreleri doğrulanmadı. T117–128 kayıtlarını kontrol edin.",
    );
    return approve(
      d,
      trust,
      "PLATFORM",
      signing,
      out,
      (p) => accepted(p, c, Date.now()),
      proofWindow,
    );
  }
  requireState(mode === "trial" && process.stdout.isTTY && process.stdin.isTTY);
  const d = trial.parse(read("decision.json")),
    mail = trialMail.parse(read("mail.json"));
  Object.assign(c, {
    acceptance: read("platform.json"),
    installed: read("inventory.json"),
  });
  requireState(fingerprint(mail) === d.envelope);
  // Escape C1 and directional controls too. Never redirect this to a log.
  console.log(
    "Tek gerçek SES denemesi · Gönderici, alıcı, içerik ve azami maliyeti doğrulayın.",
  );
  console.log(
    JSON.stringify(mail, null, 2).replace(
      /[\p{Cf}\u007f-\u009f\u2028\u2029]/gu,
      (ch) => "\\u{" + ch.codePointAt(0).toString(16) + "}",
    ),
  );
  return approve(d, trust, "TEK DENEME", signing, out, (p) =>
    preview(p, c, Date.now(), mail),
  );
}
if (import.meta.main)
  await sign(...process.argv.slice(2)).catch(() => {
    console.error(
      "İmza üretilmedi. Karar, kanıt, süre ve izinleri kontrol edin.",
    );
    process.exitCode = 1;
  });
