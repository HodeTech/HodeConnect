import { z } from "zod";
import { fingerprint, type Plan } from "../platform/plan.js";
import { decode } from "../shared/json.js";
import { snapshot } from "./sync.js";

// The operator controls eligibility. Keycloak can remove it, never grant a role.
const member = snapshot.shape.people.element.omit({ auth_stamp: true }).extend({
  sub: z.uuid().toLowerCase(),
  credentials: z.string().regex(/^[a-f0-9]{64}$/),
  notBefore: z.int().nonnegative(),
});
const directory = snapshot.omit({ at: true, sequence: true }).extend({
  client: z.string().regex(/^[a-z][a-z0-9-]{0,62}$/),
  people: z.array(member).max(128),
});
const account = z.object({
  id: z.uuid(),
  enabled: z.boolean(),
  notBefore: z.int().nonnegative().default(0),
  requiredActions: z.array(z.string()),
});
const credentials = z
  .array(z.object({ type: z.string().min(1), id: z.string().min(1) }))
  .max(128);
const token = z.object({
  access_token: z
    .string()
    .regex(/^[A-Za-z0-9._~-]+$/)
    .max(16384),
  token_type: z.literal("Bearer"),
});

async function read(response: Response) {
  if (
    response.status !== 200 ||
    !response.body ||
    !/^application\/json(?:\s*;|$)/i.test(
      response.headers.get("content-type") ?? "",
    )
  ) {
    await response.body?.cancel();
    throw new Error("Directory unavailable");
  }
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for await (const part of response.body) {
    bytes += part.byteLength;
    if (bytes > 262144) throw new Error("Directory response too large");
    chunks.push(part);
  }
  return decode(Buffer.concat(chunks, bytes));
}

type Person = z.infer<typeof member>;
type DirectoryPlan = Pick<Plan, "issuer" | "generation" | "client" | "scopes">;

// Use the same projection when enrolling and when checking the roster.
export function credentialFingerprint(input: unknown) {
  const factors = credentials.parse(input);
  if (
    !factors.some(
      (c) => c.type === "webauthn" || c.type === "webauthn-passwordless",
    ) ||
    new Set(factors.map((c) => c.id)).size !== factors.length
  )
    return null;
  return fingerprint(factors.map(fingerprint).sort());
}

async function resolveMember(
  person: Person,
  get: (path: string) => Promise<unknown>,
  confirming = false,
): Promise<z.infer<typeof snapshot>["people"][number] | null> {
  const identity = account.parse(await get(person.sub));
  if (identity.id !== person.sub)
    throw new Error("Unexpected directory subject");
  if (
    !identity.enabled ||
    identity.requiredActions.length ||
    identity.notBefore * 1000 > Date.now()
  )
    return null;
  if (
    identity.notBefore !== person.notBefore ||
    credentialFingerprint(await get(person.sub + "/credentials")) !==
      person.credentials
  ) {
    // Confirm drift before permanently removing a membership. Never issue
    // a fresh snapshot from conflicting reads, even if the second matches.
    if (confirming) return null;
    return resolveMember(person, get, true);
  }
  if (confirming) throw new Error("Inconsistent directory observation");
  return {
    sub: person.sub,
    label: person.label,
    scopes: person.scopes,
    factor: person.factor,
    auth_stamp: fingerprint({
      credentials: person.credentials,
      notBefore: identity.notBefore,
    }),
  };
}

function binding(plan: DirectoryPlan, input: unknown, secret: string) {
  const config = directory.parse(input);
  const issuer = new URL(plan.issuer);
  if (
    config.issuer !== plan.issuer ||
    config.generation !== plan.generation ||
    !secret.trim() ||
    config.client === plan.client ||
    issuer.protocol !== "https:" ||
    issuer.href !== plan.issuer ||
    issuer.href !== issuer.origin + issuer.pathname ||
    !/^\/realms\/[a-z][a-z0-9-]{0,47}$/.test(issuer.pathname) ||
    new Set(config.people.map((p) => p.sub)).size !== config.people.length ||
    config.people.some((p) => p.scopes.some((s) => !plan.scopes.includes(s)))
  ) {
    throw new Error("Invalid directory binding");
  }
  return {
    config,
    url: issuer.origin + "/admin" + issuer.pathname + "/users/",
  };
}

export async function keycloakSnapshot(
  plan: DirectoryPlan,
  input: unknown,
  secret: string,
  send: typeof fetch = fetch,
) {
  const { config, url } = binding(plan, input, secret);
  // Stamp the start, so slow or overlapping reads cannot renew a stale view.
  const sequence = Date.now();
  // One deadline covers the token endpoint and every batch of users.
  const options = {
    signal: AbortSignal.timeout(15000),
    redirect: "error",
    cache: "no-store",
  } as const;
  const auth = token.parse(
    await read(
      await send(plan.issuer + "/protocol/openid-connect/token", {
        ...options,
        method: "POST",
        body: new URLSearchParams({
          grant_type: "client_credentials",
          scope: "kc-admin-api",
          client_id: config.client,
          client_secret: secret,
        }),
      }),
    ),
  );
  const get = async (path: string) =>
    read(
      await send(url + path, {
        ...options,
        headers: { authorization: "Bearer " + auth.access_token },
      }),
    );
  const people = [];
  for (let i = 0; i < config.people.length; i += 4) {
    const batch = await Promise.all(
      config.people.slice(i, i + 4).map((p) => resolveMember(p, get)),
    );
    for (const person of batch) if (person) people.push(person);
  }
  return snapshot.parse({
    issuer: config.issuer,
    generation: config.generation,
    people,
    creators: config.creators,
    reason: config.reason,
    setup: config.setup,
    sequence,
    at: new Date(sequence).toISOString(),
  });
}
