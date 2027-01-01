// Workers Free + one SQLite-backed Durable Object. No application or mail-provider credentials.
import {
  hostPattern,
  route,
  signedBytes,
  sources,
  validPublicKey,
  validSignal,
} from "../../scripts/platform/alarm-wire.mjs";

const deadline = 90000;
const closedRetention = 48 * 60 * 60 * 1000;
const probe = (env) => env.MODE === "probe";
const validProbe = (env) =>
  probe(env) &&
  Number.isSafeInteger(Number(env.UNTIL)) &&
  env.UNTIL > Date.now() &&
  env.UNTIL <= Date.now() + 600000;
const disabled = (env) =>
  (env.MODE !== "armed" && !validProbe(env)) ||
  !hostPattern.test(env.HOST) ||
  !validPublicKey(env.KEY_A) ||
  !validPublicKey(env.KEY_B) ||
  env.KEY_A === env.KEY_B;
const response = (status) =>
  new Response(null, { status, headers: { "cache-control": "no-store" } });
const bytes = (s) => Uint8Array.from(atob(s), (c) => c.codePointAt(0));

async function readSignal(req, size) {
  const reader = req.body.getReader();
  const buffer = new Uint8Array(size);
  let used = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    if (used + value.byteLength > size) {
      await reader.cancel();
      return null;
    }
    buffer.set(value, used);
    used += value.byteLength;
  }
  if (used !== size) return null;
  return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
}
async function verify(req, env) {
  const address = new URL(req.url);
  if (
    req.method !== "POST" ||
    address.href !== "https://" + env.HOST + route ||
    req.headers.get("content-type") !== "application/json" ||
    req.headers.has("content-encoding")
  )
    return null;
  const size = Number(req.headers.get("content-length"));
  const sig = req.headers.get("x-hc-signature");
  if (
    !Number.isInteger(size) ||
    size < 1 ||
    size > 512 ||
    !sig ||
    !/^[A-Za-z0-9_-]{86}$/.test(sig)
  )
    return null;
  const body = await readSignal(req, size);
  if (body?.length !== size) return null;
  const data = JSON.parse(body);
  if (
    !(validSignal(data, Date.now()) || probeStatus(data, env)) ||
    body !== JSON.stringify(data)
  )
    return null;
  if (probe(env) && data.side !== "a") return null;
  const key = await crypto.subtle.importKey(
    "raw",
    bytes(data.side === "a" ? env.KEY_A : env.KEY_B),
    "Ed25519",
    false,
    ["verify"],
  );
  const signature = bytes(sig.replaceAll("-", "+").replaceAll("_", "/") + "==");
  if (
    !(await crypto.subtle.verify(
      "Ed25519",
      key,
      signature,
      signedBytes(env.HOST, body),
    ))
  )
    return null;
  return data;
}
function probeStatus(data, env) {
  return (
    probe(env) &&
    data?.kind === "receipt" &&
    data.side === "a" &&
    validSignal({ ...data, kind: "pulse" }, Date.now())
  );
}
function scope(env) {
  return probe(env) ? "probe:" + env.KEY_A : "pair-v1";
}
function inbox(env) {
  return env.PAIR.get(env.PAIR.idFromName(scope(env)));
}
export default {
  async fetch(req, env) {
    if (disabled(env)) return response(503);
    const data = await verify(req, env).catch(() => null);
    if (!data) return response(403);
    try {
      return await inbox(env).fetch("https://inbox.invalid/signal", {
        method: "POST",
        body: JSON.stringify(data),
      });
    } catch {
      return response(503);
    }
  },
  async scheduled(_event, env) {
    if (disabled(env) || probe(env)) return;
    // Start the clock even if both hosts never come up. Also repair a missing alarm.
    const res = await inbox(env).fetch("https://inbox.invalid/check");
    if (!res.ok) throw new Error("Alarm clock unavailable");
  },
};

function initial(now, testing) {
  return {
    sources: Object.fromEntries(
      sources.map((k) => [
        k,
        { due: now + deadline, last: 0, missing: testing && k !== "a" },
      ]),
    ),
    groups: {},
    queue: [],
    serial: 0,
    retry: 0,
    failures: 0,
  };
}
function enqueue(state, label, open, now) {
  if (state.queue.length >= 128) {
    state.overflow = true;
    return;
  }
  state.queue.push({ id: ++state.serial, label, open, time: now });
}
function due(state, now) {
  for (const name of sources) {
    const current = state.sources[name];
    if (!current.missing && current.due <= now) {
      current.missing = true;
      enqueue(state, name, true, now);
    }
  }
  for (const [group, event] of Object.entries(state.groups)) {
    if (!event.open && now - event.at > closedRetention)
      delete state.groups[group];
  }
}
function incident(state, event, now) {
  const prior = state.groups[event.group];
  // A delayed webhook is signed on arrival. Order by the underlying transition,
  // with resolution winning ties at millisecond precision.
  if (
    prior &&
    (event.changed < prior.changed ||
      (event.changed === prior.changed && (!prior.open || event.open)))
  )
    return;
  if (!prior && Object.keys(state.groups).length >= 192) {
    state.overflow = true;
    return;
  }
  state.groups[event.group] = {
    at: now,
    changed: event.changed,
    open: event.open,
  };
  if ((prior?.open ?? false) !== event.open)
    enqueue(state, event.name, event.open, now);
}
function observe(state, event, now) {
  if (event.kind === "incident") return incident(state, event, now);
  const name = event.kind === "watchdog" ? "watchdog" : event.side;
  const source = state.sources[name];
  if (event.at <= source.last) return;
  if (source.missing) enqueue(state, name, false, now);
  state.sources[name] = { last: event.at, due: now + deadline, missing: false };
}
function next(state) {
  const pending = sources
    .map((k) => state.sources[k])
    .filter((s) => !s.missing)
    .map((s) => s.due);
  if (state.queue.length) pending.push(state.retry);
  return Math.min(...pending);
}

const description = {
  a: "A sunucusunun yaşam sinyali",
  b: "B sunucusunun yaşam sinyali",
  watchdog: "Alertmanager yaşam sinyali",
  overflow: "Alarm kapasitesi aşıldı. Yerel durumu uzlaştırın.",
};
function letter(env, batch) {
  const title =
    (probe(env) ? "Test · " : "") +
    (batch.some((x) => x.open) ? "Alarm" : "Düzelme");
  const lines = batch.map((x) =>
    [
      new Date(x.time).toISOString(),
      x.open ? "Açıldı" : "Kapandı",
      description[x.label] ?? x.label,
      "#" + x.id,
    ].join(" · "),
  );
  return {
    from: env.FROM,
    to: env.TO,
    subject: "HodeConnect · " + title,
    text:
      lines.join("\n") +
      "\n\nPersonel VPN’i üzerinden izleme ekranını ve son işlem kaydını kontrol edin. Sinyal kaybı tek başına sunucunun kapandığını göstermez.",
  };
}
function settle(state, settled, now) {
  if (settled && state.queue[0]?.id === settled.first) {
    if (settled.ok) {
      state.queue.splice(0, settled.count);
      state.failures = 0;
      state.retry = now + 1000;
    } else {
      state.failures = Math.min(state.failures + 1, 6);
      state.retry = now + Math.min(300000, 5000 * 2 ** (state.failures - 1));
    }
  }
  if (state.overflow && state.queue.length < 128) {
    enqueue(state, "overflow", true, now);
    state.overflow = false;
  }
}
function reserve(state, dispatch, testing, now) {
  if (!dispatch || state.retry > now) return [];
  const batch = state.queue.slice(0, testing ? 1 : 16);
  if (batch.length) state.retry = now + 30000;
  // A live probe spends its two permitted messages before the provider call.
  // Never retry an ambiguous test delivery or let a probe start a new cycle.
  if (testing && batch.length) {
    state.queue.splice(0, batch.length);
    state.finished = batch.some((x) => !x.open);
    state.retry = 0;
  }

  return batch;
}
export class PairInbox {
  constructor(ctx, env) {
    this.storage = ctx.storage;
    this.env = env;
  }
  // Only storage work in the transaction. Send outside, with a persisted retry time.
  update(event, dispatch = false, settled = null) {
    return this.storage.transaction(async (tx) => {
      const now = Date.now();
      const testing = probe(this.env);
      if (disabled(this.env)) return [];
      const state = (await tx.get("state")) ?? {
        ...initial(now, testing),
        scope: scope(this.env),
      };
      if (state.scope !== scope(this.env)) return [];
      if (testing && state.finished) return [];
      due(state, now);
      if (event) observe(state, event, now);
      settle(state, settled, now);
      const batch = reserve(state, dispatch, testing, now);
      const wake = next(state);
      await tx.put("state", state);
      if (!state.finished && Number.isFinite(wake))
        await tx.setAlarm(Math.max(now + 50, wake));
      return batch;
    });
  }
  async fetch(req) {
    if (disabled(this.env)) return response(503);
    const event = req.method === "POST" ? await req.json() : null;
    if (probeStatus(event, this.env)) {
      const receipt = await this.storage.get("receipt");
      return new Response(null, {
        status: 204,
        headers: {
          "cache-control": "no-store",
          "x-hc-probe": receipt ?? "waiting",
        },
      });
    }
    if (event && !validSignal(event, Date.now())) return response(400);
    await this.update(event);
    return response(204);
  }
  async alarm() {
    if (disabled(this.env)) return;
    const batch = await this.update(null, true);
    if (!batch.length) return;
    let ok = false;
    try {
      const receipt = await this.env.MAIL.send(letter(this.env, batch));
      ok =
        Boolean(receipt?.messageId) &&
        !receipt.bounced?.length &&
        !receipt.suppressed?.length;
    } catch {
      // Keep the batch on durable storage. Never log provider errors or addresses.
    }
    if (probe(this.env)) {
      const phase = batch[0].open ? "open" : "close";
      await this.storage.put(
        "receipt",
        phase + (ok ? "-accepted" : "-unconfirmed"),
      );
      return;
    }
    await this.update(null, false, {
      first: batch[0].id,
      count: batch.length,
      ok,
    });
  }
}
