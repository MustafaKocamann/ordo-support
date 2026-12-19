/// <reference types="vitest/config" />
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const backendPort = process.env.SUPPORT_BACKEND_PORT ?? "8780";
const frontendPort = Number(process.env.SUPPORT_FRONTEND_PORT ?? "5180");

export default defineConfig({
  plugins: [react()],
  server: {
    port: frontendPort,
    strictPort: true,
    proxy: { "/api": `http://127.0.0.1:${backendPort}` },
  },
  preview: { port: frontendPort, strictPort: true, proxy: { "/api": `http://127.0.0.1:${backendPort}` } },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test-setup.ts"],
    css: false,
  },
});
