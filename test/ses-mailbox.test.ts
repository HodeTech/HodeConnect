import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { SESv2ServiceException } from "@aws-sdk/client-sesv2";
import { settlement } from "../src/messages/transitions.js";
import { dispatch } from "../src/delivery/worker.js";
import { SesTransport } from "../src/delivery/ses/send.js";
import { registry } from "../src/access/registry.js";
import { allowedRecipient } from "../src/delivery/routing.js";
import { verifySesStartup, sesProfile } from "../src/delivery/ses/profile.js";
import { evidenceRoute, leaseRoute, render } from "../src/messages/render.js";
import { plan, testProfile } from "../scripts/ses/plan.js";
import { normalize, queueUrl } from "../src/delivery/ses/events.js";
import { guardedPoll, poller } from "../src/delivery/ses/poller.js";
import { intakeHeartbeat } from "../src/storage/gate.js";
import { gate, intake, services, vault } from "./private-fixture.js";
import { address, lab, event, matrix } from "./ses-fixture.js";

test("M3-02 | private test profiles opt in independently and never echo recipients", () => {
  const { app, r, dossier } = lab("mailbox");
  assert(r.type === "ses-test");
  const profile = dossier.target.application;
  const pin = testProfile(profile);
  assert.equal(pin.profile, sesProfile(app));
  assert.equal(pin.authorized, false);
  assert.throws(() => plan(dossier.target));
  const env = {
    HC_PRIVATE: "yes",
    HC_ALLOW_SES_TEST: "yes",
    HC_SES_PROFILES: pin.profile,
  };
  for (const mode of ["api", "worker", "intake"]) {
    verifySesStartup([app], mode, env);
    assert.throws(() =>
      verifySesStartup([app], mode, { ...env, HC_PRIVATE: "no" }),
    );
    assert.throws(() =>
      verifySesStartup([app], mode, {
        ...env,
        HC_ALLOW_SES_TEST: "no",
        HC_ALLOW_SIMULATOR: "yes",
      }),
    );
  }
  assert.throws(() => verifySesStartup([app], "all", env));
  const second = lab("matrix").app;
  for (const mode of ["intake", "worker"])
    assert.throws(
      () =>
        verifySesStartup([second, second], mode, {
          ...env,
          HC_ALLOW_SIMULATOR: "yes",
        }),
      /SES route not authorized/,
    );
  const restored = structuredClone(app);
  restored.catalog!.generation++;
  assert.notEqual(leaseRoute(restored), leaseRoute(app));
  assert.equal(evidenceRoute(restored), evidenceRoute(app));
  const combined = {
    ...env,
    HC_ALLOW_SIMULATOR: "yes",
    HC_SES_PROFILES: pin.profile + "," + sesProfile(second),
  };
  verifySesStartup([app, second], "api", combined);
  for (const mode of ["worker", "intake"])
    assert.throws(() => verifySesStartup([app, second], mode, combined));
  assert.throws(() =>
    verifySesStartup([app], "api", { ...env, HC_SES_PROFILES: undefined }),
  );
  assert.throws(() =>
    registry([{ ...app, environment: "development", catalog: undefined }]),
  );
  assert.throws(() =>
    registry([{ ...app, route: { ...r, type: "ses-simulator" } }]),
  );
  assert.throws(() =>
    registry([{ ...app, route: { type: "sink", allowlist: r.allowlist } }]),
  );
  const cli = (input: unknown) =>
    spawnSync(process.execPath, ["dist/scripts/ses/cli.js", "test-profile"], {
      encoding: "utf8",
      input: JSON.stringify(input),
    });
  const ok = cli(profile);
  assert.equal(ok.status, 0);
  assert.deepEqual(JSON.parse(ok.stdout), pin);
  assert(!ok.stdout.includes("tester"));
  for (const allowlist of [
    undefined,
    [],
    ["*"],
    ["*@example.org"],
    ["tester@example.org\n"],
    ["Tester <tester@example.org>"],
    ["tester@example.org,other@example.org"],
    [address("success")],
    ["tester@example.org", "tester@example.org"],
    Array.from({ length: 11 }, (_, i) => i + "@example.org"),
  ]) {
    assert.throws(() => registry([{ ...app, route: { ...r, allowlist } }]));
  }
  const copies = structuredClone(profile);
  copies.catalog!.products[0]!.allowCopies = true;
  assert.throws(() => testProfile(copies));
  assert.throws(() => registry([{ ...copies, credentials: app.credentials }]));
  const login = structuredClone(profile);
  login.from = { accounts: profile.from.alerts! };
  for (const product of login.catalog!.products) {
    product.sender = "accounts";
    product.key = "sign-in-code";
    for (const copy of Object.values(product.copy)) copy.body = "Code {{code}}";
  }
  const mixed = structuredClone(profile);
  mixed.from.accounts = login.from.accounts!;
  mixed.catalog!.products.push({
    ...login.catalog!.products[0]!,
    revision: "login",
  });
  mixed.catalog!.grants.push({
    ...login.catalog!.grants[0]!,
    template: "login",
  });
  const split = structuredClone(profile);
  const active = split.catalog!.grants[0]!;
  active.locales = ["tr-TR"];
  split.catalog!.grants[1]!.state = "active";
  split.catalog!.grants[1]!.locales = ["en-US"];
  for (const invalid of [login, mixed, split]) {
    const [entry] = registry([{ ...invalid, credentials: app.credentials }]);
    assert.throws(() => sesProfile(entry!), /Incomplete SES profile/);
    assert.equal(cli(invalid).status, 1);
  }
  const unsupported = { ...profile, route: { ...r, region: "cn-north-1" } };
  assert.throws(() =>
    registry([{ ...unsupported, credentials: app.credentials }]),
  );
  assert.equal(cli(unsupported).status, 1);
  const bad = cli({
    ...profile,
    route: { ...r, allowlist: ["tester@example.org\n"] },
  });
  assert.equal(bad.status, 1);
  assert(!(bad.stderr + bad.stdout).includes("tester"));
  assert(!allowedRecipient(lab("matrix").r, "tester@example.org"));
  const changed = structuredClone(app);
  assert(changed.route.type === "ses-test");
  changed.route.allowlist = ["other@example.org"];
  assert.throws(() => verifySesStartup([changed], "worker", env));
  assert.notEqual(leaseRoute(app), leaseRoute(changed));
  assert.equal(evidenceRoute(app), evidenceRoute(changed));
});

test("M3-03 | mTLS to SES capture and queue, exact address, revocation and late feedback", async (t) => {
  const { app, r, calls, queue, provider, s, post, deny, get, ledger } =
    await matrix(t, "mailbox");
  assert(r.type === "ses-test");
  await gate(app);
  await s.cycle();
  for (const denied of [
    "Tester@example.org",
    "tester+extra@example.org",
    "tester@example.org.attacker.com",
    "other@example.org",
    address("success"),
  ]) {
    s.body.to.address = denied;
    await deny();
    const mail = render(app, s.body, "att_" + "a".repeat(24));
    assert.deepEqual(
      await provider.sendOnce(mail, new AbortController().signal),
      { outcome: "not_accepted", reason: "policy" },
    );
  }
  assert.equal(calls.length, 0);
  s.body.to.address = "tester@example.org";
  const refused = await post();
  const deniedPort = new SesTransport(r, async () => {
    throw new SESv2ServiceException({
      name: "AccessDeniedException",
      $fault: "client",
      $metadata: { httpStatusCode: 403, attempts: 1, requestId: "fixture" },
      message: "tester@example.org",
    });
  });
  const logs: unknown[][] = [];
  const capture = t.mock.method(console, "error", (...args: unknown[]) =>
    logs.push(args),
  );
  try {
    assert(await dispatch(s.send, app, deniedPort));
    assert.equal((await get(refused.id)).state, "failed");
    assert.deepEqual(await ledger(refused.id), [{ outcome: "release" }]);
    assert.equal(await dispatch(s.send, app, deniedPort), false);
    assert.deepEqual(logs, [
      ["SES mailbox handoff denied", "403 AccessDeniedException"],
    ]);
  } finally {
    capture.mock.restore();
  }
  const sent = await post();
  assert(await s.dispatch());
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0]!.input.Destination, {
    ToAddresses: ["tester@example.org"],
  });
  const queued = await post();
  const next = structuredClone(app);
  assert(next.route.type === "ses-test");
  next.route.allowlist = ["other@example.org"];
  next.catalog!.generation++;
  const newer = services(next, vault, 2);
  await newer.write.ready(next);
  await assert.rejects(s.dispatch());
  await gate(next, 2);
  const replacementRoute = next.route;
  const replacement = guardedPoll(
    poller(
      newer.inbox,
      next,
      next.route,
      {
        async verifyAndNormalize(input) {
          return normalize(replacementRoute, input);
        },
      },
      undefined,
      queue,
    ),
    new AbortController().signal,
    (ok) => intakeHeartbeat(intake, next, 2, ok),
  );
  await replacement();
  for (const to of ["other@example.org", "tester@example.org"]) {
    const proof = normalize(next.route, {
      transport: "queue",
      queueRef: queueUrl(next.route),
      raw: Buffer.from(event(r, calls[0]!, "Send", { destination: [to] })),
    });
    assert(proof.outcome === "verified");
    assert.equal(
      await newer.inbox.feedback(next, proof.events[0]!),
      to === "tester@example.org",
    );
  }
  queue.push(event(r, calls[0]!, "Delivery"));
  await replacement();
  assert.equal(queue.pending.length, 0);
  assert.equal((await get(sent.id)).state, "delivered");
  // The old job was never claimed while its recipient was absent.
  const restored = structuredClone(app);
  restored.catalog!.generation += 2;
  const latest = services(restored, vault, 3);
  await latest.write.ready(restored);
  await gate(restored, 3);
  await intakeHeartbeat(intake, restored, 3, true);
  assert(!(await latest.send.claim(restored)));
  assert.equal(
    (await latest.write.get(latest.caller, queued.id)).state,
    "failed",
  );
  latest.body.to.address = "tester@example.org";
  await latest.post();
  assert(await latest.send.claim(restored));
  assert.equal(calls.length, 1);
});

test("M3-03 | sandbox denial hints contain only fixed labels for matching resources", async (t) => {
  const { app, r } = lab("mailbox");
  const { body } = services(app);
  body.to.address = "tester@example.org";
  const mail = render(app, body, "att_" + "a".repeat(24));
  const logs: unknown[][] = [];
  t.mock.method(console, "error", (...args: unknown[]) => logs.push(args));
  const arn = "arn:aws:ses:" + r.region + ":" + r.account + ":";
  const sender = arn + "identity/" + mail.from.address;
  const recipient = arn + "identity/" + mail.to.address;
  for (const [text, hint] of [
    [
      "is not authorized to perform ses:ApplyTrackingConfigurationOverrides",
      " tracking-override",
    ],
    [
      "on resource: " +
        recipient +
        " because no session policy allows ses:SendEmail",
      " recipient-identity session-policy",
    ],
    [
      "on resource '" +
        sender +
        "' because no identity-based policy allows ses:SendEmail",
      " sender-identity identity-policy",
    ],
    [
      "is not authorized to perform `ses:SendEmail' on resource `" +
        recipient +
        "'",
      " recipient-identity",
    ],
    ["on resource `" + sender + "`", " sender-identity"],
    ["on resource `" + sender + ".other'", ""],
    [
      "on resource: " +
        arn +
        "configuration-set/" +
        r.configurationSet +
        " with an explicit deny in a policy",
      " configuration-set explicit-deny",
    ],
    [
      "on resource: " + arn + "identity/example.org",
      mail.from.address.endsWith("@example.org")
        ? " shared-identity"
        : " recipient-identity",
    ],
    ["on resource: " + recipient + ".other", ""],
    [
      "on resource: arn:aws:ses:us-east-2:000000000000:identity/" +
        mail.to.address,
      "",
    ],
    [sender, ""],
  ] as const) {
    const transport = new SesTransport(
      { ...r, type: "ses-sandbox" },
      async () => {
        throw new SESv2ServiceException({
          name: "AccessDeniedException",
          $fault: "client",
          $metadata: { httpStatusCode: 403, attempts: 1, requestId: "fixture" },
          message: "User: private " + text + "\n" + body.to.address,
        });
      },
    );
    assert.deepEqual(
      await transport.sendOnce(mail, new AbortController().signal),
      { outcome: "not_accepted", reason: "permission" },
    );
    assert.deepEqual(logs.splice(0), [
      ["SES mailbox handoff denied", "403 AccessDeniedException" + hint],
    ]);
  }
});

test("M3-03 | unclear handoff remains unknown with bounded diagnostics and no retry", async (t) => {
  const { app, r } = lab("mailbox");
  const { body } = services(app);
  body.to.address = "tester@example.org";
  const mail = render(app, body, "att_" + "a".repeat(24));
  const logs: unknown[][] = [];
  t.mock.method(console, "error", (...args: unknown[]) => logs.push(args));
  const service = (name: string, status?: number, attempts?: number) =>
    new SESv2ServiceException({
      name,
      $metadata: {
        ...(status !== undefined && { httpStatusCode: status }),
        ...(attempts !== undefined && { attempts }),
        requestId: mail.attemptId,
      },
      $fault: "client",
      message: body.to.address,
    });
  let attempts = 0;
  const denied = new SesTransport(r, async () => {
    attempts++;
    throw service("AccessDeniedException", 403, 1);
  });
  const result = await denied.sendOnce(mail, new AbortController().signal);
  assert.deepEqual(result, { outcome: "not_accepted", reason: "permission" });
  assert.equal(attempts, 1);
  assert.deepEqual(logs.splice(0), [
    ["SES mailbox handoff denied", "403 AccessDeniedException"],
  ]);
  const deadline = new Date(mail.expiresAt);
  const start = Math.floor(Date.now() / 1000) * 1000;
  const { horizonSeconds } = await import("../src/messaging/settings.js");
  for (const [header, seconds] of [
    [" 17 ", 17],
    [new Date(start + 300000).toUTCString(), 300],
    [new Date(start - 10000).toUTCString(), 0],
    ["-1", undefined],
    ["invalid", undefined],
    ["999999999999", horizonSeconds],
    [
      new Date(start + (horizonSeconds + 1) * 1000).toUTCString(),
      horizonSeconds,
    ],
  ] as const) {
    const adapter = new SesTransport(r, async () => {
      throw Object.assign(service("TooManyRequestsException", 429, 1), {
        $response: { headers: { "Retry-After": header } },
      });
    });
    const refusal = await adapter.sendOnce(
      mail,
      new AbortController().signal,
      start,
    );
    assert.ok(
      refusal.outcome === "not_accepted" && refusal.reason === "throttled",
    );
    assert.equal(refusal.retryAfterSeconds, seconds);
    const due = new Date(start + Math.max(1, seconds ?? 0) * 1000);
    assert.deepEqual(
      settlement(
        "dispatching",
        refusal,
        new Date(start),
        new Date(start + horizonSeconds * 1000),
        1,
        3,
        0,
      ),
      seconds === horizonSeconds
        ? { state: "failed" }
        : { state: "retry_wait", due },
    );
    if (!seconds) continue;
    const now = new Date(+deadline - 10000);
    assert.deepEqual(
      settlement("dispatching", refusal, now, deadline, 1, 3, 0),
      { state: "failed" },
    );
    assert.deepEqual(
      settlement(
        "dispatching",
        refusal,
        new Date(+deadline - 600000),
        deadline,
        3,
        3,
        0,
      ),
      { state: "failed" },
    );
  }
  assert.deepEqual(
    settlement("dispatching", result, deadline, deadline, 1, 3, 0),
    { state: "expired" },
  );
  for (const [name, status] of [
    ["ExpiredTokenException", 403],
    ["InvalidSignatureException", 403],
    ["UnrecognizedClientException", 403],
    ["TooManyRequestsException", 429],
    ["MessageRejected", 400],
    ["BadRequestException", 400],
    ["NotFoundException", 404],
    ["SendingPausedException", 400],
    ["MailFromDomainNotVerifiedException", 400],
    ["AccountSuspendedException", 400],
    ["LimitExceededException", 400],
  ] as const) {
    for (const count of [1, 2, undefined]) {
      const provider = new SesTransport(r, async (cmd) => {
        assert.deepEqual(cmd.input.Destination, {
          ToAddresses: [mail.to.address],
        });
        throw service(name, status, count);
      });
      const rejected = await provider.sendOnce(
        { ...mail, to: { ...mail.to, displayName: "Çağrı" } },
        new AbortController().signal,
      );
      if (count === 1) {
        assert.deepEqual(rejected, {
          outcome: "not_accepted",
          reason:
            status === 403
              ? "permission"
              : status === 429
                ? "throttled"
                : "policy",
        });
        if (status === 429)
          assert.equal(
            settlement(
              "dispatching",
              rejected,
              new Date(+deadline - 60000),
              deadline,
              1,
              3,
              0,
            )?.state,
            "retry_wait",
          );
      } else assert.equal(rejected.outcome, "unknown");
    }
  }
  logs.length = 0;
  const missing = service("AccessDeniedException", 403, 1);
  delete missing.$metadata.requestId;
  const empty = service("AccessDeniedException", 403, 1);
  empty.$metadata.requestId = "";
  for (const [cause, expected] of [
    [missing, "403 AccessDeniedException"],
    [empty, "403 AccessDeniedException"],
    [service("AccessDeniedException", 403), "403 AccessDeniedException"],
    [service("AccessDeniedException", 403, 2), "403 AccessDeniedException"],
    [service("AccessDeniedException", 500, 1), "500 AccessDeniedException"],
    [
      service("UnrecognizedClientException", 403, 2),
      "403 UnrecognizedClientException",
    ],
    [service(body.to.address, 500), "500 other_service_error"],
    [service("BadRequestException", 999), "no_status BadRequestException"],
    [service("AccessDenied"), "no_status AccessDenied"],
    [new Error(body.to.address), "client_or_transport"],
    [null, "missing_receipt"],
  ] as const) {
    let calls = 0;
    const transport = new SesTransport(r, async () => {
      calls++;
      if (cause) throw cause;
      return {};
    });
    assert.deepEqual(
      await transport.sendOnce(mail, new AbortController().signal),
      { outcome: "unknown", reason: "ambiguous_response" },
    );
    assert.equal(calls, 1);
    assert.deepEqual(logs.splice(0), [
      ["SES mailbox handoff unknown", expected],
    ]);
  }
  const failure = async () => {
    throw new Error(body.to.address);
  };
  const named = new SesTransport(r, failure);
  assert.deepEqual(await named.sendOnce(mail, AbortSignal.abort()), {
    outcome: "unknown",
    reason: "timeout",
  });
  assert.deepEqual(logs.splice(0), [
    ["SES mailbox handoff unknown", "aborted"],
  ]);
  const simulator = new SesTransport(lab("matrix").r, failure);
  assert.deepEqual(
    await simulator.sendOnce(
      { ...mail, to: { address: address("success") } },
      new AbortController().signal,
    ),
    { outcome: "unknown", reason: "ambiguous_response" },
  );
  assert.deepEqual(logs, []);
});
