import type { RenderedMail } from "../../contracts/provider.js";
import type { Submission } from "./model.js";
import { type App, digest } from "../access/registry.js";
import { canonicalize } from "json-canonicalize";

export const evidenceRoute = (app: App) => digest(canonicalize(app.route));
export const binding = (app: App, b: Submission) =>
  digest(
    canonicalize({
      route: app.route,
      sender: b.sender,
      from: app.from[b.sender] ?? null,
      support: b.replyTo ? (app.support ?? null) : null,
      origin: b.sender === "billing" ? (app.accountOrigin ?? null) : null,
      template: b.template.key,
      version: b.template.version,
      locale: b.template.locale,
      renderer: "pilot-1",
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
): RenderedMail {
  const t = b.template;
  const tr = t.locale === "tr-TR";
  const from = app.from[b.sender];
  if (!from || (b.replyTo && !app.support)) throw Error("Sender unavailable");
  let subject: string, text: string, purpose: RenderedMail["purpose"];
  switch (t.key) {
    case "sign-in-code": {
      purpose = "authentication";
      subject = tr ? "Giriş kodunuz" : "Your sign-in code";
      text = tr
        ? `Giriş kodunuz ${t.variables.code}. Bu kodu kimseyle paylaşmayın.`
        : `Your sign-in code is ${t.variables.code}. Do not share this code.`;
      break;
    }
    case "renewal-reminder": {
      if (!app.accountOrigin) throw Error("Origin unavailable");
      purpose = "transactional";
      subject = tr ? "Abonelik hatırlatması" : "Subscription reminder";
      const { plan, renewalDate } = t.variables;
      text =
        (tr
          ? `${plan} aboneliğiniz ${renewalDate} tarihinde yenilenecek.`
          : `Your ${plan} plan renews on ${renewalDate}.`) +
        " " +
        new URL("/billing", app.accountOrigin).href;
      break;
    }
    case "monitor-change": {
      purpose = "alert";
      subject = tr ? "Hizmet durumu değişti" : "Service status changed";
      const { monitor, state, incidentId } = t.variables;
      const description = tr
        ? {
            degraded: "performans düştü",
            down: "erişilemiyor",
            recovered: "düzeldi",
          }[state]
        : state;
      text = `${monitor} — ${description} (${incidentId})`;
      break;
    }
  }
  const html =
    "<p>" +
    text
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;") +
    "</p>";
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
