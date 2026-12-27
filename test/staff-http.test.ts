import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { connect, type AddressInfo } from "node:net";
import { connect as secure } from "node:tls";
import { certificates } from "../scripts/explorer/certificates.js";
import { panel } from "../src/staff/http.js";
import { StaffGateway, staffSource } from "../src/staff/proxy.js";
import type { Identity } from "../src/staff/oidc.js";
import type { Service } from "../src/staff/service.js";
import { csrf } from "../src/staff/service.js";

test(
  "M4d-12 | staff TLS gateway preserves tunnel identity and command boundary",
  { timeout: 12000 },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "hc-staff-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    certificates(dir);
    const pem = (name: string) => readFileSync(join(dir, name + ".pem"));
    const seen: string[] = [];
    const proxy = new StaffGateway();
    const origin = "https://staff.example.org";
    const https = panel(
      { cert: pem("cert"), key: pem("key") },
      origin,
      {
        async start(source: string) {
          seen.push(source);
          return { url: new URL(origin), handle: "test" };
        },
      } as unknown as Identity,
      {
        async execute() {
          return { body: { ok: true } };
        },
      } as unknown as Service,
      new Map(),
      (req) => proxy.source(req.socket),
    );
    const server = proxy.listen(https);
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(() => {
      server.close();
      https.closeAllConnections();
    });
    const port = (server.address() as AddressInfo).port;
    const header = Buffer.from(
      "0d0a0d0a000d0a515549540a2111000c0aee0a020aee0a01c00101bb",
      "hex",
    );
    for (const offset of [0, 12, 15, 16, 23, 27]) {
      const bad = Buffer.from(header);
      bad[offset] = 0;
      assert.equal(staffSource(bad), undefined);
    }
    async function request(
      line: string,
      extra = "",
      body = "",
      host = "staff.example.org",
    ) {
      const socket = connect(port, "127.0.0.1");
      await once(socket, "connect");
      socket.write(header.subarray(0, 10));
      socket.write(header.subarray(10));
      const client = secure({ socket, host: "127.0.0.1", ca: pem("ca") });
      client.setTimeout(3000, () =>
        client.destroy(new Error("Missing TLS response")),
      );
      await once(client, "secureConnect");
      client.write(
        line +
          " HTTP/1.1\r\nHost: " +
          host +
          "\r\nConnection: close\r\nContent-Length: " +
          body.length +
          "\r\n" +
          extra +
          "\r\n" +
          body,
      );
      let reply = "";
      for await (const chunk of client) reply += chunk.toString();
      return reply;
    }
    const login = "GET /staff/v1/login";
    assert.match(
      await request(login, "", "", "other.example.org"),
      /^HTTP\/1.1 403/,
    );
    assert.match(
      await request(login),
      /Set-Cookie: __Host-login=test; Secure; HttpOnly; SameSite=Lax; Path=\//i,
    );
    header[19] = 3;
    assert.match(await request(login), /^HTTP\/1.1 303/);
    assert.deepEqual(seen, ["10.238.10.2", "10.238.10.3"]);
    const command = (body: string, extra = "") =>
      request(
        "POST /staff/v1/command",
        "Content-Type: application/json; charset=UTF-8\r\nX-Staff: 1\r\nCookie: __Host-hc=test\r\nOrigin: " +
          origin +
          "\r\nX-CSRF: " +
          csrf("test") +
          "\r\n" +
          extra,
        body,
      );
    assert.match(await command("{"), /^HTTP\/1.1 400/);
    assert.match(
      await command("{}", "Content-Encoding: gzip\r\n"),
      /^HTTP\/1.1 403/,
    );
    assert.match(
      await command('{"command":{"action":"applicationSave","spec":{}}}'),
      /^HTTP\/1.1 422/,
    );
    for (const [action, status] of [
      ["designRead", 200],
      ["designWrite", 200],
      ["trial", 413],
      ["extend", 413],
    ] as const) {
      const result = await command(
        JSON.stringify({ command: { action, op: "a".repeat(42000) } }),
      );
      assert.equal(result.split(" ")[1], String(status));
    }
    const submit = (source: string, proof: string) =>
      request(
        "POST /staff/v1/command",
        "Content-Type: application/json\r\nX-Staff: 1\r\nCookie: __Host-hc=test\r\nOrigin: " +
          source +
          "\r\nX-CSRF: " +
          proof +
          "\r\n",
        '{"command":{"action":"extend"}}',
      );
    assert.match(await submit(origin, "missing"), /^HTTP\/1.1 403/);
    assert.match(
      await submit("https://other.example.org", csrf("test")),
      /^HTTP\/1.1 403/,
    );
    assert.match(await submit(origin, csrf("test")), /^HTTP\/1.1 200/);
  },
);
