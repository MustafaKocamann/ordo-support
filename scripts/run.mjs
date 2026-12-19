// Small helpers shared by the npm scripts. Works the same on Mac, Linux and Windows.
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const shell = process.platform === "win32";

export function run(cmd, args, opts = {}) {
  return spawnSync(cmd, args, { cwd: root, stdio: "inherit", shell, ...opts });
}

export function start(cmd, args, opts = {}) {
  return spawn(cmd, args, { cwd: root, stdio: "inherit", shell, ...opts });
}

export function requireTool(name, hint) {
  const r = spawnSync(name, ["--version"], { stdio: "ignore", shell });
  if (r.status !== 0) {
    console.error(`\n${name} is needed but was not found. ${hint}\n`);
    process.exit(1);
  }
}

export function installIfMissing() {
  requireTool("uv", "Install it from https://docs.astral.sh/uv/ and try again.");
  if (!existsSync(resolve(root, "node_modules"))) {
    console.log("First run: installing the frontend packages…");
    if (run("npm", ["install"]).status !== 0) process.exit(1);
  }
  if (!existsSync(resolve(root, ".venv"))) console.log("First run: installing the backend packages…");
  if (run("uv", ["sync", "--quiet"]).status !== 0) process.exit(1);
}
