import { readFileSync } from "node:fs";
import { join } from "node:path";
export function assets() {
  const pages = new Map();
  for (const name of [
    "index.html",
    "portal.js",
    "shell.js",
    "tasks.js",
    "usage.js",
    "studio.js",
    "applications.js",
    "providers.js",
    "dashboard.js",
    "style.css",
    "portal.css",
  ]) {
    const bytes = readFileSync(join("staff", name));
    const type = { css: "text/css", js: "text/javascript", html: "text/html" }[
      name.split(".").at(-1)!
    ];
    if (!type) throw new Error("Unknown portal asset type");
    pages.set(name === "index.html" ? "/" : "/" + name, { bytes, type });
  }
  return pages;
}
