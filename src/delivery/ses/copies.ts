import type { Mailbox, RenderedMail } from "../../../contracts/provider.js";

// Only for approved simulator alerts. Destination contains exactly one
// envelope mailbox. All recipients see the same To/Cc headers, never Bcc.
const words = (text: string) =>
  text
    .match(/.{1,10}/gsu)
    ?.map(
      (chunk) => "=?UTF-8?B?" + Buffer.from(chunk).toString("base64") + "?=",
    )
    .join("\r\n ") ?? "";
function mailbox(box: Mailbox) {
  return box.displayName
    ? words(box.displayName) + "\r\n <" + box.address + ">"
    : box.address;
}
function part(kind: "plain" | "html", text: string) {
  return [
    "--hm-alternative",
    "Content-Type: text/" + kind + "; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(text)
      .toString("base64")
      .match(/.{1,76}/g)
      ?.join("\r\n") ?? "",
  ];
}
export function rawAlert(
  mail: RenderedMail,
  visible: NonNullable<RenderedMail["visible"]>,
) {
  // The MIME boundary contains '-' which never occurs in the base64 body.
  return Buffer.from(
    [
      "From: " + mail.from.address,
      "To: " + mailbox(visible.to),
      ...(visible.cc.length
        ? ["Cc: " + visible.cc.map(mailbox).join(",\r\n ")]
        : []),
      "Subject: " + words(mail.subject),
      "MIME-Version: 1.0",
      'Content-Type: multipart/alternative; boundary="hm-alternative"',
      "",
      ...part("plain", mail.text),
      ...part("html", mail.html),
      "--hm-alternative--",
      "",
    ].join("\r\n"),
  );
}
