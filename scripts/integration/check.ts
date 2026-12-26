// Read-only discovery for a product backend. Does not submit or poll the feed.
import { join } from "node:path";
import { protectedFile } from "../../src/access/tls.js";
import { createMailClient, MailError } from "./email.js";

async function check() {
  const {
    HC_MAIL_ORIGIN: origin,
    HC_EXPECTED_SCOPE: scope,
    HC_TOKEN_FILE: file,
    HC_MAIL_TLS_DIR: dir,
  } = process.env;
  const [profile, key, version, locale, contentId, ...extra] =
    process.argv.slice(2);
  const probe =
    (profile === "--probe" || profile === "--probe-v2") &&
    process.argv.length === 3;
  if (
    !origin ||
    !scope ||
    !file ||
    (!probe &&
      (!profile ||
        !key ||
        !version ||
        !/^[1-9]\d*$/.test(version) ||
        !locale ||
        extra.length))
  )
    throw new Error("Invalid connection check");
  const mail = createMailClient({
    origin,
    scope,
    token: protectedFile(file, 256).toString().trim(),
    ...(dir && {
      tls: {
        ca: protectedFile(join(dir, "ca.pem"), 65536, true),
        cert: protectedFile(join(dir, "client.pem"), 65536, true),
        key: protectedFile(join(dir, "client-key.pem")),
      },
    }),
  });
  if (probe) {
    console.log(
      JSON.stringify(
        await (profile === "--probe-v2" ? mail.v2.probe() : mail.probe()),
      ),
    );
    return;
  }
  const { scopes, credentialExpiresAt, limitPerMinute, recipientLimitPerHour } =
    await mail.capabilities();
  const expiration = Date.parse(credentialExpiresAt);
  if (
    !scopes.includes("messages.write") ||
    !Number.isFinite(expiration) ||
    expiration <= Date.now()
  )
    throw new Error("Invalid connection check");
  const entry = await mail.template(
    profile!,
    key!,
    Number(version),
    locale!,
    contentId,
  );
  console.log(
    JSON.stringify(
      {
        scope,
        profile,
        key,
        version: Number(version),
        locale,
        content: entry.content,
        schedule: entry.schedule,
        maxCopiesPerList: entry.maxCopiesPerList,
        required: entry.variables.required,
        limitPerMinute,
        recipientLimitPerHour,
        credentialExpiresAt,
      },
      null,
      2,
    ),
  );
}
try {
  await check();
} catch (error) {
  console.error(
    error instanceof MailError
      ? JSON.stringify({
          status: error.status,
          code: error.code,
          requestId: error.requestId,
          field: error.field,
          retryAfter: error.retryAfter,
          receipt: error.receipt,
        })
      : "Erişim veya şablon doğrulanamadı. Bağlantı ayarlarını ve etkin yayını denetleyin. Kullanım · pnpm mail:check profil anahtar sürüm dil [içerik-kimliği]",
  );
  process.exitCode = 1;
}
