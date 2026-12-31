import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import {
  mkdtempSync,
  symlinkSync,
  realpathSync,
  readFileSync,
  rmSync,
  existsSync,
  statSync,
  mkdirSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { approve, saveApproval, distinct } from "./approve.mjs";
import { pin } from "./inventory.mjs";
import { publishFile } from "./output.mjs";
test("T127 signing has a final deadline, independent key and exclusive destination", async (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "hc-approval-")));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const dest = dir + "/approval.json",
    out = dir + "/out";
  mkdirSync(out, { mode: 0o700 });
  symlinkSync(out, dir + "/alias");
  assert.throws(() => distinct([dir + "/alias"]));
  assert.throws(() => distinct([dir, out]));
  const k = generateKeyPairSync("ed25519"),
    trust = { owner: pin(k.publicKey) };
  const bytes = () => k.privateKey.export({ type: "pkcs8", format: "pem" });
  const d = { issued: Date.now() - 1, until: Date.now() + 30000 };
  const inputs = dir + "/inputs";
  mkdirSync(inputs, { mode: 0o700 });
  if (!process.stdin.isTTY)
    await assert.rejects(approve(d, trust, "TEST", out, inputs, () => {}));
  const data = Buffer.from(bytes());
  await assert.rejects(saveApproval(data, d, { owner: "" }, dir, () => {}));
  assert.ok(data.every((x) => x === 0));
  let expired = false;
  await assert.rejects(
    saveApproval(
      Buffer.from(bytes()),
      d,
      trust,
      dir,
      () => {
        expired = true;
      },
      () => {
        if (expired) throw Error("expired");
      },
    ),
    /expired/,
  );
  assert.equal(existsSync(dest), false);
  await saveApproval(Buffer.from(bytes()), d, trust, dir, () => {});
  assert.equal(statSync(dest).mode & 0o777, 0o600);
  await assert.rejects(
    saveApproval(Buffer.from(bytes()), d, trust, dir, () => {}),
    { code: "EEXIST" },
  );
  symlinkSync(dest, out + "/state.tmp");
  publishFile(out + "/state", "new");
  assert.deepEqual(JSON.parse(readFileSync(dest)).decision, d);
});
