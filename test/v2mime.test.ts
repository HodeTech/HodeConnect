import assert from "node:assert/strict";
import { test } from "node:test";
import type { RenderedMail } from "../contracts/provider.js";
import { digest, randomToken, type SesRoute } from "../src/access/registry.js";
import { SesTransport } from "../src/delivery/ses/send.js";
import { rawAlert } from "../src/delivery/ses/copies.js";
import { encodedBytes } from "../src/storage/accounting.js";

const zone = "notify." + digest(randomToken()).slice(0, 24) + ".com";
const box = (name: string) => ({ address: name + "@" + zone });
const route: SesRoute = {
  type: "ses-production",
  region: "eu-north-1",
  account: "100000000000",
  configurationSet: "synthetic",
  topic: "lab",
  queue: "lab",
  version: 1,
  from: { alerts: box("sender").address },
  support: box("support").address,
};
const visible = { to: box("first"), cc: [box("carbon")] };
const version2: NonNullable<RenderedMail["version2"]> = {
  transport: "alerts",
  parts: "both",
  extraTo: [box("second")],
  files: [],
};
const mail: RenderedMail = {
  from: { ...box("sender"), displayName: "Bilgi" },
  to: box("blind"),
  replyTo: box("support"),
  visible,
  attemptId: "att_synthetic",
  purpose: "transactional",
  tracking: "disabled",
  subject: "Türkçe 𐍈 中文 ".repeat(12),
  expiresAt: "2030-02-01T00:00:00Z",
  text: "\n{{name}}\r\nÇağrı",
  html: "<b>🎯</b>".repeat(18),
  version2,
};
const attachment = {
  name: "logo.png",
  type: "image/png",
  inline: true,
  id: "asset_synthetic",
  data: Buffer.from("synthetic".repeat(23)).toString("base64"),
};

test("M4e-06 | one SES envelope, explicit visible To/Cc and unchanged decoded MIME parts", async () => {
  let sent = 0;
  const transport = new SesTransport(route, async (cmd) => {
    sent++;
    assert.deepEqual(cmd.input.Destination, { ToAddresses: [mail.to.address] });
    assert.deepEqual(cmd.input.ReplyToAddresses, [route.support]);
    const raw = Buffer.from(cmd.input.Content!.Raw!.Data!).toString("ascii");
    assert(!raw.includes(mail.to.address));
    assert(!/^Bcc:/im.test(raw));
    assert(
      raw.includes(
        "To: " + visible.to.address + ",\r\n " + box("second").address,
      ),
    );
    assert(raw.includes("Cc: " + box("carbon").address));
    assert(raw.includes("Reply-To: " + route.support));
    const head = raw.split("Subject: ")[1]!.split("\r\nMIME-Version:")[0]!;
    assert.equal(
      head
        .split("\r\n ")
        .map((word) => Buffer.from(word.slice(10, -2), "base64").toString())
        .join(""),
      mail.subject,
    );
    const bodies = raw
      .split("--hc-alternative\r\n")
      .slice(1)
      .map((p) =>
        Buffer.from(
          p.split("\r\n\r\n")[1]!.split("\r\n--")[0]!,
          "base64",
        ).toString(),
      );
    assert.deepEqual(bodies, [mail.text, mail.html]);
    return { MessageId: "synthetic" };
  });
  const now = Date.parse("2029-02-01T00:00:00Z");
  const signal = new AbortController().signal;
  const result = await transport.sendOnce(mail, signal, now);
  assert.equal(result.outcome, "accepted");
  const { visible: _visible, ...individual } = mail;
  for (const change of [
    individual,
    { ...mail, from: box("different") },
    { ...mail, version2: { ...version2, files: [attachment] } },
    { ...mail, html: "" },
    {
      ...mail,
      version2: { ...version2, extraTo: [{ address: "reader@example.org" }] },
    },
  ]) {
    assert.deepEqual(await transport.sendOnce(change, signal, now), {
      outcome: "not_accepted",
      reason: "policy",
    });
  }
  assert.equal(sent, 1);
});

test("M4e-06 | local mixed MIME counts folded bytes, inline IDs and attachment data", () => {
  const sample = {
    ...mail,
    version2: {
      ...version2,
      files: [attachment, { ...attachment, inline: false, id: "asset_file" }],
    },
  };
  const raw = rawAlert(sample, visible);
  const text = raw.toString("ascii");
  assert.equal(encodedBytes(sample), 1024 + raw.length);
  assert(text.includes("Content-Type: multipart/mixed;"));
  assert(text.endsWith("--hc-mixed--\r\n"));
  assert(text.includes("Content-ID: <asset_synthetic>"));
  assert(!text.includes("asset_file"));
  assert.equal(text.replaceAll("\r\n", "").split(attachment.data).length, 3);
});
