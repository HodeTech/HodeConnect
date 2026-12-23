import assert from "node:assert/strict";
import { once } from "node:events";
import { Pool } from "pg";
import type { Feedback, RenderedMail } from "../contracts/provider.js";
import { registry, type App } from "../src/access/registry.js";
import { Vault } from "../src/access/vault.js";
import { server } from "../src/api/http.js";
import { dispatch } from "../src/delivery/worker.js";
import { features } from "../src/delivery/features.js";
import { Store } from "../src/storage/store.js";

export type Exercise = { app: App; now: number } & (
  { mode: "admit" | "retry" | "send" } | { mode: "recover"; evidence: Feedback }
);

// Only the forked test harness has these barriers. The parent owns the simulated
// provider's receipt and can kill this process without waiting for a response.
function barrier(marker: object): Promise<never> {
  process.send!(marker);
  return new Promise(() => {});
}
class Interrupted extends Store {
  override async submit(...args: Parameters<Store["submit"]>) {
    const message = await super.submit(...args);
    return barrier({ admitted: message.id });
  }
}
const transport = {
  features,
  sendOnce(mail: RenderedMail) {
    return barrier({
      attemptId: mail.attemptId,
      receiptId: "sink-" + mail.attemptId,
    });
  },
  verifyAndNormalize() {
    return Promise.resolve({ outcome: "invalid" } as const);
  },
  reconcile() {
    return Promise.resolve({ outcome: "unsupported" } as const);
  },
};

process.once("disconnect", () => process.exit(1));
process.once("message", async (exercise: Exercise) => {
  const app = registry([exercise.app])[0]!;
  assert.equal(app.route.type, "sink");
  const pool = new Pool({ connectionString: process.env.HC_DB! });
  const vault = new Vault(Buffer.from(process.env.HC_MASTER!, "base64url"));
  const Model = exercise.mode === "admit" ? Interrupted : Store;
  const store = new Model(pool, vault, () => exercise.now);
  await store.ready(app);
  if (exercise.mode === "admit" || exercise.mode === "retry") {
    const api = server([app], store);
    api.listen(0, "127.0.0.1");
    await once(api, "listening");
    const address = api.address();
    assert(address && typeof address !== "string");
    process.send!({ port: address.port });
    return;
  }
  if (exercise.mode === "send") {
    await dispatch(store, app, transport);
    assert.fail("Expected one synthetic handoff");
  }
  if (exercise.mode === "recover") {
    assert(!(await dispatch(store, app, transport)));
    await store.sweep(app);
    assert(!(await dispatch(store, app, transport)));
    assert(await store.feedback(app, exercise.evidence));
    assert(await store.feedback(app, exercise.evidence));
    assert(!(await dispatch(store, app, transport)));
    process.send!({ reconciled: true });
  }
});
