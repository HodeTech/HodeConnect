import { productionMailbox } from "./canary.js";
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

// Named mailbox routes always use exact matches. The sandbox console checks
// verified identities in the supervisor and in the temporary IAM grant.
export function allowedRecipient(route: SesRoute, address: string) {
  if (route.type === "ses-production")
    return address.length <= 254 && productionMailbox(address);
  if (route.type === "ses-sandbox") return testMailbox(address);
  if (route.type === "ses-canary")
    return productionMailbox(address) && route.allowlist.includes(address);
  return route.type === "ses-simulator"
    ? simulatorAddress(address)
    : route.type === "ses-test" &&
        route.allowlist.includes(address) &&
        testMailbox(address);
}

export function allowedDelivery(app: App, sender: Sender, list: Recipient[]) {
  const { route } = app;
  if (route.type === "ses-production" && !list.length) return false;
  if (route.type === "ses-canary")
    return (
      sender === "alerts" &&
      list.length === 1 &&
      allowedRecipient(route, list[0]!.address)
    );
  if (
    list.length > 1 &&
    (!app.catalog ||
      sender !== "alerts" ||
      route.type === "ses-test" ||
      route.type === "ses-sandbox")
  )
    return false;
  return (
    route.type === "sink" ||
    list.every(({ address }) => allowedRecipient(route, address))
  );
}
