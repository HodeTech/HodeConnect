import { createPrivateKey, X509Certificate } from "node:crypto";
import { request } from "node:https";
import { join } from "node:path";
import {
  connect as handshake,
  createSecureContext,
  type PeerCertificate,
} from "node:tls";
import { protectedFile } from "../access/tls.js";
import { scopeHeader } from "../shared/protocol.js";
import { decode } from "../shared/json.js";
import {
  cursor,
  keyId,
  page,
  path,
  signed,
  type Plan,
  type Endpoint,
} from "./protocol.js";
import { approved, Denied, Gap, Temporary, type Transport } from "./relay.js";

function credentials(dir: string, role: "source" | "destination") {
  const file = (name: string, publicFile = false) =>
    protectedFile(join(dir, role + "-" + name + ".pem"), 65536, publicFile);
  const tls = {
    ca: file("ca", true),
    cert: file("cert", true),
    key: file("key"),
  };
  createSecureContext(tls);
  for (const pem of [tls.cert, tls.ca]) {
    const cert = new X509Certificate(pem);
    if (!(
      Date.parse(cert.validFrom) <= Date.now() &&
      Date.now() < Date.parse(cert.validTo)
    ))
      throw new Denied();
  }
  return tls;
}
function peer(
  { name, address, port, serverKeys }: Endpoint,
  tls: ReturnType<typeof credentials>,
) {
  return {
    ...tls,
    host: address,
    servername: name,
    port,
    minVersion: "TLSv1.3" as const,
    rejectUnauthorized: true,
    checkServerIdentity: (_: string, cert: PeerCertificate) => {
      const leaf = new X509Certificate(cert.raw);
      if (
        !leaf.checkHost(name, { subject: "never", partialWildcards: false }) ||
        !serverKeys.includes(keyId(leaf.publicKey))
      )
        return new Denied();
      return undefined;
    },
  };
}
function tlsError(error: unknown) {
  const code = (error as NodeJS.ErrnoException)?.code ?? "";
  return (
    error instanceof Denied ||
    /^(?:ERR_(?:SSL|TLS)_|CERT_|UNABLE_TO_|DEPTH_ZERO_|SELF_SIGNED_|EPROTO)/.test(
      code,
    )
  );
}
function exchange(
  endpoint: Endpoint,
  tls: ReturnType<typeof credentials>,
  resource: string,
  headers: Record<string, string>,
  body?: Buffer,
) {
  return new Promise<{ status: number; body: Buffer; retryAfter?: number }>(
    (resolve, reject) => {
      const { name, port } = endpoint;
      // Connect to the approved address only. Authenticate DNS identity,
      // issuer and pinned SPKI on every connection, with no redirect/proxy.
      const req = request(
        {
          ...peer(endpoint, tls),
          path: resource,
          method: body ? "POST" : "GET",
          agent: false,
          headers: {
            Host: name + (port === 443 ? "" : ":" + port),
            ...headers,
          },
          maxHeaderSize: 8192,
          signal: AbortSignal.timeout(4000),
        },
        (res) => {
          if (body) {
            // The receiver acknowledges with the status alone. An error page
            // must not turn a definitive refusal into a retry.
            res.on("error", () => {});
            resolve({ status: res.statusCode ?? 0, body: Buffer.alloc(0) });
            res.destroy();
            return;
          }
          const chunks: Buffer[] = [];
          let length = 0;
          res.on("error", reject);
          res.on("data", (part: Buffer) => {
            length += part.length;
            if (length > 16384) {
              res.destroy(new Denied());
              return;
            }
            chunks.push(part);
          });
          res.on("end", () =>
            res.complete
              ? resolve({
                  status: res.statusCode ?? 0,
                  body: Buffer.concat(chunks),
                  retryAfter: /^\d+$/.test(res.headers["retry-after"] ?? "")
                    ? Number(res.headers["retry-after"]) * 1000
                    : 0,
                })
              : reject(new Error("Incomplete response")),
          );
        },
      );
      req.on("error", reject);
      req.end(body);
    },
  );
}

export function connect(plan: Plan, dir: string) {
  if (!(Date.now() < Date.parse(plan.validUntil))) throw new Denied();
  const source = credentials(dir, "source"),
    destination = credentials(dir, "destination");
  const token = protectedFile(join(dir, "token"), 256).toString("utf8").trim();
  const signer = createPrivateKey(protectedFile(join(dir, "signer.pem")));
  if (
    !/^[\w-]{43}$/.test(token) ||
    signer.asymmetricKeyType !== "ed25519" ||
    !plan.signers.includes(keyId(signer))
  )
    throw new Denied();
  let reason: string | undefined;
  async function read(resource: string, hasCursor = false) {
    let result;
    try {
      result = await exchange(plan.api, source, resource, {
        Authorization: "Bearer " + token,
        [scopeHeader]: plan.scope,
      });
    } catch (error) {
      if (tlsError(error)) {
        reason = "source_tls";
        throw new Denied();
      }
      reason =
        error instanceof Error && error.name === "AbortError"
          ? "source_timeout"
          : "source_network";
      throw error;
    }
    reason = "source_http_" + result.status;
    if (result.status === 410 || (hasCursor && result.status === 400))
      throw new Gap();
    if (result.status === 408 || result.status === 429 || result.status >= 500)
      throw new Temporary(result.retryAfter);
    if (result.status !== 200) throw new Denied();
    try {
      const data = decode(result.body);
      reason = undefined;
      return data;
    } catch {
      reason = "source_json";
      throw new Denied();
    }
  }
  const io: Transport = {
    read: (after) =>
      read(
        "/v2/events?limit=1" + (after ? "&after=" + cursor.parse(after) : ""),
        !!after,
      ),
    approval: () => read("/v2/extensions"),
    async post(item) {
      reason = "signing";
      const { signature, body } = signed(plan, item, signer, Date.now());
      reason = "target_network";
      const { status } = await exchange(
        plan.target,
        destination,
        path,
        {
          "Content-Type": "application/json",
          "Content-Length": String(body.length),
          "X-HodeConnect-Signature": signature,
        },
        body,
      ).catch((error: unknown) => {
        if (tlsError(error)) reason = "target_tls";
        else if (error instanceof Error && error.name === "AbortError")
          reason = "target_timeout";
        throw error;
      });
      reason = status === 204 ? undefined : "target_http_" + status;
      if (status === 204) return "ack";
      return status === 408 || status === 429 || status >= 500
        ? "retry"
        : "refused";
    },
  };
  return {
    ...io,
    reason: () => reason,
    async preflight() {
      page.parse(await io.read(undefined));
      if (
        !(await approved(plan, io)) ||
        Date.parse(plan.validUntil) <= Date.now()
      )
        throw new Denied();
      await new Promise<void>((resolve, reject) => {
        const socket = handshake(peer(plan.target, destination), () => {
          socket.destroy();
          resolve();
        });
        const timeout = setTimeout(
          () => socket.destroy(new Error("Timeout")),
          4000,
        );
        socket.once("close", () => clearTimeout(timeout));
        socket.once("error", reject);
        socket.once("close", () => reject(new Denied()));
      });
    },
  };
}
