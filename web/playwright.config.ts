import { defineConfig } from "@playwright/test";

// Runs against the local demo stack: `anvil` + deployed contracts + `npm run dev` (see README).
export default defineConfig({
  testDir: "e2e",
  // One shared demo server and fixture GitHub: run the flows one after another.
  workers: 1,
  globalSetup: "./e2e/global-setup.ts",
  timeout: 120_000,
  use: { baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000", viewport: { width: 1280, height: 900 } },
  reporter: [["list"]],
});
