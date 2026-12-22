import { compose, engineRevision } from "./engine.js";
import { edition } from "./catalog.js";
import type { RenderedMail } from "../../contracts/provider.js";
import type { Submission } from "./model.js";
import { type App, digest } from "../access/registry.js";
import { canonicalize } from "json-canonicalize";

export const leaseRoute = (app: App) => digest(canonicalize(app.route));
export function evidenceRoute(app: App) {
  if (app.route.type !== "ses-test") return leaseRoute(app);
  // Bind grants and queued work to the list, but keep the inbound path stable.
  const { allowlist: _allowlist, ...path } = app.route;
  return digest(canonicalize(path));
}
export const binding = (app: App, b: Submission) =>
  digest(
    canonicalize({
      route: app.route,
      // Reinstating the same list must never revive an older approval.
      ...(app.route.type === "ses-test" && {
        generation: app.catalog?.generation,
      }),
      sender: b.sender,
      from: app.from[b.sender] ?? null,
      support: b.replyTo ? (app.support ?? null) : null,
      origin: b.sender === "billing" ? (app.accountOrigin ?? null) : null,
      template: b.template.key,
      version: b.template.version,
      locale: b.template.locale,
      renderer: app.catalog ? engineRevision : "pilot-1",
    }),
  );
export const legacyBinding = (app: App) =>
  digest(
    canonicalize({
      route: app.route,
      from: app.from,
      support: app.support ?? null,
      origin: app.accountOrigin ?? null,
      renderer: "pilot-1",
    }),
  );
export function render(
  app: App,
  b: Submission,
  attemptId: string,
  pin?: string,
): RenderedMail {
  const t = b.template;
  const from = app.from[b.sender];
  if (!from || (b.replyTo && !app.support)) throw Error("Sender unavailable");
  const selected = app.catalog ? edition(app.catalog, b, pin) : undefined;
  if ((app.catalog || pin !== undefined) && !selected)
    throw Error("Missing content edition");
  const { subject, text, html, purpose } = compose(
    t,
    app.accountOrigin,
    selected,
  );
  return {
    attemptId,
    purpose,
    subject,
    html,
    text,
    expiresAt: b.expiresAt,
    tracking: "disabled",
    from: { address: from },
    to: {
      address: b.to.address,
      ...(b.to.name ? { displayName: b.to.name } : {}),
    },
    ...(b.replyTo && app.support ? { replyTo: { address: app.support } } : {}),
  };
}
