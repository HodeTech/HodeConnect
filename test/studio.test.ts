import { test } from "node:test";
import assert from "node:assert/strict";
import type { Pool } from "pg";
import {
  digest,
  randomToken,
  registry,
  scope,
} from "../src/access/registry.js";
import { permitted, staffRole } from "../src/platform/plan.js";
import { proposal, validatePolicy } from "../src/staff/applications.js";
import { Work, command } from "../src/staff/work.js";

function studio() {
  const editor = randomToken(),
    trial = randomToken();
  const address = "notify@example.org";
  const app = registry([
    {
      organization: "lab",
      project: "product",
      app: "app",
      environment: "development",
      enabled: true,
      route: { type: "sink" },
      from: { alerts: address },
      messaging: {
        revision: 1,
        copies: true,
        managed: true,
        schedule: false,
        validitySeconds: 300,
        senders: [
          {
            profile: "status",
            transport: "alerts",
            class: "notification",
            address,
          },
        ],
      },
      credentials: [
        {
          apiVersion: 2,
          sha256: digest(editor),
          scopes: ["templates.manage"],
          expiresAt: "2090-01-01T00:00:00Z",
        },
        {
          apiVersion: 2,
          sha256: digest(trial),
          scopes: ["messages.write"],
          expiresAt: "2090-01-01T00:00:00Z",
        },
      ],
    },
  ])[0]!;
  const calls: string[] = [];
  const work = new Work(
    app,
    "",
    {} as Pool,
    {} as Pool,
    () => [],
    async (path, options) => {
      const headers = new Headers(options.headers);
      assert.equal(
        headers.get("authorization"),
        "Bearer " + (path.includes("template-library") ? editor : trial),
      );
      assert.equal(headers.get("x-hodeconnect-expected-scope"), scope(app));
      calls.push(path);
      return Response.json({ ok: true });
    },
    undefined,
    undefined,
    { editor, trial },
  );
  return { app, calls, work, trial };
}

test("M4e-07 | studio writes and synthetic tests require distinct scoped capabilities", async () => {
  const { work, calls, app } = studio();
  const s = scope(app);
  const op = {
    action: "publish",
    key: "ready",
    contractVersion: 1,
    revision: 1,
  };
  const change = { reason: "TEST-1", confirm: s };
  assert.equal(command.safeParse({ action: "designRead", op }).success, false);
  assert.equal(
    command.safeParse({
      action: "designWrite",
      op: { action: "list" },
      ...change,
    }).success,
    false,
  );
  const publish = command.parse({ action: "designWrite", op, ...change });
  const body = {
    to: [{ address: "test@example.org" }],
    content: { subject: "Sample", text: "Test" },
  };
  const send = command.parse({
    action: "trialSend",
    intent: crypto.randomUUID(),
    body,
    ...change,
  });
  for (const role of staffRole.options) {
    const eligible = role === "editor" || role === "admin";
    for (const c of [publish, send]) {
      assert.equal(permitted(role, c.action, s), eligible);
      if (!eligible)
        await assert.rejects(work.run(c, role, "actor"), { status: 403 });
    }
    assert.equal(
      permitted(role, "trialSend", "lab/product/app/production"),
      false,
    );
  }
  await assert.rejects(
    work.run(
      command.parse({ ...publish, confirm: "foreign" }),
      "admin",
      "actor",
    ),
    { status: 403 },
  );
  await assert.rejects(
    work.run(
      command.parse({
        action: "trial",
        body: { ...body, bcc: [{ address: "other@example.edu" }] },
      }),
      "editor",
    ),
    { status: 422 },
  );
  assert.deepEqual(calls, []);
  await work.run(publish, "editor", "actor");
  await work.run(send, "admin", "actor");
  assert.deepEqual(calls, ["/v2/template-library", "/v2/messages"]);
  app.credentials[1]!.sha256 = digest(randomToken());
  app.credentials[0]!.expiresAt = "2000-01-01T00:00:00Z";
  assert(!work.designing && !work.testing);
  await assert.rejects(work.run(send, "admin", "actor"), { status: 403 });
  assert.equal(calls.length, 2);
});

test("M4e-13 | a new application cannot inherit the anchor's copy permission", () => {
  const { app } = studio();
  const spec = proposal.parse({
    name: "Example",
    team: "Team",
    backup: "Other",
    purpose: "Notifications",
    apiVersion: 2,
    route: "sink",
    keys: [],
    grants: [],
    copies: true,
  });
  const access = { rights: [], live: [] };
  validatePolicy(app, spec, true, access);
  assert.throws(() => validatePolicy(app, spec, false, access), {
    status: 422,
    field: "copies",
  });
  validatePolicy(app, { ...spec, copies: false }, false, access);
});

import { trialAllowed } from "../src/staff/work.js";
test("trial requires a dedicated message writer on the same synthetic workload", async () => {
  const { app, trial, work } = studio();
  const workload = "b".repeat(64);
  const binding = { token: trial, workload };
  const enabled = { ...app, workload };
  assert.equal(trialAllowed(enabled, binding), true);
  assert.equal(
    trialAllowed({ ...enabled, environment: "staging" }, binding),
    false,
  );
  assert.equal(
    trialAllowed(enabled, { ...binding, token: randomToken() }),
    false,
  );
  assert.equal(
    trialAllowed(enabled, { ...binding, workload: "c".repeat(64) }),
    false,
  );
  await assert.rejects(
    work.run({ action: "report", finance: true, days: 1 }, "operations"),
    { status: 403 },
  );
});
