import { randomUUID } from "node:crypto";
import { dirname } from "node:path";
import {
  closeSync,
  openSync,
  fsyncSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";

// Never follow, reuse or depend on a previous process's incomplete staging file.
export function publishFile(path, bytes, mode = 0o600) {
  const tmp = path + "." + randomUUID();
  try {
    writeFileSync(tmp, bytes, { flag: "wx", flush: true, mode });
    renameSync(tmp, path);
    if (process.platform === "linux") {
      const fd = openSync(dirname(path), "r");
      try {
        fsyncSync(fd);
      } finally {
        closeSync(fd);
      }
    }
  } finally {
    rmSync(tmp, { force: true });
  }
}
