// Separate decisions for an idle platform and a one-shot delivery. Evidence
// digests point to restricted records. The signer must review the originals.
import { z } from "zod";
import { fullScope, fingerprint } from "../../dist/src/platform/plan.js";
import { registry } from "../../dist/src/access/registry.js";
import { leaseRoute } from "../../dist/src/messages/render.js";
import { trialMail } from "../../dist/src/platform/trial.js";
import { encodedBytes, estimate } from "../../dist/src/storage/accounting.js";
import {
  authenticated,
  hash,
  windowFields,
  serial,
  inWindow,
  inspect,
  pin,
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
  const { key, owner } = c.trust;
  return checkPlatform(authenticated(platform, packet, key, owner), c, now);
}
function checkPlatform(d, c, now) {
  const { trust } = c;
  const empty = inspect(c.empty, trust);
  requireState(
    Number.isSafeInteger(now) &&
      d.issued <= now &&
      now < d.until &&
      Number.isFinite(+new Date(d.until)) &&
      !empty.entries.length &&
      d.operation !== empty.decision.operation &&
      d.checks.T128.at >= empty.decision.issued &&
      d.inventory === empty.digest &&
      d.image === trust.root.image &&
      d.plan === fingerprint(trust.root) &&
      d.installation === trust.release &&
      d.pair === trust.pair &&
      d.network === trust.network &&
      d.controller === trust.controller &&
      d.observer === trust.witnessPin &&
      d.observer === pin(trust.witnessKey) &&
      new Set([
        d.observer,
        hash.parse(trust.vpn),
        trust.owner,
        trust.root.solo.recoveryKey,
        trust.root.trustRoot,
      ]).size === 5,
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
  const { key, owner } = c.trust;
  return checkTrial(authenticated(trial, packet, key, owner), c, now);
}
function checkTrial(d, c, now) {
  const { trust } = c;
  const a = accepted(c.acceptance, c, now);
  inWindow(d, now);
  const { next } = candidate(c.installed, trust, inspect(c.empty, trust), now);
  const e = next.entries[0],
    v = next.decision.trial;
  requireState(
    v &&
      v.operation === d.operation &&
      d.operation !== a.operation &&
      d.operation !== c.empty.decision.operation &&
      !Object.values(a.checks).some((x) => x.record === d.readiness) &&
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
  requireState(
    app.enabled && !app.route.commercial && d.route === leaseRoute(app),
  );
  return { d, next, a, app };
}
export function preview(packet, c, now, raw) {
  return reviewMail(approved(packet, c, now), raw).mail;
}
function reviewMail({ d, app }, raw) {
  const mail = trialMail.parse(raw);
  const { account, region, configurationSet, topic, queue } = app.route;
  const { tariff } = app.capacity;
  // The v2 MIME estimator excludes the generated attempt identifier.
  const estimatedMicros = estimate(tariff, encodedBytes(mail));
  requireState(
    d.envelope === fingerprint(mail) &&
      estimatedMicros <= d.maximumMicros &&
      d.until <= Date.parse(mail.expiresAt) &&
      app.messaging.senders.some(
        (s) =>
          s.address === mail.from.address &&
          s.name === mail.from.displayName &&
          (!mail.replyTo ||
            Object.values(s.reply ?? {}).includes(mail.replyTo.address)) &&
          s.transport === mail.version2.transport &&
          ((s.class === "notification" && mail.purpose === "alert") ||
            (s.class === "transactional" && mail.purpose === "transactional")),
      ),
  );
  return {
    mail,
    route: { account, region, configurationSet, topic, queue },
    tariff,
    estimatedMicros,
    maximumMicros: d.maximumMicros,
  };
}
export function trialSummary(decision, c, now, raw) {
  const checked = checkTrial(trial.parse(decision), c, now);
  return reviewMail(checked, raw);
}
async function sign(mode, dir, signing, out) {
  distinct([dir, signing, out]);
  const { read, trust } = readTrust(dir);
  const c = { trust, empty: read("empty.json") };
  if (mode === "platform") {
    const d = platform.parse(read("decision.json"));
    checkPlatform(d, c, Date.now());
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
  const summary = trialSummary(d, c, Date.now(), mail);
  // Escape C1 and directional controls too. Never redirect this to a log.
  console.log(
    "Tek gerçek SES denemesi · Gönderici, alıcı, içerik ve azami maliyeti doğrulayın.",
  );
  console.log(
    JSON.stringify(summary, null, 2).replace(
      /[\p{Cf}\u007f-\u009f\u2028\u2029]/gu,
      (ch) => String.raw`\u{` + ch.codePointAt(0).toString(16) + "}",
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
