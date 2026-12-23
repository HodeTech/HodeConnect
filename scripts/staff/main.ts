import { observeConnectionLoss } from "../../src/access/database.js";
import { Pool } from "pg";
import { once } from "node:events";
import { join } from "node:path";
import { writeFileSync, readFileSync } from "node:fs";
import { registry, scope } from "../../src/access/registry.js";
import { Directory, roles } from "./access.js";
import { Backend } from "./backend.js";
import { staffServer } from "./server.js";
if (!process.send) throw Error("Start the disposable staff demo");
process.once("disconnect", () => process.exit(0));
process.once(
  "message",
  async ({
    file,
    dir,
    reader,
    operator,
  }: {
    file: string;
    dir: string;
    reader: string;
    operator: string;
  }) => {
    try {
      const [app] = registry(JSON.parse(readFileSync(file, "utf8")));
      if (!app) throw Error();
      const users = new Directory();
      const until = Date.now() + 3600000;
      const login = join(dir, "accounts.json");
      const records = [];
      for (const role of roles)
        records.push(await users.rotate(role, scope(app), role, until));
      writeFileSync(login, JSON.stringify(records), {
        flag: "wx",
        mode: 0o600,
      });
      const pool = (connectionString: string) => {
        const db = new Pool({
          connectionString,
          max: 2,
          statement_timeout: 3000,
          connectionTimeoutMillis: 3000,
        });
        observeConnectionLoss(db, () =>
          console.error("Staff database interrupted"),
        );
        return db;
      };
      const backend = new Backend(
        app,
        readFileSync(join(dir, "template-token"), "utf8"),
        pool(reader),
        pool(operator),
        users,
        join(dir, "staff-audit"),
      );
      const server = staffServer(users, backend);
      server.listen(3102, "127.0.0.1");
      await once(server, "listening");
      console.log(
        "Demo login · node scripts/staff-code.mjs '" + login + "' editor",
      );
      console.log("HodeConnect staff · http://127.0.0.1:3102");
    } catch {
      console.error(
        "Staff demo unavailable. Application API remains independent.",
      );
      process.exit(1);
    }
  },
);
