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
    HC_EXPECTED_RIGHT: expectedRight,
  } = process.env;
  const [action, ...extra] = process.argv.slice(2);
  if (
    !origin ||
    !scope ||
    !file ||
    extra.length ||
    (action && action !== "--probe")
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
  if (action) {
    console.log(JSON.stringify(await mail.v2.probe()));
    return;
  }
  const {
    apiVersion,
    scope: confirmed,
    rights,
    policyRevision,
    content,
    credentialExpiresAt,
    copies,
    schedule,
    assets,
    validitySeconds,
    quota,
  } = await mail.v2.capabilities();
  if (
    (dir || expectedRight !== undefined) &&
    (rights.length !== 1 ||
      (expectedRight !== undefined && rights[0] !== expectedRight))
  )
    throw new Error("Expected a single workload right");
  if (Date.parse(credentialExpiresAt) <= Date.now())
    throw new Error("Expired credential");
  console.log(
    JSON.stringify(
      {
        apiVersion,
        scope: confirmed,
        rights,
        policyRevision,
        content,
        credentialExpiresAt,
        copies,
        schedule,
        assets,
        validitySeconds,
        quota,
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
      : "Bağlantı doğrulanamadı. Keşif için pnpm mail:check, panelden başlatılan denetim için pnpm mail:check --probe çalıştırın.",
  );
  process.exitCode = 1;
}
