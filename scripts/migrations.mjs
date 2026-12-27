import { createHash } from "node:crypto";
import { canonicalize } from "json-canonicalize";
export const files = [
  ...Array.from(
    { length: 10 },
    (_, i) => "db/" + String(i + 1).padStart(3, "0") + ".sql",
  ),
  "db/staff/001.sql",
  "db/staff/002.sql",
  "db/staff/003.sql",
  "db/011.sql",
  "db/staff/004.sql",
  "db/012.sql",
  "db/013.sql",
  "db/014.sql",
  "db/015.sql",
  "db/roles.sql",
  "db/staff/roles.sql",
  "db/reports.sql",
  "db/operator.sql",
];
export const migrationCount = files.indexOf("db/roles.sql");
export function migrations(read) {
  const sql = files.map((path) => read(path));
  const digest = (value) => createHash("sha256").update(value).digest("hex");
  const checksum = sql.map(digest);
  const bundle = digest(
    canonicalize(
      Object.fromEntries(files.map((name, i) => [name, checksum[i]])),
    ),
  );
  return { sql, checksum, bundle };
}
