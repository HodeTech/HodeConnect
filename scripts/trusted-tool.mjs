import { existsSync, realpathSync, lstatSync } from "node:fs";
import { execFileSync } from "node:child_process";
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
  // macOS Docker can be a multi-call executable. Async execFile ignores
  // argv0 and needs the validated docker entry point to select the applet.
  return name === "docker" && process.platform === "darwin" ? file : target;
}

// Resolve once, then pin the endpoint on every invocation, including cleanup.
// A remote daemon must never receive build inputs or lab credentials.
export function localDocker() {
  const file = trustedTool("docker");
  const env = {
    HOME: process.env.HOME,
    PATH: "/usr/bin:/bin:/usr/local/bin:/opt/homebrew/bin",
    DOCKER_DEFAULT_PLATFORM: process.env.DOCKER_DEFAULT_PLATFORM,
  };
  const host =
    process.env.DOCKER_HOST ??
    execFileSync(
      file,
      ["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"],
      { argv0: "docker", env, encoding: "utf8", timeout: 5000 },
    ).trim();
  if (!host.startsWith("unix:///"))
    throw new Error("A local Docker socket is required");
  const socket = realpathSync(host.slice(7));
  const info = lstatSync(socket);
  if (
    !info.isSocket() ||
    ![0, process.getuid()].includes(info.uid) ||
    info.mode & 0o002 ||
    socket.startsWith(realpathSync(".") + sep)
  )
    throw new Error("A local Docker socket is required");
  return { file, env: { ...env, DOCKER_HOST: "unix://" + socket } };
}
