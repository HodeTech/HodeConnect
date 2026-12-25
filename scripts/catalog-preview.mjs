import { readFileSync, writeFileSync, mkdirSync, mkdtempSync } from "node:fs";
import { join, resolve } from "node:path";
import { registry, digest, randomToken } from "../dist/src/access/registry.js";
import { decode } from "../dist/src/shared/json.js";
import { render } from "../dist/src/messages/render.js";
import { submission } from "../dist/src/api/openapi.js";
import { published } from "../dist/src/messages/catalog.js";

if (process.argv.length === 3 && process.argv[2] === "--help") {
  console.log("Usage: node scripts/catalog-preview.mjs");
  process.exit(0);
}
if (process.argv.length !== 2)
  throw new Error("Usage: node scripts/catalog-preview.mjs");
const examples = decode(readFileSync("contracts/catalog/examples.json"));
examples.push(decode(readFileSync("contracts/catalog/console.json")));
const apps = registry(
  examples.map((profile) => ({
    ...profile,
    credentials: [
      {
        sha256: digest(randomToken()),
        expiresAt: "2030-01-01T00:00:00Z",
        scopes: ["messages.write"],
      },
    ],
  })),
);
mkdirSync(".local", { recursive: true, mode: 0o700 });
const output = mkdtempSync(resolve(".local/catalog-preview-"));
for (const app of apps) {
  if (app.route.type !== "sink" || app.environment !== "development")
    throw new Error("Synthetic previews only");
  for (const [sender, example] of Object.entries({
    accounts: "sign-in",
    alerts: "incident",
    billing: "renewal",
  })) {
    for (const lang of published(app.catalog, sender)) {
      const b = decode(readFileSync("contracts/examples/" + example + ".json"));
      b.template.locale = lang;
      const mail = render(app, submission(b), "preview");
      const prefix = join(
        output,
        [app.project, app.app, example, lang].join("-"),
      );
      writeFileSync(prefix + ".txt", mail.subject + "\n\n" + mail.text + "\n", {
        mode: 0o600,
      });
      writeFileSync(
        prefix + ".html",
        `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline'"><title>HodeConnect</title></head><body>${mail.html}</body></html>`,
        { mode: 0o600 },
      );
      console.log(
        app.project,
        example,
        lang,
        Buffer.byteLength(mail.html),
        "HTML bytes",
      );
    }
  }
}
console.log("Synthetic HTML and text previews", output);
