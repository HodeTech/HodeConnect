import * as oidc from "openid-client";
import type { Pool } from "pg";
import { digest, randomToken } from "../access/registry.js";
import { Denied, lock, tx } from "./common.js";
import { login, ready } from "./session.js";
import type { Boundary } from "./sync.js";
export function provider(issuer: string, client: string, secret: string) {
  const base = issuer + "/protocol/openid-connect/";
  if (!issuer.startsWith("https://") || !secret)
    throw new Error("Invalid provider");
  const config = new oidc.Configuration(
    {
      issuer,
      authorization_endpoint: base + "auth",
      token_endpoint: base + "token",
      jwks_uri: base + "certs",
      id_token_signing_alg_values_supported: ["RS256"],
    },
    client,
    {
      [oidc.clockTolerance]: 5,
      client_secret: secret,
      id_token_signed_response_alg: "RS256",
    },
    oidc.ClientSecretPost(secret),
  );
  config.timeout = 5;
  oidc.enableNonRepudiationChecks(config);
  return config;
}
export class Identity {
  constructor(
    private readonly pool: Pool,
    private readonly boundary: Boundary,
    private readonly config: oidc.Configuration,
    private readonly redirect: string,
  ) {
    if (config.serverMetadata().issuer !== boundary.issuer)
      throw new Error("Provider mismatch");
  }
  async start(peer = "unknown") {
    const handle = randomToken(),
      nonce = oidc.randomNonce(),
      state = oidc.randomState(),
      verifier = oidc.randomPKCECodeVerifier();
    const limit = await tx(this.pool, async (db) => {
      await lock(db);
      await ready(db, this.boundary);
      await db.query(
        "delete from challenge where expires<=now();delete from throttle where bucket<floor(extract(epoch from now())/60)",
      );
      const exceeds = async (source: string, max: number) => {
        const hits = await db.query(
          `insert into throttle(bucket,source,hits) values(floor(extract(epoch from now())/60),$1,1)
          on conflict(bucket,source) do update set hits=least(throttle.hits+1,121) returning hits`,
          [source],
        );
        return hits.rows[0].hits > max;
      };
      // Rejected peers cannot consume the cross-replica global allowance.
      if ((await exceeds(digest(peer), 20)) || (await exceeds("", 120)))
        return true;
      await db.query(
        "insert into challenge(handle,nonce,state,verifier,generation) values($1,$2,$3,$4,$5)",
        [digest(handle), nonce, state, verifier, this.boundary.generation],
      );
      return false;
    });
    if (limit) {
      console.warn("Staff login throttled");
      throw new Denied(429);
    }
    return {
      handle,
      url: oidc.buildAuthorizationUrl(this.config, {
        redirect_uri: this.redirect,
        response_type: "code",
        scope: "openid",
        code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
        code_challenge_method: "S256",
        prompt: "login",
        acr_values: "hc-webauthn",
        max_age: "300",
        state,
        nonce,
      }),
    };
  }
  private async recordFailure(reason: string) {
    await tx(this.pool, async (db) => {
      await db.query(
        "insert into event(role,action,target,reason,operation,outcome,details) select 'anonymous','login','callback','authentication',gen_random_uuid(),'denied',jsonb_build_object('generation',generation,'stage',$1::text) from install",
        [reason],
      );
    });
  }
  async finish(url: URL, handle: string, previous: string) {
    if (url.origin + url.pathname !== this.redirect) throw new Denied(401);
    if (!/^[A-Za-z0-9_-]{43}$/.test(handle)) throw new Denied(401);
    const challenge = (
      await this.pool.query(
        "delete from staff.challenge where handle=$1 and generation=$2 and expires>clock_timestamp() returning *",
        [digest(handle), this.boundary.generation],
      )
    ).rows[0];
    if (!challenge) throw new Denied(401);
    // A challenge is single-use and was charged to both login quotas.
    let stage = "provider";
    try {
      const tokens = await oidc
        .authorizationCodeGrant(this.config, url, {
          expectedState: challenge.state,
          expectedNonce: challenge.nonce,
          pkceCodeVerifier: challenge.verifier,
          maxAge: 300,
        })
        .catch(() => {
          throw new Denied(401);
        });
      stage = "claims";
      const claims = tokens.claims();
      if (
        claims?.acr !== "hc-webauthn" ||
        !Number.isSafeInteger(claims.auth_time) ||
        claims.aud !== this.config.clientMetadata().client_id ||
        claims.exp <= Date.now() / 1000 ||
        claims.iat > Date.now() / 1000 + 5
      )
        throw new Denied(401);
      stage = "directory";
      return await login(
        this.pool,
        this.boundary,
        claims.sub,
        Number(claims.auth_time),
        previous,
      );
    } catch (error) {
      await this.recordFailure(stage).catch(() =>
        console.error("Staff login audit unavailable"),
      );
      throw error;
    }
  }
}
