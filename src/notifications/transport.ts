import { createPrivateKey, X509Certificate } from "node:crypto";
import { request } from "node:https";
import { join } from "node:path";
import { checkServerIdentity } from "node:tls";
import { protectedFile } from "../access/tls.js";
import { scopeHeader } from "../shared/protocol.js";
import { decode } from "../shared/json.js";
import { keyId, path, signed, type Plan, type Endpoint } from "./protocol.js";
import { Denied, Gap, type Transport } from "./relay.js";

function credentials(dir: string, role: "source" | "destination") {
  const file = (name: string, publicFile = false) =>
    protectedFile(join(dir, role + "-" + name + ".pem"), 65536, publicFile);
  return { ca: file("ca", true), cert: file("cert", true), key: file("key") };
}
function exchange(
  endpoint: Endpoint,
  tls: ReturnType<typeof credentials>,
  resource: string,
  headers: Record<string, string>,
  body?: Buffer,
) {
  return new Promise<{ status: number; body: Buffer }>((resolve, reject) => {
    const { name, address, port, serverKeys } = endpoint;
    // Connect to the approved address only. Authenticate DNS identity,
    // issuer and pinned SPKI on every connection, with no redirect/proxy.
    const req = request(
      {
        ...tls,
        hostname: address,
        servername: name,
        port,
        path: resource,
        method: body ? "POST" : "GET",
        agent: false,
        minVersion: "TLSv1.3",
        rejectUnauthorized: true,
        headers: { Host: name + (port === 443 ? "" : ":" + port), ...headers },
        maxHeaderSize: 8192,
        signal: AbortSignal.timeout(4000),
        checkServerIdentity: (_, cert) =>
          checkServerIdentity(name, cert) ??
          (serverKeys.includes(keyId(new X509Certificate(cert.raw).publicKey))
            ? undefined
            : new Error("Unapproved peer")),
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
            res.destroy(new Error("Response too large"));
            return;
          }
          chunks.push(part);
        });
        res.on("end", () =>
          res.complete
            ? resolve({
                status: res.statusCode ?? 0,
                body: Buffer.concat(chunks),
              })
            : reject(new Error("Incomplete response")),
        );
      },
    );
    req.on("error", reject);
    req.end(body);
  });
}

export function connect(plan: Plan, dir: string): Transport {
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
  async function read(resource: string, hasCursor = false) {
    const result = await exchange(plan.api, source, resource, {
      Authorization: "Bearer " + token,
      [scopeHeader]: plan.scope,
    });
    if (result.status === 410 || (hasCursor && result.status === 400))
      throw new Gap();
    if (result.status === 401 || result.status === 403) throw new Denied();
    if (result.status !== 200) throw new Error("Source unavailable");
    return decode(result.body);
  }
  return {
    read: (after) =>
      read("/v2/events?limit=1" + (after ? "&after=" + after : ""), !!after),
    approval: () => read("/v2/extensions"),
    async post(item) {
      const { signature, body } = signed(plan, item, signer, Date.now());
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
      );
      if (status === 204) return "ack";
      return status === 408 || status === 429 || status >= 500
        ? "retry"
        : "refused";
    },
  };
}
