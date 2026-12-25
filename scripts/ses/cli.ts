import { z } from "zod";
import { decode } from "../../src/shared/json.js";
import { example } from "./example.js";
import { plan, testProfile } from "./plan.js";
import { CheckError, review } from "./review.js";

const usage =
  "Build first with pnpm build. Use ses:example, ses:plan < target.json, ses:test-profile < profile.json, or ses:check APPROVED_SHA256 < review.json. Offline only. Extract the target with jq .target before using ses:plan.";
async function read() {
  const parts: Buffer[] = [];
  let size = 0;
  if (process.stdin.isTTY) throw new CheckError("stdin-required");
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > 524288) throw new CheckError("input-over-512-KiB");
    parts.push(chunk);
  }
  return decode(Buffer.concat(parts));
}

async function execute([command, approved, ...extra]: string[]) {
  if (!extra.length) {
    if (command === "example" && !approved) return example();
    if (command === "plan" && !approved) return plan(await read());
    if (command === "test-profile" && !approved)
      return testProfile(await read());
    if (command === "check" && approved && /^[a-f0-9]{64}$/.test(approved))
      return review(await read(), approved);
  }
  throw new CheckError("usage");
}

if (process.argv.at(-1) === "--help") {
  console.log(usage);
  process.exit(0);
}
try {
  console.log(JSON.stringify(await execute(process.argv.slice(2)), null, 2));
} catch (error) {
  // Never echo account data, untrusted values, arguments or provider errors.
  const [section, field] =
    error instanceof z.ZodError
      ? ((error.issues.find((i) => i.path.length === 0) ?? error.issues[0])
          ?.path ?? [])
      : [];
  const labels =
    section === "observed"
      ? [
          "authorization",
          "account",
          "identity",
          "dns",
          "bindings",
          "feedback",
          "observedAt",
          "planDigest",
        ]
      : ["target", "application"];
  const label = section === "observed" ? field : section;
  const fallback = section === "observed" ? "observed" : "input-or-profile";
  const check =
    error instanceof CheckError
      ? error.message
      : (labels.find((item) => item === label) ?? fallback);
  console.error(
    JSON.stringify({
      status: "blocked",
      authorized: false,
      check,
      help: usage,
    }),
  );
  process.exitCode = 1;
}
