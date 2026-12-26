// Closed regression harness for the original staff UI. Cannot run on a supplied deployment.
import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { server } from "./http.js";
import { registry, scope } from "../../src/access/registry.js";
import { Vault } from "../../src/access/vault.js";
import { Store } from "../../src/storage/store.js";
import { dispatch } from "../../src/delivery/worker.js";
import { Sink } from "../../src/delivery/sink.js";
const [app] = registry(
  JSON.parse(readFileSync(process.env.HC_REGISTRY!, "utf8")),
);
if (
  !process.send ||
  !app ||
  app.route.type !== "sink" ||
  scope(app) !== "hodetech/sample/backend/development" ||
  new URL(process.env.HC_DB!).hostname !== "127.0.0.1"
)
  throw new Error("Expected ephemeral staff fixture");
const pool = new Pool({ connectionString: process.env.HC_DB });
const store = new Store(
  pool,
  new Vault(Buffer.from(process.env.HC_MASTER!, "base64url")),
);
await store.ready(app);
const http = server([app], store);
http.listen(3100, "127.0.0.1", () =>
  process.send?.({ event: "listening", port: 3100 }),
);
const sink = new Sink();
let busy = false;
setInterval(async () => {
  if (busy) return;
  busy = true;
  try {
    await dispatch(store, app, sink);
  } finally {
    busy = false;
  }
}, 100);
