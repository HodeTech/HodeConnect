import { z } from "zod";
import type { Submission } from "./model.js";
import type { RenderedMail } from "../../contracts/provider.js";

export const engineRevision = "text-html-1";
export const locale = z.enum(["en-US", "tr-TR"]);
export type Locale = z.infer<typeof locale>;
type Key = Submission["template"]["key"];

// A scheme ending at a colon must start with a letter somewhere in the
// preceding run. Walk each run once, including for long text without a colon.
function hasLink(value: string) {
  if (/https?:|mailto:|www\.|\/\/|@|[\p{L}\p{N}]\.\p{L}{2}/iu.test(value))
    return true;
  let scheme = false;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i]!;
    if (ch === ":" && scheme && /\S/u.test(value[i + 1] ?? "")) return true;
    if (/[a-z]/iu.test(ch)) scheme = true;
    else if (!/[\d+.-]/u.test(ch)) scheme = false;
  }
  return false;
}

const text = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine(
      (v) =>
        v.trim() === v &&
        !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}<>]/u.test(v) &&
        !hasLink(v),
    );
const copy = z.strictObject({
  subject: text(120).refine((s) => !/[{}]/u.test(s)),
  body: text(1000),
});
export const translations = z.strictObject({ "tr-TR": copy, "en-US": copy });
type Copy = z.infer<typeof copy>;
export const revision = z.string().regex(/^[a-z][a-z0-9-]{0,47}$/);
export const brandProfile = z
  .strictObject({
    revision,
    name: text(60).refine((s) => !/[{}]/u.test(s)),
    domain: z
      .string()
      .max(253)
      .regex(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/),
    accent: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    mark: z
      .string()
      .regex(/^[A-Z0-9]{1,5}$/)
      .optional(),
    logo: z.literal("pulse-1").optional(),
  })
  .refine((brand) => !(brand.mark && brand.logo), "Choose one decorative mark");
type Brand = z.infer<typeof brandProfile>;

export const fields: Record<Key, string[]> = {
  "sign-in-code": ["code"],
  "monitor-change": ["monitor", "state", "incidentId"],
  "renewal-reminder": ["plan", "renewalDate", "billingUrl"],
};
const placeholder = /\{\{([a-zA-Z]+)\}\}/g;
export function validateCopy(key: Key, body: string) {
  const used = Array.from(body.matchAll(placeholder), (m) => m[1]!);
  if (
    /[{}]/.test(body.replace(placeholder, "")) ||
    /\}\}\.[\p{L}\p{N}]|[\p{L}\p{N}]\.\{\{/u.test(body) ||
    used.length !== fields[key].length ||
    !fields[key].every((name) => used.includes(name))
  )
    throw new Error("Invalid product template variables");
}

const standard: Record<Key, Record<Locale, Copy>> = {
  "sign-in-code": {
    "tr-TR": {
      subject: "Giriş kodunuz",
      body: "Giriş kodunuz {{code}}. Bu kodu kimseyle paylaşmayın.",
    },
    "en-US": {
      subject: "Your sign-in code",
      body: "Your sign-in code is {{code}}. Do not share this code.",
    },
  },
  "monitor-change": {
    "tr-TR": {
      subject: "Hizmet durumu değişti",
      body: "{{monitor}} — {{state}} ({{incidentId}})",
    },
    "en-US": {
      subject: "Service status changed",
      body: "{{monitor}} — {{state}} ({{incidentId}})",
    },
  },
  "renewal-reminder": {
    "tr-TR": {
      subject: "Abonelik hatırlatması",
      body: "{{plan}} aboneliğiniz {{renewalDate}} tarihinde yenilenecek. {{billingUrl}}",
    },
    "en-US": {
      subject: "Subscription reminder",
      body: "Your {{plan}} plan renews on {{renewalDate}}. {{billingUrl}}",
    },
  },
};

function values(
  t: Submission["template"],
  origin: string | undefined,
): { purpose: RenderedMail["purpose"]; data: Record<string, string> } {
  switch (t.key) {
    case "sign-in-code":
      return { purpose: "authentication", data: { code: t.variables.code } };
    case "monitor-change": {
      const { monitor, state, incidentId } = t.variables;
      const translated =
        t.locale === "tr-TR"
          ? {
              degraded: "performans düştü",
              down: "erişilemiyor",
              recovered: "düzeldi",
            }[state]
          : state;
      return {
        purpose: "alert",
        data: { monitor, state: translated, incidentId },
      };
    }
    case "renewal-reminder": {
      if (!origin) throw new Error("Missing billing origin");
      const { plan, renewalDate } = t.variables;
      return {
        purpose: "transactional",
        data: {
          plan,
          renewalDate,
          billingUrl: new URL("/billing", origin).href,
        },
      };
    }
  }
}
const escape = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

// The logo ID is part of the immutable brand and the queued edition.
// Keep this rendering stable. A future design requires a new ID.
const pulse = `<span aria-hidden="true" style="display:inline-block;vertical-align:middle;white-space:nowrap;margin-right:8px">${[
  8, 16, 24, 12, 6,
]
  .map(
    (height) =>
      `<span style="display:inline-block;vertical-align:middle;width:4px;height:${height}px;margin:0 1px;border-radius:2px;background:#007660"></span>`,
  )
  .join("")}</span>`;

// Copy and presentation come from validated, versioned sources. No evaluation,
// recursive interpolation, external assets or HTTP-provided markup.
export function compose(
  t: Submission["template"],
  origin: string | undefined,
  edition?: { brand: Brand; copy: Copy },
) {
  const { purpose, data } = values(t, origin);
  const { subject, body } = edition?.copy ?? standard[t.key][t.locale];
  const content = body.replace(placeholder, (_, name: string) => {
    if (!Object.hasOwn(data, name)) throw new Error("Missing template value");
    return data[name]!;
  });
  const paragraph = "<p>" + escape(content) + "</p>";
  if (!edition) return { purpose, subject, text: content, html: paragraph };
  const { brand } = edition;
  if (brand.logo === "pulse-1") {
    return {
      purpose,
      subject,
      text: brand.name + "\n\n" + content,
      html: `<div lang="${t.locale}" style="max-width:560px;padding:24px;border-top:4px solid ${brand.accent};background:#ffffff;color:#202124;font:16px/1.5 Arial,sans-serif;overflow-wrap:anywhere;word-break:break-word"><strong style="font-size:20px">${pulse}${escape(brand.name)}</strong>${paragraph}</div>`,
    };
  }
  const badge = brand.mark
    ? `<span aria-hidden="true" style="font-weight:bold">${brand.mark}</span> · `
    : "";
  return {
    purpose,
    subject,
    text: brand.name + "\n\n" + content,
    html: `<div lang="${t.locale}" style="border-top:4px solid ${brand.accent};padding:20px;color:#202124;background:#ffffff;font-family:Arial,sans-serif"><strong>${badge}${escape(brand.name)}</strong>${paragraph}</div>`,
  };
}
