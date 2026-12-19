import { mkdirSync, rmSync } from "node:fs";

// A fresh database for every run, so the app seeds it on start.
export default function globalSetup() {
  rmSync("e2e/.tmp", { recursive: true, force: true });
  mkdirSync("e2e/.tmp", { recursive: true });
}
