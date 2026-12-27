import type { Mailbox, RenderedMail } from "../../../contracts/provider.js";

// SES receives a separate envelope destination. Only the explicitly visible
// mailboxes are rendered here, including when the envelope is a blind copy.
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
    "--hc-alternative",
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
  const v = mail.version2,
    files = v?.files ?? [];
  const to = [visible.to, ...(v?.extraTo ?? [])];
  return Buffer.from(
    [
      "From: " + mailbox(mail.from),
      ...(mail.replyTo ? ["Reply-To: " + mailbox(mail.replyTo)] : []),
      "To: " + to.map(mailbox).join(",\r\n "),
      ...(visible.cc.length
        ? ["Cc: " + visible.cc.map(mailbox).join(",\r\n ")]
        : []),
      ...(v?.unsubscribe
        ? [
            "List-Unsubscribe: <" + v.unsubscribe + ">",
            "List-Unsubscribe-Post: List-Unsubscribe=One-Click",
          ]
        : []),
      "Subject: " + words(mail.subject),
      "MIME-Version: 1.0",
      ...(files.length
        ? [
            'Content-Type: multipart/mixed; boundary="hc-mixed"',
            "",
            "--hc-mixed",
          ]
        : []),
      'Content-Type: multipart/alternative; boundary="hc-alternative"',
      "",
      ...(v?.parts === "html" ? [] : part("plain", mail.text)),
      ...(v?.parts === "text" ? [] : part("html", mail.html)),
      "--hc-alternative--",
      ...files.flatMap((f) => [
        "--hc-mixed",
        "Content-Type: " + f.type,
        "Content-Transfer-Encoding: base64",
        "Content-Disposition: " +
          (f.inline ? "inline" : "attachment") +
          '; filename="' +
          f.name +
          '"',
        ...(f.inline ? ["Content-ID: <" + f.id + ">"] : []),
        "",
        f.data.match(/.{1,76}/g)?.join("\r\n") ?? "",
      ]),
      ...(files.length ? ["--hc-mixed--"] : []),
      "",
    ].join("\r\n"),
  );
}
