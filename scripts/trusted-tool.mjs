import { existsSync, realpathSync, lstatSync } from "node:fs";
import { dirname, join, sep } from "node:path";

// Only the operator's or system's installed tools may receive privileged input.
export function trustedTool(name) {
  if (!["gh", "docker", "age", "tofu"].includes(name))
    throw new Error("Unsupported tool");
  const file = ["/usr/bin", "/usr/local/bin", "/opt/homebrew/bin"]
    .map((dir) => join(dir, name))
    .find(existsSync);
  if (!file)
    throw new Error("Install " + name + " in a supported system location");
  const target = realpathSync(file);
  if (target.startsWith(realpathSync(".") + sep) || !lstatSync(target).isFile())
    throw new Error("Unexpected tool location");
  for (const item of new Set([target, dirname(target), dirname(file)])) {
    const stat = lstatSync(item);
    if (![0, process.getuid()].includes(stat.uid) || stat.mode & 0o022)
      throw new Error("Check ownership and permissions of " + name);
  }
  return target;
}
