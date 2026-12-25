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
  const { expectedScope, senderAddress, ...body } = b;
  // The queue reuses the public schema. Keep the choice inside the scoped
  // sender, never as a top-level client field or an unencrypted column.
  let sender: unknown = body.sender;
  if (senderAddress || expectedScope !== undefined) {
    const parts = expectedScope?.split("/");
    if (parts?.length !== 4 || parts.some((p) => !p)) invalid("sender");
    const [organization, project, application, environment] = parts;
    sender = {
      organization,
      project,
      application,
      environment,
      profile: b.sender,
      ...(senderAddress && { address: senderAddress }),
    };
  }
  return {
    ...body,
    sender,
    to: bcc?.some((item) => item.address === recipient.address)
      ? { ...visible, bcc: [recipient] }
      : visible,
  };
}
