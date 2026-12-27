import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { fingerprint } from "../src/platform/plan.js";
import {
  credentialFingerprint,
  keycloakSnapshot,
} from "../src/staff/keycloak.js";

const issuer = "https://login.example.org/realms/staff";
const generation = randomUUID();
const scope = "owner/sample/team/production";
const plan = { issuer, generation, scopes: [scope], client: "panel" };
const user = {
  id: randomUUID(),
  enabled: true,
  requiredActions: [],
  notBefore: 0,
};
const keys = [
  { type: "webauthn", id: "one" },
  { type: "webauthn-passwordless", id: "two" },
];
const person = { sub: user.id, label: "Operator", scopes: [scope], factor: 1 };
const member = {
  ...person,
  notBefore: 0,
  credentials: fingerprint(keys.map(fingerprint).sort()),
};
const roster = {
  issuer,
  generation,
  client: "directory",
  reason: "DIR-1",
  people: [member],
};
function source(
  identity: unknown = user,
  factors: unknown = keys,
): typeof fetch {
  return async (url, options) => {
    assert.equal(options?.redirect, "error");
    assert.equal(options.cache, "no-store");
    assert.ok(options.signal);
    if (url === issuer + "/protocol/openid-connect/token") {
      assert.equal(options.method, "POST");
      assert.ok(options.body instanceof URLSearchParams);
      assert.equal(options.body.get("grant_type"), "client_credentials");
      assert.equal(options.body.get("scope"), "kc-admin-api");
      assert.equal(options.body.get("client_id"), roster.client);
      assert.equal(options.body.get("client_secret"), "fixture");
      return Response.json({
        token_type: "Bearer",
        access_token: "test.value",
      });
    }
    const endpoint =
      "https://login.example.org/admin/realms/staff/users/" + user.id;
    assert.equal(
      new Headers(options.headers).get("authorization"),
      "Bearer test.value",
    );
    if (url === endpoint) return Response.json(identity);
    assert.equal(url, endpoint + "/credentials");
    return Response.json(factors);
  };
}
test("M4d-13 | Keycloak only confirms approved subjects, passkeys and scope", async () => {
  assert.equal(credentialFingerprint(keys), member.credentials);
  assert.equal(credentialFingerprint([...keys, ...keys]), null);
  const setup = [{ scope, admins: [person.sub] }];
  const start = Date.now();
  const result = await keycloakSnapshot(
    plan,
    { ...roster, setup },
    "fixture",
    source(
      { ...user, roles: ["admin"], username: "different" },
      [...keys].reverse().map((k) => ({ ...k, userLabel: "changed" })),
    ),
  );
  assert.deepEqual(result.people, [
    {
      ...person,
      auth_stamp: fingerprint({
        credentials: member.credentials,
        notBefore: 0,
      }),
    },
  ]);
  assert.equal(result.issuer, issuer);
  assert.equal(result.generation, generation);
  assert.equal(Date.parse(result.at), result.sequence);
  assert.ok(result.sequence >= start && result.sequence <= Date.now());
  assert.deepEqual(result.creators, []);
  assert.deepEqual(result.setup, setup);
  assert.equal(
    (await keycloakSnapshot(plan, roster, "fixture", source())).setup,
    undefined,
  );
});
test("M4d-13 | disabled accounts, pending actions and changed authenticators lose eligibility", async () => {
  for (const identity of [
    { ...user, enabled: false },
    { ...user, requiredActions: ["UPDATE_PASSWORD"] },
    { ...user, notBefore: 1 },
  ]) {
    const result = await keycloakSnapshot(
      plan,
      roster,
      "fixture",
      source(identity),
    );
    assert.deepEqual(result.people, []);
  }
  for (const factors of [
    [],
    keys.slice(1),
    [...keys, { type: "webauthn", id: "new" }],
  ]) {
    const result = await keycloakSnapshot(
      plan,
      roster,
      "fixture",
      source(user, factors),
    );
    assert.deepEqual(result.people, []);
  }
  const password = [{ type: "password", id: "local" }];
  const people = [
    { ...member, credentials: fingerprint(password.map(fingerprint)) },
  ];
  assert.deepEqual(
    (
      await keycloakSnapshot(
        plan,
        { ...roster, people },
        "fixture",
        source(user, password),
      )
    ).people,
    [],
  );
});
test("M4d-13 | wrong realm, generation, client or scope is rejected before contact", async () => {
  let calls = 0;
  const send = async () => {
    calls++;
    return new Response();
  };
  for (const change of [
    { issuer: issuer + "-other" },
    { generation: randomUUID() },
    { client: plan.client },
    { people: [member, member] },
    { people: [member, { ...member, sub: member.sub.toUpperCase() }] },
    { people: [{ ...member, scopes: ["owner/sample/other/production"] }] },
  ]) {
    await assert.rejects(
      keycloakSnapshot(plan, { ...roster, ...change }, "fixture", send),
    );
  }
  await assert.rejects(keycloakSnapshot(plan, roster, "", send));
  await assert.rejects(keycloakSnapshot(plan, roster, "  ", send));
  assert.equal(calls, 0);
});
test("M4d-13 | unavailable or incomplete reads cannot produce a fresh directory", async () => {
  for (const response of [
    new Response(null, { status: 403 }),
    Response.redirect(issuer),
    new Response("not JSON"),
    Response.json({ access_token: "x".repeat(270000) }),
  ]) {
    await assert.rejects(
      keycloakSnapshot(plan, roster, "fixture", async () => response),
    );
  }
  await assert.rejects(
    keycloakSnapshot(
      plan,
      roster,
      "fixture",
      source({ ...user, id: randomUUID() }),
    ),
  );
  await assert.rejects(
    keycloakSnapshot(plan, roster, "fixture", source(user, [{}])),
  );
  const second = randomUUID();
  const send = source();
  await assert.rejects(
    keycloakSnapshot(
      plan,
      { ...roster, people: [member, { ...member, sub: second }] },
      "fixture",
      (url, options) =>
        String(url).endsWith(second)
          ? Promise.resolve(new Response(null, { status: 503 }))
          : send(url, options),
    ),
  );
});

test("M4d-13 | approved credential and sign-out changes invalidate a fixed factor", async () => {
  const read = (identity: typeof user, factors: typeof keys) =>
    keycloakSnapshot(
      plan,
      {
        ...roster,
        people: [
          {
            ...member,
            notBefore: identity.notBefore,
            credentials: credentialFingerprint(factors),
          },
        ],
      },
      "fixture",
      source(identity, factors),
    );
  const first = (await read(user, keys)).people[0]!;
  assert.notEqual(
    first.auth_stamp,
    (await read({ ...user, notBefore: 1 }, keys)).people[0]!.auth_stamp,
  );
  assert.notEqual(
    first.auth_stamp,
    (await read(user, [...keys, { type: "webauthn", id: "third" }])).people[0]!
      .auth_stamp,
  );
});
test("M4d-13 | one round deadline covers all batches, and oversized reads are cancelled", async () => {
  let cancelled = false;
  const large = new ReadableStream({
    pull(ctrl) {
      ctrl.enqueue(new Uint8Array(262145));
    },
    cancel() {
      cancelled = true;
    },
  });
  await assert.rejects(
    keycloakSnapshot(
      plan,
      roster,
      "fixture",
      async () =>
        new Response(large, {
          headers: { "content-type": "application/json" },
        }),
    ),
    /too large/,
  );
  assert(cancelled);
  const all = Array.from({ length: 5 }, () => ({
    ...member,
    sub: randomUUID(),
  }));
  const signals = new Set();
  const result = await keycloakSnapshot(
    plan,
    { ...roster, people: all },
    "fixture",
    async (url, opts) => {
      signals.add(opts?.signal);
      if (String(url).endsWith("/token")) return source()(url, opts);
      if (String(url).endsWith("/credentials")) return Response.json(keys);
      return Response.json({
        id: String(url).split("/").at(-1),
        enabled: true,
        requiredActions: [],
      });
    },
  );
  assert.equal(result.people.length, 5);
  assert.equal(signals.size, 1);
});

test("inconsistent eligibility cannot renew a snapshot or remove the last admin", async () => {
  let reads = 0;
  const fetcher: typeof fetch = async (url, options) => {
    const stale = String(url).endsWith("/credentials") && reads++ === 0;
    return source(user, stale ? [] : keys)(url, options);
  };
  await assert.rejects(
    keycloakSnapshot(plan, roster, "fixture", fetcher),
    /Inconsistent directory/,
  );
  assert.equal(reads, 2);
});
