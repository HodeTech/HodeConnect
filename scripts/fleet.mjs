import { protectedFile } from "../dist/src/access/tls.js";
import { decode } from "../dist/src/shared/json.js";
import { fleet } from "../dist/src/platform/fleet.js";
let hint = "Usage: node scripts/fleet.mjs <products.json> <assignments.json>";
try {
  const args = process.argv.slice(2);
  if (args.length !== 2)
    throw new Error("Expected product and assignment files");
  hint = "Check permissions and JSON in the protected product list.";
  const input = decode(protectedFile(args[0], 1048576));
  hint = "Check permissions and JSON in the protected assignment list.";
  const authority = decode(protectedFile(args[1], 1048576));
  hint =
    "Verify each plan against the matching identity, peer, API and metrics ports. Check hostnames, shared capacity and product isolation.";
  console.log(JSON.stringify(fleet(input, authority), null, 2));
} catch {
  console.error("Installation review failed.", hint);
  process.exitCode = 1;
}
