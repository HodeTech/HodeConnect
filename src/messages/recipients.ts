import { isEmailValid } from "@hapi/address";
import { invalid, type Submission, type Recipient } from "./model.js";

export function recipients({ to }: Submission): Recipient[] {
  const { cc = [], bcc = [], ...primary } = to;
  return [primary, ...cc, ...bcc];
}
export function validateRecipients(body: Submission) {
  const list = recipients(body);
  const seen = new Set<string>();
  for (const item of list) {
    const address = item.address.toLowerCase();
    if (
      seen.has(address) ||
      !isEmailValid(item.address, { allowUnicode: false })
    )
      invalid("to");
    seen.add(address);
  }
}

// Each encrypted job needs the visible headers plus at most its own blind
// address. The row's scoped recipient tag identifies the envelope recipient.
export function deliveryBody(b: Submission, recipient: Recipient) {
  const { bcc, ...visible } = b.to;
  const { expectedScope: _scope, ...body } = b;
  return {
    ...body,
    to: bcc?.some((item) => item.address === recipient.address)
      ? { ...visible, bcc: [recipient] }
      : visible,
  };
}
