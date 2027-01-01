import { setTimeout as pause } from "node:timers/promises";
import { z } from "zod";
import type { App } from "../../access/registry.js";
import { decode } from "../../shared/json.js";
import { protectedFile } from "../../access/tls.js";
import {
  approvedSession,
  registryPin,
  releaseArtifacts,
  review,
} from "../canary.js";

export class SessionRenewalError extends Error {
  constructor() {
    super("Production session renewal unavailable");
  }
}
export function validSessionLifetime(ms: number) {
  return ms >= 60000 && ms <= 3600000;
}
// The independent release pins stay constant during an STS rotation. A trusted
// host agent publishes role-specific credentials and their reviewed digests.
const proof = review.extend({
  profile: review.shape.registry,
  nonProduction: review.shape.nonProduction.extend({
    accounts: z.array(z.string().regex(/^\d{12}$/)),
    testRecipients: z.tuple([]).optional(),
  }),
  approved: review.shape.approved.extend({
    continuous: z.literal(true),
    legacyAccessRetired: z.literal(true),
  }),
});
export class ProductionReviewError extends Error {}
export function pins(app: App, raw: unknown, epoch: number, profile: string) {
  const parsed = proof.safeParse(raw);
  if (!parsed.success || app.route.type !== "ses-production")
    throw new ProductionReviewError("Missing continuous production review");
  const p = parsed.data;
  const blocked = p.nonProduction;
  if (
    p.epoch !== epoch ||
    p.profile !== profile ||
    p.registry !== registryPin(app) ||
    p.m2c !== releaseArtifacts(app) ||
    p.m3 !== p.m2c ||
    blocked.accounts.includes(app.route.account) ||
    (app.nextWorkload && blocked.workloads.includes(app.nextWorkload)) ||
    blocked.workloads.includes(app.workload!) ||
    app.credentials.some((k) => blocked.credentials.includes(k.sha256))
  )
    throw new ProductionReviewError("Continuous production review mismatch");
  return p.sessions;
}

// A live rotation publishes one file, so a process cannot mix generations.
export function liveSession(dir: string) {
  return z
    .strictObject({ review: z.unknown(), session: z.unknown() })
    .parse(decode(protectedFile(dir + "session-review.json", 131072)));
}
export function continuousStartup(
  app: App,
  mode: string,
  env: NodeJS.ProcessEnv,
  profile: string,
) {
  const reviewPath = env.HC_PRODUCTION_REVIEW;
  const credentials = env.HC_PRODUCTION_SESSION;
  const epoch = Number(env.HC_EPOCH);
  const incompatible = [
    "HC_ALLOW_SES_TEST",
    "HC_ALLOW_SIMULATOR",
    "HC_ALLOW_SES_SANDBOX",
    "HC_SES_PROFILES",
    "HC_CANARY_REVIEW",
    "HC_CANARY_SESSION",
    "HC_CONSOLE_DISPATCH",
  ];
  if (
    env.HC_PRIVATE !== "yes" ||
    !reviewPath?.startsWith("/") ||
    incompatible.some((k) => env[k] !== undefined)
  )
    throw new Error("Private continuous production required");
  const current = () =>
    pins(app, decode(protectedFile(reviewPath)), epoch, profile);
  if (mode === "api" && credentials === undefined) {
    current();
    return;
  }
  if ((mode !== "worker" && mode !== "intake") || !credentials?.startsWith("/"))
    throw new Error("Unexpected production session");
  const live = env.HC_LIVE_DIR;
  if (
    live !== undefined &&
    (!/^\/run\/hc-live\/hc_[a-f0-9]{20}\/(worker|intake)\/$/.test(live) ||
      !live.endsWith("/" + mode + "/") ||
      credentials !== live + "session-review.json" ||
      reviewPath !== credentials)
  )
    throw new Error("Unexpected live session");
  const load = () => {
    const snapshot = live ? liveSession(live) : undefined;
    const session = approvedSession(
      snapshot ? snapshot.session : decode(protectedFile(credentials)),
      (snapshot ? pins(app, snapshot.review, epoch, profile) : current())[mode],
    );
    const remaining = +session.expiration - Date.now();
    if (!validSessionLifetime(remaining))
      throw new Error("Renew production session");
    return session;
  };
  return async () => {
    try {
      return load();
    } catch {
      // Retry a transient mount error once, always reading a complete generation.
      await pause(100);
      try {
        return load();
      } catch (error) {
        if (error instanceof ProductionReviewError) throw error;
        throw new SessionRenewalError();
      }
    }
  };
}
