import { protectedFile } from "../../src/access/tls.js";
import {
  observeConnectionLoss,
  verifyRuntime,
  verifyPrivileges,
} from "../../src/access/database.js";
import { Pool } from "pg";
import { once } from "node:events";
import { join } from "node:path";
import { writeFileSync } from "node:fs";
import { registry, scope } from "../../src/access/registry.js";
import { Directory, roles } from "./access.js";
import { Backend } from "./backend.js";
import { staffServer } from "./server.js";
if (!process.send) throw new Error("Start the disposable staff demo");
process.once("disconnect", () => process.exit(0));
process.once(
  "message",
  async ({
    file,
    dir,
    reader,
    operator,
    amazon,
  }: {
    file: string;
    dir: string;
    reader: string;
    operator: string;
    amazon?: { until: number; profile: string };
  }) => {
    try {
      const [app, ...extra] = registry(
        JSON.parse(protectedFile(file, 1048576).toString()),
      );
      if (!app || extra.length) throw new Error("One staff scope required");
      const users = new Directory();
      const until = amazon?.until ?? Date.now() + 3600000;
      const login = join(dir, "accounts.json");
      const records = [];
      for (const role of roles)
        if (!amazon || role !== "editor")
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
      const reports = pool(reader),
        controls = pool(operator);
      await verifyRuntime(reports, "reports");
      if (!(await verifyPrivileges(controls, "operator")))
        throw new Error("Unexpected operator grants");
      const backend = new Backend(
        app,
        amazon ? "" : protectedFile(join(dir, "template-token")).toString(),
        reports,
        controls,
        users,
        join(dir, "staff-audit"),
        amazon?.profile,
      );
      const server = staffServer(users, backend);
      const port = amazon ? 3202 : 3102;
      server.listen(port, "127.0.0.1");
      await once(server, "listening");
      console.log(
        (amazon ? "SES login" : "Demo login") +
          " · node scripts/staff-code.mjs '" +
          login.replaceAll("'", String.raw`'\''`) +
          "' " +
          (amazon ? "operations" : "editor"),
      );
      console.log("HodeConnect staff · http://127.0.0.1:" + port);
      process.send?.({ event: "listening", port });
    } catch {
      console.error(
        "Staff demo unavailable. Application API remains independent.",
      );
      process.exit(1);
    }
  },
);
