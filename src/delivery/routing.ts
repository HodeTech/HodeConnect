import { isEmailValid } from "@hapi/address";
import type { Recipient, Sender } from "../messages/model.js";
import type { App, SesRoute } from "../access/registry.js";

export const simulatorRecipients = Object.freeze(
  ["success", "bounce", "complaint", "ooto", "suppressionlist"].map(
    (name) => name + "@simulator.amazonses.com",
  ),
);
export const simulatorAddress = (address: string) =>
  simulatorRecipients.includes(address);

export const testMailbox = (address: string) =>
  address.length <= 254 &&
  !/[\s*?]/.test(address) &&
  !address.toLowerCase().endsWith("@simulator.amazonses.com") &&
  isEmailValid(address, { allowUnicode: false });

// No alias, domain suffix, display-name or wildcard matching.
export function allowedRecipient(route: SesRoute, address: string) {
  return route.type === "ses-simulator"
    ? simulatorAddress(address)
    : route.type === "ses-test" &&
        route.allowlist.includes(address) &&
        testMailbox(address);
}

export function allowedDelivery(app: App, sender: Sender, list: Recipient[]) {
  const { route } = app;
  if (
    list.length > 1 &&
    (!app.catalog || sender !== "alerts" || route.type === "ses-test")
  )
    return false;
  return (
    route.type === "sink" ||
    list.every(({ address }) => allowedRecipient(route, address))
  );
}
