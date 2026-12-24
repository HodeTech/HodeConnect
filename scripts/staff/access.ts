import { scrypt, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { TOTP } from "otpauth";
import { z } from "zod";
import { digest, randomToken } from "../../src/access/registry.js";

export class Denied extends Error {
  constructor(
    readonly status = 403,
    readonly field?: string,
  ) {
    super("Request refused");
  }
}
export const roles = ["operations", "support", "finance", "editor"] as const;
type Role = (typeof roles)[number];
type Grant = {
  actor: string;
  scope: string;
  role: Role;
  until: number;
  password: Buffer;
  salt: Buffer;
  otp: TOTP;
  counter: number;
};
const derive = promisify(scrypt);
const input = z.strictObject({
  actor: z.string().regex(/^[a-z][a-z0-9-]{1,39}$/),
  password: z.string().min(12).max(128),
  code: z.string().regex(/^\d{6}$/),
});
export class Directory {
  private readonly users = new Map<string, Grant>();
  private readonly sessions = new Map<
    string,
    { grant: Grant; until: number }
  >();
  private bucket = -1;
  private attempts = 0;
  private inFlight = 0;
  constructor(private readonly now = Date.now) {}
  async rotate(actor: string, scope: string, role: Role, until: number) {
    const salt = randomBytes(16),
      password = randomToken(),
      otp = new TOTP({ issuer: "HodeConnect Lab", label: actor });
    const verifier = (await derive(password, salt, 32)) as Buffer;
    this.revoke(actor);
    this.users.set(actor, {
      actor,
      scope,
      role,
      until,
      password: verifier,
      salt,
      otp,
      counter: -1,
    });
    return { actor, password, secret: otp.secret.base32 };
  }
  revoke(actor: string) {
    this.users.delete(actor);
    for (const [key, { grant }] of this.sessions)
      if (grant.actor === actor) this.sessions.delete(key);
  }
  async login(raw: unknown) {
    const now = this.now(),
      window = Math.floor(now / 60000);
    if (window !== this.bucket) {
      this.bucket = window;
      this.attempts = 0;
    }
    if (++this.attempts > 12 || this.inFlight >= 2) throw new Denied(429);
    const parsed = input.safeParse(raw);
    if (!parsed.success) throw new Denied(401);
    const { actor, password, code } = parsed.data;
    const user = this.users.get(actor);
    this.inFlight++;
    try {
      const guess = (await derive(
        password,
        user?.salt ?? randomBytes(16),
        32,
      )) as Buffer;
      const at = this.now(),
        counter = Math.floor(at / 30000);
      if (
        !user ||
        user !== this.users.get(actor) ||
        at >= user.until ||
        !timingSafeEqual(guess, user.password) ||
        counter <= user.counter ||
        user.otp.validate({ token: code, timestamp: at, window: 0 }) !== 0
      )
        throw new Denied(401);
      if (this.bucket === window) this.attempts--;
      user.counter = counter;
      for (const [key, s] of this.sessions)
        if (s.grant === user || s.until <= at) this.sessions.delete(key);
      const ticket = randomToken();
      this.sessions.set(digest(ticket), {
        grant: user,
        until: Math.min(user.until, at + 900000),
      });
      return ticket;
    } finally {
      this.inFlight--;
    }
  }
  current(ticket: string, expected?: string, roles?: readonly Role[]) {
    const session = this.sessions.get(digest(ticket));
    if (
      !session ||
      session.until <= this.now() ||
      this.users.get(session.grant.actor) !== session.grant
    )
      throw new Denied(401);
    const { scope, actor, role } = session.grant;
    if (
      (expected !== undefined && scope !== expected) ||
      (roles && !roles.includes(role))
    )
      throw new Denied();
    return { scope, actor, role, until: session.until };
  }
  logout(ticket: string) {
    this.sessions.delete(digest(ticket));
  }
}
