import type { Sender, Submission } from "./model.js";
export const templates = {
  accounts: { key: "sign-in-code", version: 1 },
  alerts: { key: "monitor-change", version: 1 },
  billing: { key: "renewal-reminder", version: 2 },
} as const satisfies Record<
  Sender,
  Pick<Submission["template"], "key" | "version">
>;
export function matchesTemplate(b: Submission) {
  const expected = templates[b.sender];
  return (
    expected.key === b.template.key && expected.version === b.template.version
  );
}
