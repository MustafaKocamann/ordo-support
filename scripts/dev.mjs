// npm run dev: fetch anything missing, then start the backend and frontend together.
import { installIfMissing, start } from "./run.mjs";

const backendPort = process.env.SUPPORT_BACKEND_PORT ?? "8780";
const frontendPort = process.env.SUPPORT_FRONTEND_PORT ?? "5180";
const reload = process.env.SUPPORT_NO_RELOAD ? [] : ["--reload", "--reload-dir", "backend"];

installIfMissing();

const children = [
  start("uv", ["run", "uvicorn", "support.main:app_factory", "--factory", "--app-dir", "backend",
    "--host", "127.0.0.1", "--port", backendPort, "--log-level", "warning", ...reload], {
    env: process.env,
  }),
  start("npm", ["run", "dev", "--workspace", "frontend", "--", "--host", "127.0.0.1"], {
    env: { ...process.env, SUPPORT_BACKEND_PORT: backendPort, SUPPORT_FRONTEND_PORT: frontendPort },
  }),
];

console.log(`\nAccountable Support is starting.\nOpen http://localhost:${frontendPort}\n(Press Ctrl+C to stop.)\n`);

let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const c of children) c.kill();
  setTimeout(() => process.exit(code), 300);
}
for (const c of children) c.on("exit", (code) => stop(code ?? 1));
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
