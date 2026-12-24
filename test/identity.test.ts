import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { customFetch, calculatePKCECodeChallenge } from "openid-client";
import { generateKeyPair, exportJWK, SignJWT } from "jose";
import { synchronize, reconcile } from "../src/staff/sync.js";
import { archive as exportArchive } from "../src/staff/archive.js";
import { Service } from "../src/staff/service.js";
import { login } from "../src/staff/session.js";
import { provider, Identity } from "../src/staff/oidc.js";
import { Denied } from "../src/staff/common.js";
import type { Work } from "../src/staff/work.js";
const scope = "hodetech/sample/backend/development";
const issuer = "https://login.test.example.org/realms/test",
  generation = randomUUID(),
  b = { issuer, generation, scopes: [scope] };
const people = ["admin", "backup", "approver", "guest", "ops"].map((sub) => ({
  sub,
  label: sub,
  factor: 1,
  scopes: [scope],
}));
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
      .setAudience("panel")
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
  async function flow() {
    const { handle, url } = await id.start();
    nonce = url.searchParams.get("nonce")!;
    challenge = url.searchParams.get("code_challenge")!;
    const callback = new URL(target);
    callback.searchParams.set("state", url.searchParams.get("state")!);
    callback.searchParams.set("code", randomUUID());
    return () => id.finish(callback, handle, "");
  }
  const first = await flow();
  const session = await first();
  await assert.rejects(first, fails(401));
  acr = "low";
  await assert.rejects(await flow(), fails(401));
  return session;
}
test("M4c-03…05 directory lifecycle, signed OIDC, independent decisions and replicas", async (t) => {
  const pool = (name: string) =>
    new Pool({ connectionString: process.env[name], max: 20 });
  const p = pool("HC_PANEL_DB"),
    second = pool("HC_PANEL_DB"),
    sync = pool("HC_SYNC_DB"),
    archive = pool("HC_ARCHIVE_DB");
  t.after(async () => {
    await Promise.all([p, second, sync, archive].map((x) => x.end()));
  });
  await assert.rejects(p.query("update staff.install set locked=false"));
  await assert.rejects(p.query("delete from staff.event"));
  await assert.rejects(archive.query("select * from staff.person"));
  await synchronize(sync, b, { ...input(1), setup });
  await assert.rejects(synchronize(sync, b, { ...input(2), setup }));
  await assert.rejects(sync.query("update staff.install set readonly=false"));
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
    await two.execute(approver, decision);
    await assert.rejects(
      one.execute(approver, { ...decision, operation: randomUUID() }),
      fails(412),
    );
    return req({ action: "accept", scope, target: id, revision: 2 }, null);
  };
  const accept = await invite(guest, "support");
  const candidate = await open("guest"),
    other = await open("guest");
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
  const pause = req({ action: "pause", revision: "0", confirm: scope, reason });
  await assert.rejects(one.execute(ops, pause), /uncertain/);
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
  assert.equal(attempts.length, 1);
  const newPeople = people.map((x) =>
    x.sub === "guest" ? { ...x, label: "New name" } : x,
  );
  await synchronize(sync, b, { ...input(2), people: newPeople });
  assert.equal((await read(member, profile)).label, "New name");
  await synchronize(sync, b, {
    ...input(3),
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
  const pending = await invite(guest, "support", 4);
  await sync.query(
    "update staff.member set until_at=now()-interval '1 second' where person=$1",
    [(await read(admin, profile)).person],
  );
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
  await sync.query(
    "update staff.sessions set authenticated=now()-interval '6 minutes'",
  );
  await assert.rejects(
    one.execute(
      backup,
      req({ action: "remove", target: op, revision: 1, reason }),
    ),
    fails(403),
  );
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
