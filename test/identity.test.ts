import { readFileSync } from "node:fs";
import { proposal } from "../src/access/proposal.js";
import { digest } from "../src/access/registry.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { customFetch, calculatePKCECodeChallenge } from "openid-client";
import { generateKeyPair, exportJWK, SignJWT } from "jose";
import { synchronize, reconcile } from "../src/staff/sync.js";
import { archive as exportArchive } from "../src/staff/archive.js";
import { verifyStaff } from "../src/staff/permissions.js";
import { CheckedService as Service } from "./staff-wire.js";
import { login } from "../src/staff/session.js";
import { provider, Identity } from "../src/staff/oidc.js";
import { Denied, ExpiredProbe } from "../src/staff/common.js";
import type { Work } from "../src/staff/work.js";
const scope = "hodetech/sample/backend/development";
const issuer = "https://login.test.example.org/realms/test",
  generation = randomUUID(),
  b = { issuer, generation, scopes: [scope] };
const people = ["admin", "backup", "approver", "guest", "ops", "direct"].map(
  (sub) => ({
    sub,
    label: sub,
    factor: 1,
    scopes: [scope],
  }),
);
const input = (sequence: number) => ({
  issuer,
  generation,
  people,
  sequence,
  reason: "SET-1",
  at: new Date(Date.now() - 1000).toISOString(),
});
const setup = [{ scope, admins: ["admin", "backup"], approver: "approver" }];
const now = () => Math.floor(Date.now() / 1000);
const reason = "OPS-10";
const req = (command: object, s: string | null = scope) => ({
  command,
  scope: s,
  operation: randomUUID(),
});
const fails = (status: number) => (e: unknown) =>
  e instanceof Denied && e.status === status;
async function authenticate(pool: Pool) {
  const config = provider(issuer, "panel", "disposable");
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const key = { ...(await exportJWK(publicKey)), kid: "test", alg: "RS256" };
  const target = "https://test.example.org/staff/v1/callback";
  const id = new Identity(pool, b, config, target);
  let nonce = "",
    challenge = "",
    audience = "panel",
    acr = "hc-webauthn";
  config[customFetch] = async (url, options) => {
    if (url.endsWith("/certs")) return Response.json({ keys: [key] });
    assert.ok(url.endsWith("/token"));
    const form = new URLSearchParams(String(options.body));
    assert.equal(
      await calculatePKCECodeChallenge(form.get("code_verifier")!),
      challenge,
    );
    assert.equal(form.get("redirect_uri"), target);
    const jwt = await new SignJWT({ nonce, acr, auth_time: now() })
      .setProtectedHeader({ alg: "RS256", kid: "test" })
      .setIssuer(issuer)
      .setAudience(audience)
      .setSubject("admin")
      .setIssuedAt()
      .setExpirationTime("2m")
      .sign(privateKey);
    return Response.json({
      id_token: jwt,
      access_token: "synthetic",
      token_type: "Bearer",
    });
  };
  async function flow(wrongState = false) {
    const { handle, url } = await id.start();
    nonce = url.searchParams.get("nonce")!;
    challenge = url.searchParams.get("code_challenge")!;
    const callback = new URL(target);
    callback.searchParams.set(
      "state",
      wrongState ? randomUUID() : url.searchParams.get("state")!,
    );
    callback.searchParams.set("code", randomUUID());
    return () => id.finish(callback, handle, "");
  }
  const first = await flow();
  const session = await first();
  const denials = async () =>
    (
      await pool.query(
        "select count(*)::int n from staff.event where action='login' and outcome='denied'",
      )
    ).rows[0].n;
  const before = await denials();
  await assert.rejects(first, fails(401));
  assert.equal(await denials(), before);
  await assert.rejects(await flow(true), fails(401));
  const wrongNonce = await flow();
  nonce = randomUUID();
  await assert.rejects(wrongNonce, fails(401));
  audience = "another";
  await assert.rejects(await flow(), fails(401));
  audience = "panel";
  // The database uses fixed UTC minute buckets. Retry the whole assertion
  // with a fresh peer only if the database actually crossed a boundary.
  const bucket = async () =>
    (
      await pool.query(
        "select floor(extract(epoch from clock_timestamp())/60) as n",
      )
    ).rows[0].n;
  for (const peer of ["single-peer", "next-minute-peer"]) {
    const beforeMinute = await bucket();
    for (let i = 0; i < 20; i++) await id.start(peer);
    const rejected = await id.start(peer).then(
      () => false,
      (error: unknown) => {
        assert.ok(fails(429)(error));
        return true;
      },
    );
    if (rejected) break;
    assert.equal(peer, "single-peer");
    assert.notEqual(await bucket(), beforeMinute);
  }
  assert.ok((await id.start("another-peer")).handle);
  acr = "low";
  await assert.rejects(await flow(), fails(401));
  return session;
}
test("M4c-03…05 directory lifecycle, signed OIDC, independent decisions and replicas", async (t) => {
  t.after(() => assert.deepEqual([...Service.failures], []));
  const pool = (name: string) =>
    new Pool({ connectionString: process.env[name], max: 20 });
  const p = pool("HC_PANEL_DB"),
    second = pool("HC_PANEL_DB"),
    sync = pool("HC_SYNC_DB"),
    archive = pool("HC_ARCHIVE_DB");
  t.after(async () => {
    await Promise.all([p, second, sync, archive].map((x) => x.end()));
  });
  await verifyStaff(p, "hc_panel");
  await verifyStaff(sync, "hc_sync");
  await verifyStaff(archive, "hc_archive");
  await assert.rejects(verifyStaff(p, "hc_sync"), /Staff grants/);
  await assert.rejects(p.query("update staff.install set locked=false"));
  await assert.rejects(p.query("delete from staff.event"));
  await assert.rejects(archive.query("select * from staff.person"));
  await synchronize(sync, b, {
    ...input(1),
    setup,
    creators: [
      {
        scope,
        sub: "admin",
        until: new Date(Date.now() + 3600000).toISOString(),
      },
    ],
  });
  await assert.rejects(synchronize(sync, b, { ...input(2), setup }));
  await assert.rejects(sync.query("update staff.install set readonly=false"));
  const fixture = pool("HC_DB");
  try {
    assert.equal(
      (await fixture.query("select readonly from staff.install")).rows[0]
        .readonly,
      true,
    );
    await fixture.query(
      "update staff.install set readonly=false where readonly",
    );
  } finally {
    await fixture.end();
  }
  for (const statement of [
    "insert into staff.member default values",
    "insert into staff.sessions default values",
    "update staff.member set role='admin'",
    "update staff.operation set actor=null",
    "select * from staff.challenge",
  ])
    await assert.rejects(sync.query(statement), { code: "42501" });
  await assert.rejects(
    sync.query("select staff.seed_member('test','test','test','admin')"),
    /Setup closed/,
  );
  await assert.rejects(p.query("update staff.operation set actor=null"), {
    code: "42501",
  });
  const admin = await authenticate(p);
  const open = (name: string) => login(p, b, name, now(), "");
  const approver = await open("approver");
  const reading = Promise.withResolvers<void>(),
    resume = Promise.withResolvers<void>();
  const attempts: string[] = [];
  const work = new Map([
    [
      scope,
      {
        studioAccess: async () => ({
          editing: false,
          designs: false,
          testing: false,
        }),
        async overview() {
          throw Error("report unavailable");
        },
        entitlements: async () => ({ live: [], rights: [] }),
        app: {
          ...JSON.parse(readFileSync("contracts/catalog/console.json", "utf8")),
          credentials: [{ scopes: ["messages.write"] }],
        },
        run: async (command: { action: string }) => {
          if (command.action === "find") {
            reading.resolve();
            await resume.promise;
            return {};
          }
          attempts.push("attempt");
          throw Error("uncertain");
        },
      } as unknown as Work,
    ],
  ]);
  const one = new Service(p, b, work),
    two = new Service(second, b, work);
  const read = async (token: string, command: object, service = one) =>
    (await service.execute(token, { scope, command })).body as any;
  // An authorization error on a second call does not disprove a commit.
  // Only downstream expiry after the original receipt lookup is definitive.
  const probe = req({
    action: "providerTest",
    slot: digest("slot"),
    revision: 0,
    confirm: scope,
    reason,
    expiresAt: "2020-01-01T00:00:00Z",
  });
  const errors = [new Error("unknown"), new Denied(403), new ExpiredProbe()];
  const probes = new Service(
    p,
    b,
    new Map([
      [
        scope,
        {
          ...work.get(scope),
          run: async () => {
            throw errors.shift();
          },
        } as unknown as Work,
      ],
    ]),
  );
  await assert.rejects(probes.execute(admin, probe), /unknown/);
  await assert.rejects(probes.execute(admin, probe), fails(403));
  assert.equal(
    (await read(admin, { action: "result", id: probe.operation })).state,
    "pending",
  );
  await assert.rejects(probes.execute(admin, probe), fails(422));
  assert.equal(
    (await read(admin, { action: "result", id: probe.operation })).state,
    "denied",
  );
  const dashboard = { action: "overview", days: 7 };
  await assert.rejects(read(approver, dashboard), fails(403));
  const unavailableSummary = await read(admin, dashboard);
  assert.deepEqual(unavailableSummary.apps, [{ scope, status: "unavailable" }]);
  const summary = {
    scope,
    restriction: "none",
    synthetic: true,
    profiles: 1,
    daily: [],
    lastApi: null,
    lastFeed: null,
  };
  const scopedReads = new Service(
    p,
    b,
    new Map([
      [
        scope,
        {
          app: { messaging: { senders: [] } },
          overview: async () => summary,
          run: async () => ({ items: [], more: false }),
        } as unknown as Work,
      ],
    ]),
  );
  assert.deepEqual((await read(admin, dashboard, scopedReads)).apps, [summary]);
  const trace = { action: "trace", recipient: "lookup@example.org", days: 7 };
  await assert.rejects(read(approver, trace, scopedReads), fails(403));
  assert.deepEqual(await read(admin, trace, scopedReads), {
    items: [],
    more: false,
  });
  const audit = (await read(admin, { action: "audit" })).items.find(
    (x: { action: string }) => x.action === "trace",
  );
  assert.deepEqual(audit.details, {
    generation,
    recipient: true,
    sender: false,
    days: 7,
    rows: 0,
  });
  assert.ok(!JSON.stringify(audit).includes(trace.recipient));
  // Seed both minute buckets so the test stays deterministic across a rollover.
  const person = (
    await p.query("select person from staff.sessions where token=$1", [
      digest(admin),
    ])
  ).rows[0].person;
  await p.query(
    `insert into staff.throttle(bucket,source,hits)
    select floor(extract(epoch from now())/60)+n,$1,30 from generate_series(0,1) n
    on conflict(bucket,source) do update set hits=30`,
    [digest("trace:" + person)],
  );
  await assert.rejects(read(admin, trace, scopedReads), fails(429));
  const events = await read(admin, { action: "audit" });
  const initialGrants = events.items.filter((row: { action: string }) =>
    row.action.startsWith("bootstrap_"),
  );
  assert.equal(initialGrants.length, 3);
  for (const row of initialGrants)
    assert.equal(row.details.generation, generation);
  const subject = "hodetech/sample/worker/development";
  const save = {
    action: "applicationSave",
    subject,
    confirm: subject,
    revision: 0,
    reason,
    submit: false,
    spec: {
      name: "Worker",
      purpose: "Alerts",
      backup: "Backup",
      team: "Team",
      keys: [],
      copies: false,
      grants: [],
      route: "sink",
      second: 1,
      day: 100,
      monthlyMicros: 1000000,
    },
  };
  const management = new Service(
    p,
    { ...b, onboarding: { second: 1, day: 100, monthlyMicros: 1000000 } },
    new Map(),
  );
  const empty = await read(admin, { action: "applicationStatus" }, management);
  assert.deepEqual(empty.inventory.grants, []);
  assert.deepEqual(empty.inventory.routes, ["ses-production"]);
  assert.equal(empty.create, true);
  await assert.rejects(
    management.execute(admin, { scope, command: { action: "controls" } }),
    fails(403),
  );
  const onboardingDraft = {
    ...save,
    spec: { ...save.spec, route: "ses-production" },
  };
  await assert.rejects(
    management.execute(
      admin,
      req({ ...onboardingDraft, subject: scope, confirm: scope }),
    ),
    fails(403),
  );
  for (const invalid of [
    { route: "sink" },
    { second: 2 },
    { day: 101 },
    { monthlyMicros: 1000001 },
    { keys: ["messages.write"] },
    { copies: true },
    { grants: ["unknown"] },
  ])
    await assert.rejects(
      management.execute(
        admin,
        req({
          ...onboardingDraft,
          spec: { ...onboardingDraft.spec, ...invalid },
        }),
      ),
      fails(422),
    );
  const packet = req(save);
  const backupToken = await open("backup");
  await assert.rejects(one.execute(backupToken, req(save)), fails(403));
  await assert.rejects(one.execute(approver, req(save)), fails(403));
  for (const other of [
    subject.replace("sample", "other"),
    subject.replace("development", "production"),
  ])
    await assert.rejects(
      one.execute(admin, req({ ...save, subject: other, confirm: other })),
      fails(403),
    );
  await assert.rejects(
    one.execute(
      admin,
      req({ ...save, spec: { ...save.spec, keys: ["messages.write"] } }),
    ),
    fails(422),
  );
  const pendingSubject = subject.replace(
    /\/[^/]+\/development$/,
    "/other-new/development",
  );
  const pendingDraft = {
    ...onboardingDraft,
    subject: pendingSubject,
    confirm: pendingSubject,
    submit: false,
  };
  const firstDraft = await one.execute(admin, packet);
  assert.deepEqual(await two.execute(admin, packet), firstDraft);
  await assert.rejects(two.execute(admin, req(save)), fails(409));
  assert.equal(
    (await read(backupToken, { action: "applicationStatus" })).items.length,
    0,
  );
  const finish = req({ ...save, revision: 1, submit: true });
  const results = await Promise.allSettled([
    one.execute(admin, finish),
    two.execute(admin, req(finish.command)),
  ]);
  assert.equal(results.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal(
    (await read(admin, { action: "applicationStatus" })).items[0].phase,
    "closed",
  );
  await assert.rejects(
    one.execute(
      admin,
      req({
        ...save,
        subject: scope,
        confirm: scope,
        spec: { ...save.spec, grants: ["foreign"] },
      }),
    ),
    fails(422),
  );
  // A new target is separately provisioned. Its administrator may revise the
  // closed application without exposing the new policy to its original creator.
  const installed = { ...b, scopes: [subject] };
  await p.query(
    "insert into staff.member(scope,person,role,status) select $1,id,'admin','active' from staff.person where subject='backup'",
    [subject],
  );
  const targetToken = await login(p, installed, "backup", now(), "");
  const { installedWork, switchRoute } = await import("./provider-fixture.js");
  const targetWork = installedWork(subject);
  const targetService = new Service(
    p,
    installed,
    new Map([[subject, targetWork]]),
  );
  const firstTarget = await targetService.execute(
    targetToken,
    req(
      { ...save, revision: 2, spec: { ...save.spec, name: "Installed" } },
      subject,
    ),
  );
  assert.equal((firstTarget.body as any).revision, 3);
  assert.equal(
    (await read(admin, { action: "applicationStatus" })).items.length,
    0,
  );
  await assert.rejects(
    one.execute(admin, req({ ...save, revision: 3 })),
    fails(409),
  );
  await assert.rejects(p.query("delete from staff.proposal"));
  await assert.rejects(p.query("update staff.proposal set spec='{}'"));
  assert.equal((await p.query("select * from staff.application")).rowCount, 0);
  await switchRoute(
    t,
    targetWork,
    generation,
    async (revision, spec, submit = true) => {
      const envelope = req({ ...save, revision, spec, submit }, subject);
      const result = await targetService.execute(targetToken, envelope);
      return {
        operation: envelope.operation,
        digest: (result.body as any).digest,
      };
    },
    () => exportArchive(archive, generation, async () => {}),
  );
  const missing = req({ action: "extend" });
  const lookup = { action: "result", id: missing.operation };
  await assert.rejects(read(admin, lookup), fails(404));
  assert.equal(
    (await read(admin, { ...lookup, closeMissing: true })).state,
    "denied",
  );
  await assert.rejects(one.execute(admin, missing), fails(409));
  const profile = { action: "profile" };
  const members = { action: "members", status: "all", search: "" };
  const list = await read(admin, members);
  const guest = list.items.find((x: any) => x.label === "guest").id;
  const op = list.items.find((x: any) => x.label === "ops").id;
  await assert.rejects(open("guest"), fails(401));
  await assert.rejects(read(approver, members), fails(403));
  const invite = async (target: string, role: string, revision = 0) => {
    const command = {
      action: "request",
      target,
      role,
      until: null,
      revision,
      reason,
    };
    const packet = req(command);
    const res = await one.execute(admin, packet);
    assert.deepEqual(await two.execute(admin, packet), res);
    await assert.rejects(
      two.execute(admin, {
        ...packet,
        command: { ...command, reason: "OPS-20" },
      }),
      fails(409),
    );
    const id = (res.body as any).id;
    const decision = req({
      action: "decide",
      target: id,
      revision: 1,
      reason,
      approve: true,
    });
    await assert.rejects(one.execute(admin, decision), fails(403));
    assert.equal((res.body as any).state, "approved");
    await assert.rejects(two.execute(approver, decision), fails(403));
    assert.equal(
      (await read(approver, { action: "approvals" })).items.length,
      0,
    );
    return req({ action: "accept", scope, target: id, revision: 1 }, null);
  };
  const direct = list.items.find((x: any) => x.label === "direct").id;
  const lapsed = await invite(direct, "finance");
  const oldSession = await open("direct");
  await p.query(
    "update staff.invitation set expires=now()-interval '1 second' where id=$1",
    [(lapsed.command as any).target],
  );
  await assert.rejects(one.execute(oldSession, lapsed), fails(401));
  await assert.rejects(open("direct"), fails(401));
  const firstOffer = await invite(direct, "finance");
  const decline = await one.execute(
    await open("direct"),
    req({ ...firstOffer.command, action: "decline" }, null),
  );
  assert.equal(decline.token, "");
  await assert.rejects(open("direct"), fails(401));
  const secondOffer = await invite(direct, "support");
  const invited = await open("direct");
  await two.execute(
    admin,
    req({
      action: "cancel",
      target: (secondOffer.command as any).target,
      revision: 1,
      reason,
    }),
  );
  await assert.rejects(one.execute(invited, secondOffer), fails(401));
  const until = new Date(Date.now() + 3600000).toISOString();
  const assign = {
    action: "assign",
    role: "support",
    target: direct,
    reason,
    until,
    revision: 0,
  };
  await assert.rejects(one.execute(approver, req(assign)), fails(403));
  await assert.rejects(
    one.execute(
      admin,
      req({
        ...assign,
        target: (await read(admin, profile)).person,
        revision: 1,
      }),
    ),
    fails(403),
  );
  await assert.rejects(
    one.execute(admin, req({ ...assign, until: new Date(0).toISOString() })),
    fails(422),
  );
  await one.execute(admin, req(assign));
  await assert.rejects(two.execute(admin, req(assign)), fails(412));
  const active = await open("direct");
  const changeRole = {
    action: "requestRole",
    target: direct,
    revision: 1,
    role: "finance",
    reason,
  };
  const initial = (await one.execute(active, req(changeRole))).body as any;
  assert.equal((await read(active, profile)).role, "support");
  await one.execute(
    active,
    req({ action: "withdraw", target: initial.id, revision: 1, reason }),
  );
  await assert.rejects(
    two.execute(
      admin,
      req({
        action: "decide",
        target: initial.id,
        revision: 1,
        reason,
        approve: true,
      }),
    ),
    fails(412),
  );
  const proposal = (await one.execute(active, req(changeRole))).body as any;
  await two.execute(
    admin,
    req({
      action: "decide",
      target: proposal.id,
      revision: 1,
      reason,
      approve: true,
    }),
  );
  await assert.rejects(read(active, profile), fails(401));
  const changed = await open("direct");
  const matches = await read(admin, {
    ...members,
    role: "finance",
    search: "direct",
  });
  assert.equal(matches.items.length, 1);
  assert.equal(matches.items[0].until_at.toISOString(), until);
  assert.equal((await read(changed, profile)).role, "finance");
  await one.execute(admin, req({ ...assign, revision: 2, role: "operations" }));
  await assert.rejects(read(changed, profile), fails(401));
  const rotated = await open("direct");
  await two.execute(rotated, req({ ...changeRole, revision: 3 }));
  await one.execute(
    admin,
    req({ action: "suspend", target: direct, revision: 3, reason }),
  );
  await assert.rejects(read(rotated, profile), fails(401));
  assert.equal((await read(approver, { action: "approvals" })).items.length, 0);
  const accept = await invite(guest, "support");
  const candidate = await open("guest"),
    other = await open("guest");
  await assert.rejects(
    one.execute(admin, { ...accept, operation: randomUUID(), scope }),
    fails(403),
  );
  const outcomes = await Promise.allSettled([
    one.execute(candidate, accept),
    two.execute(other, { ...accept, operation: randomUUID() }),
  ]);
  const wins = outcomes.filter((x) => x.status === "fulfilled");
  assert.equal(wins.length, 1);
  for (const old of [candidate, other])
    await assert.rejects(read(old, profile), fails(401));
  const session = wins[0]!.value.token!;
  assert.equal((await read(session, profile, two)).role, "support");
  await assert.rejects(
    one.execute(
      admin,
      req({
        action: "request",
        target: guest,
        revision: 1,
        reason,
        role: "support",
        until: null,
      }),
    ),
    fails(409),
  );
  const phone = await open("guest");
  await two.execute(
    session,
    req({ action: "close", target: (await read(phone, profile)).id }),
  );
  await assert.rejects(read(phone, profile), fails(401));
  const fresh = await open("guest");
  const delayed = read(
    fresh,
    { action: "find", id: "msg_0123456789abcdef" },
    two,
  );
  await reading.promise;
  await one.execute(
    admin,
    req({ action: "suspend", target: guest, revision: 1, reason }),
  );
  resume.resolve();
  await assert.rejects(delayed, fails(401));
  await assert.rejects(read(session, profile, two), fails(401));
  await assert.rejects(read(fresh, profile), fails(401));
  await assert.rejects(open("guest"), fails(401));
  const next = await invite(guest, "finance", 2);
  const member = (await one.execute(await open("guest"), next)).token!;
  assert.equal((await read(member, profile)).role, "finance");
  const elevated = await invite(op, "operations");
  const ops = (await one.execute(await open("ops"), elevated)).token!;
  const opsStatus = await read(ops, { action: "applicationStatus" });
  assert.equal(opsStatus.inventory.grants.length, 0);
  assert.equal(opsStatus.create, false);
  await assert.rejects(one.execute(ops, req(save)), fails(403));
  const change = {
    action: "requestRole",
    target: op,
    revision: 1,
    role: "finance",
    reason,
  };
  await assert.rejects(
    one.execute(ops, req({ ...change, role: "admin" })),
    fails(422),
  );
  await assert.rejects(
    one.execute(ops, req({ ...change, target: guest })),
    fails(403),
  );
  const ask = (await one.execute(ops, req(change))).body as any;
  assert.equal((await read(ops, profile)).roleRequest.id, ask.id);
  const decide = {
    action: "decide",
    target: ask.id,
    revision: 1,
    approve: false,
    reason,
  };
  await assert.rejects(one.execute(ops, req(decide)), fails(403));
  await two.execute(approver, req(decide));
  assert.equal((await read(ops, profile)).roleRequest, null);
  const pause = req({ action: "pause", revision: "0", confirm: scope, reason });
  await assert.rejects(one.execute(ops, pause), /uncertain/);
  const stop = req({ action: "stop", revision: "0", confirm: scope, reason });
  await assert.rejects(two.execute(ops, stop), /uncertain/);
  await assert.rejects(
    one.execute(ops, { ...stop, operation: randomUUID() }),
    fails(423),
  );
  assert.equal(
    (await read(ops, { action: "result", id: stop.operation })).state,
    "pending",
  );
  await reconcile(
    sync,
    { scope, generation },
    stop.operation,
    reason,
    "denied",
  );
  await assert.rejects(
    two.execute(ops, { ...pause, operation: randomUUID() }),
    fails(423),
  );
  assert.equal(
    (await read(ops, { action: "result", id: pause.operation })).state,
    "pending",
  );
  await assert.rejects(
    reconcile(
      sync,
      { scope, generation: randomUUID() },
      pause.operation,
      reason,
      "applied",
    ),
  );
  await reconcile(
    sync,
    { scope, generation },
    pause.operation,
    reason,
    "applied",
  );
  await assert.rejects(
    reconcile(sync, { scope, generation }, pause.operation, reason, "applied"),
  );
  assert.deepEqual((await two.execute(ops, pause)).body, { state: "applied" });
  assert.equal(attempts.length, 2);
  const provision = {
    senders: [
      { profile: "guest", address: "mail@example.org", class: "notification" },
    ],
    rights: ["messages.write"],
  };
  await assert.rejects(
    management.execute(
      admin,
      req({
        ...pendingDraft,
        spec: {
          ...pendingDraft.spec,
          apiVersion: 2,
          second: undefined,
          day: undefined,
          monthlyMicros: undefined,
          provision: {
            ...provision,
            senders: [...provision.senders, ...provision.senders],
          },
        },
      }),
    ),
    fails(422),
  );
  await management.execute(admin, req(pendingDraft));
  const closedSubject = pendingSubject.replace("/other-new/", "/closed-new/");
  await management.execute(
    admin,
    req({
      ...pendingDraft,
      subject: closedSubject,
      confirm: closedSubject,
      submit: true,
    }),
  );
  const newPeople = people.map((x) =>
    x.sub === "guest" ? { ...x, label: "New name" } : x,
  );
  await synchronize(sync, b, {
    ...input(2),
    people: newPeople,
    creators: [
      { scope, sub: "admin", until: new Date(0).toISOString() },
      {
        scope,
        sub: "backup",
        membership: 2,
        until: new Date(Date.now() + 60000).toISOString(),
      },
    ],
  });
  assert.equal(
    (await read(admin, { action: "applicationStatus" })).create,
    false,
  );
  assert.equal(
    (await read(backupToken, { action: "applicationStatus" })).create,
    false,
  );
  const remaining = await read(
    admin,
    { action: "applicationStatus" },
    management,
  );
  assert.equal(remaining.create, false);
  assert(
    remaining.items.some(
      (x: { scope: string; phase: string }) =>
        x.scope === closedSubject && x.phase === "closed",
    ),
  );
  assert(
    remaining.items.some((x: { scope: string }) => x.scope === pendingSubject),
  );
  assert.equal(
    (await read(backupToken, { action: "applicationStatus" }, management)).items
      .length,
    0,
  );
  await assert.rejects(
    management.execute(admin, req({ ...pendingDraft, revision: 1 })),
    fails(403),
  );
  await assert.rejects(one.execute(admin, packet), fails(403));
  assert.equal((await read(member, profile)).label, "New name");
  await synchronize(sync, b, {
    ...input(3),
    creators: [
      {
        scope,
        sub: "guest",
        until: new Date(Date.now() + 60000).toISOString(),
      },
    ],
    people: newPeople.filter((x) => x.sub !== "guest"),
  });
  await assert.rejects(read(member, profile, two), fails(401));
  await synchronize(sync, b, input(4));
  await assert.rejects(
    one.execute(
      admin,
      req({
        action: "request",
        target: guest,
        revision: 4,
        role: "editor",
        reason,
        until: null,
      }),
    ),
    fails(403),
  );
  const backup = await open("backup");
  await one.execute(backup, req({ ...assign, revision: 4, role: "admin" }));
  const temporaryAdmin = await open("direct");
  const pending = await invite(guest, "support", 4);
  await p.query(
    "update staff.member set until_at=now()-interval '1 second' where person=$1",
    [(await read(admin, profile)).person],
  );
  await assert.rejects(read(admin, profile), fails(401));
  const protectedAdmin = (await read(backup, profile)).person;
  for (const action of ["remove", "suspend", "assign"]) {
    const change = { action, target: protectedAdmin, revision: 1, reason };
    await assert.rejects(
      one.execute(
        temporaryAdmin,
        req(
          action === "assign"
            ? { ...change, role: "finance", until: null }
            : change,
        ),
      ),
      (e: unknown) => e instanceof Denied && e.field === "last",
    );
  }
  await one.execute(
    backup,
    req({ action: "remove", target: direct, revision: 5, reason }),
  );
  await assert.rejects(read(temporaryAdmin, profile), fails(401));
  await one.execute(
    backup,
    req({
      action: "request",
      target: (
        await sync.query("select id from staff.person where subject='admin'")
      ).rows[0].id,
      role: "admin",
      until: null,
      revision: 1,
      reason,
    }),
  );
  assert.equal(
    (
      await sync.query("select status from staff.invitation where id=$1", [
        (pending.command as any).target,
      ])
    ).rows[0].status,
    "cancelled",
  );
  await assert.rejects(open("guest"), fails(401));
  for (const column of ["touched", "ends"]) {
    const expiring = await open("backup");
    await p.query(
      "update staff.sessions set " +
        column +
        "=now()-interval '20 minutes' where token=$1",
      [digest(expiring)],
    );
    await assert.rejects(read(expiring, profile), fails(401));
  }
  await p.query(
    "update staff.sessions set authenticated=now()-interval '6 minutes'",
  );
  await assert.rejects(
    one.execute(
      backup,
      req({ action: "remove", target: op, revision: 1, reason }),
    ),
    fails(403),
  );
  await read(backup, profile);
  await synchronize(sync, b, {
    ...input(5),
    people: people.map((x) =>
      x.sub === "backup" ? { ...x, auth_stamp: digest("new-credential") } : x,
    ),
  });
  await assert.rejects(read(backup, profile), fails(401));
  await sync.query(
    "update staff.install set synced=now()-interval '61 seconds'",
  );
  await assert.rejects(read(approver, profile), fails(503));
  await assert.rejects(
    exportArchive(archive, randomUUID(), async () => {}),
    /Stale archive/,
  );
  const records = new Map<string, Buffer>();
  await assert.rejects(
    exportArchive(archive, generation, async () => {
      throw Error("offline");
    }),
  );
  await exportArchive(archive, generation, async (seq, data) => {
    records.set(seq, data);
  });
  const history = Array.from(records.values(), (r) => JSON.parse(r.toString()));
  assert.ok(
    history.some(
      (row) =>
        row.action === "request" &&
        row.details.role === "support" &&
        row.details.id === (accept.command as any).target,
    ),
  );
  assert.ok(history.every((row) => row.details.generation === generation));
  assert.ok(records.size > 10);
  assert.equal(
    (
      await exportArchive(archive, generation, async () => {
        throw Error();
      })
    ).records,
    0,
  );
  assert.ok(
    (await archive.query("select * from staff.event")).rows.length > 10,
  );
});

test("M4f-03 | selected grants cannot exceed the requested setup", () => {
  const spec = {
    name: "App",
    team: "Team",
    backup: "Backup",
    purpose: "Alerts",
    route: "ses-production",
    apiVersion: 2,
    grants: [],
    copies: false,
    provision: {
      senders: [
        {
          profile: "events",
          address: "mail@example.org",
          class: "notification",
        },
      ],
      rights: ["messages.read", "events.read"],
    },
  };
  assert(proposal.safeParse({ ...spec, keys: [] }).success);
  assert(proposal.safeParse({ ...spec, keys: ["messages.read"] }).success);
  assert(
    !proposal.safeParse({ ...spec, keys: ["messages.read", "messages.write"] })
      .success,
  );
  assert(
    proposal.safeParse({
      ...spec,
      provision: undefined,
      keys: ["messages.write"],
    }).success,
  );
});
