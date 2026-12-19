import { defineConfig } from "@playwright/test";

// The tests start the app themselves, on their own ports and with their own database.
const frontend = 5190;
const backend = 8790;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  use: { baseURL: `http://localhost:${frontend}`, channel: "chrome", trace: "off" },
  globalSetup: "./e2e/global-setup.ts",
  webServer: {
    command: "node scripts/dev.mjs",
    url: `http://localhost:${frontend}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      SUPPORT_FRONTEND_PORT: String(frontend),
      SUPPORT_BACKEND_PORT: String(backend),
      SUPPORT_DB: "e2e/.tmp/e2e.db",
      SUPPORT_NO_RELOAD: "1",
    },
  },
});
