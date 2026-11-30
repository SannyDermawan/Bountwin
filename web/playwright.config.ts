import { defineConfig } from "@playwright/test";

// Runs against the local demo stack: `anvil` + deployed contracts + `npm run dev` (see README).
export default defineConfig({
  testDir: "e2e",
  timeout: 120_000,
  use: { baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000", viewport: { width: 1280, height: 900 } },
  reporter: [["list"]],
});
