import type { App } from "../access/registry.js";
import type { Sender, Submission } from "./model.js";

// Only advertised profiles with alternatives require an explicit selection.
// Exact matching preserves the registered mailbox spelling and IAM condition.
export function senderAddresses(app: App, profile: Sender) {
  const primary = app.from[profile],
    route = app.route;
  const extra = "aliases" in route ? route.aliases?.[profile] : undefined;
  return primary && extra ? [primary, ...extra] : undefined;
}
export function selectedSender(app: App, body: Submission) {
  const { sender: profile, senderAddress: choice } = body;
  const choices = senderAddresses(app, profile);
  if (choices) return choice && choices.includes(choice) ? choice : undefined;
  const primary = app.from[profile];
  return choice === undefined || choice === primary ? primary : undefined;
}
