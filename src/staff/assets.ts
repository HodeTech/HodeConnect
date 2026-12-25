import { readFileSync } from "node:fs";
import { join } from "node:path";
export function assets() {
  const pages = new Map();
  for (const name of [
    "index.html",
    "portal.js",
    "shell.js",
    "tasks.js",
    "applications.js",
    "editor.js",
    "style.css",
    "portal.css",
  ]) {
    const bytes = readFileSync(join("staff", name));
    const type = name.endsWith(".css")
      ? "text/css"
      : name.endsWith(".js")
        ? "text/javascript"
        : "text/html";
    pages.set(name === "index.html" ? "/" : "/" + name, { bytes, type });
  }
  return pages;
}
