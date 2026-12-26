import { protectedFile } from "../dist/src/access/tls.js";
import { decode } from "../dist/src/shared/json.js";
import { fleet } from "../dist/src/platform/fleet.js";
try {
  const args = process.argv.slice(2);
  if (args.length !== 2) throw Error();
  const [input, authority] = args.map((p) => decode(protectedFile(p, 1048576)));
  console.log(JSON.stringify(fleet(input, authority), null, 2));
} catch {
  console.error(
    "Installation review failed. Verify the independent identity list, application boundaries, shared capacity and plan versions.",
  );
  process.exitCode = 1;
}
