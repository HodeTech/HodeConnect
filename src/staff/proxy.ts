import { createServer, type Socket } from "node:net";
import type { Server as HTTPS } from "node:https";

// The single-host listener is loopback only. Only accept HAProxy's fixed
// PROXY v2 TCP/IPv4 header on the private staff tunnel, without optional TLVs.
const prefix = Buffer.from("0d0a0d0a000d0a515549540a2111000c", "hex");
export function staffSource(header: Buffer) {
  if (
    header.length !== 28 ||
    !header.subarray(0, 16).equals(prefix) ||
    header.readUInt32BE(20) !== 0x0aee0a01 ||
    header.readUInt16BE(26) !== 443 ||
    header.readUInt16BE(24) === 0 ||
    header.readUIntBE(16, 3) !== 0x0aee0a ||
    header[19]! < 2 ||
    header[19] === 255
  )
    return;
  return header.subarray(16, 20).join(".");
}
export class StaffGateway {
  private readonly peers = new Map<number, string>();
  source(socket: Socket) {
    return this.peers.get(socket.remotePort ?? 0);
  }
  listen(tls: HTTPS) {
    const gateway = createServer((socket) => {
      const port = socket.remotePort;
      if (!port || socket.remoteAddress !== "127.0.0.1") {
        socket.destroy();
        return;
      }
      socket.on("error", () => socket.destroy());
      const timeout = setTimeout(() => socket.destroy(), 3000);
      socket.once("close", () => {
        clearTimeout(timeout);
        this.peers.delete(port);
      });
      const accept = () => {
        const header = socket.read(28) as Buffer | null;
        if (!header) return;
        socket.off("readable", accept);
        clearTimeout(timeout);
        const source = staffSource(header);
        if (!source) {
          socket.destroy();
          return;
        }
        this.peers.set(port, source);
        tls.emit("connection", socket);
      };
      socket.on("readable", accept);
    });
    gateway.maxConnections = 48;
    return gateway;
  }
}
