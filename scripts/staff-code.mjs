// Local demo helper only. No access to the application or provider.
import { TOTP, Secret } from "otpauth";
import { readFileSync } from "node:fs";
try {
  const [file, actor] = process.argv.slice(2);
  const record = JSON.parse(readFileSync(file, "utf8")).find(
    (x) => x.actor === actor,
  );
  const otp = new TOTP({ secret: Secret.fromBase32(record.secret) });
  console.log(
    "User",
    actor,
    "\nPassword",
    record.password,
    "\nCode",
    otp.generate(),
    "\nValid for",
    Math.ceil(otp.remaining() / 1000),
    "s",
  );
} catch {
  console.error(
    "Choose editor, operations, support or finance for the current disposable demo.",
  );
  process.exitCode = 1;
}
