import { selectedSender } from "./senders.js";
import { compose, engineRevision } from "./engine.js";
import { edition, type Content } from "./catalog.js";
import type { RenderedMail } from "../../contracts/provider.js";
import type { Submission, Recipient } from "./model.js";
import { type App, digest, scope } from "../access/registry.js";
import { canonicalize } from "json-canonicalize";

export const leaseRoute = (app: App) =>
  digest(
    canonicalize(
      app.route.type === "ses-test" || app.route.type === "ses-sandbox"
        ? { route: app.route, generation: app.catalog?.generation }
        : app.route,
    ),
  );
export function evidenceRoute(app: App) {
  if (app.route.type === "ses-canary" || app.route.type === "ses-production") {
    const { type, region, account, configurationSet, topic, queue } = app.route;
    return digest(
      canonicalize({ type, region, account, configurationSet, topic, queue }),
    );
  }
  if (app.route.type === "ses-sandbox") return digest(canonicalize(app.route));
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
      ...((app.route.type === "ses-test" ||
        app.route.type === "ses-sandbox") && {
        generation: app.catalog?.generation,
      }),
      sender: b.sender,
      from: selectedSender(app, b) ?? null,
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
function mailbox(recipient: Recipient) {
  return {
    address: recipient.address,
    ...(recipient.name ? { displayName: recipient.name } : {}),
  };
}
export function render(
  app: App,
  b: Submission,
  attemptId: string,
  pin?: string,
  destination: Recipient = b.to,
  content?: Content,
): RenderedMail {
  if (
    (b.expectedScope && b.expectedScope !== scope(app)) ||
    (app.catalog && app.catalog.scope !== scope(app))
  )
    throw new Error("Foreign application");
  const t = b.template;
  const from = selectedSender(app, b);
  if (!from || (b.replyTo && !app.support))
    throw new Error("Sender unavailable");
  const selected = app.catalog
    ? edition(app.catalog, b, pin, content)
    : undefined;
  if ((app.catalog || pin !== undefined || content || t.content) && !selected)
    throw new Error("Missing content edition");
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
    to: mailbox(destination),
    ...((b.to.cc || b.to.bcc) && {
      visible: { to: mailbox(b.to), cc: (b.to.cc ?? []).map(mailbox) },
    }),
    ...(b.replyTo && app.support ? { replyTo: { address: app.support } } : {}),
  };
}
