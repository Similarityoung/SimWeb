import { availableParallelism } from "node:os";
import { defineConfig, devices } from "@playwright/test";
import { GUIDANCE_SPECS } from "./playwright.guidance.config";

const port = process.env.PLAYWRIGHT_PORT ?? "3100";
const baseURL = `http://127.0.0.1:${port}`;

export const CORE_E2E_SPECS = [
  "e2e/answer-stream.spec.ts",
  "e2e/directory.spec.ts",
] as const;

export default defineConfig({
  testDir: "./tests",
  testMatch: ["ui/**/*.spec.ts", ...GUIDANCE_SPECS, ...CORE_E2E_SPECS],
  fullyParallel: true,
  workers: process.env.CI
    ? Math.max(2, Math.min(4, availableParallelism() - 1))
    : 2,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "desktop",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1280, height: 800 },
      },
    },
    {
      name: "mobile",
      use: { ...devices["iPhone 13"], defaultBrowserType: "chromium" },
    },
  ],
  webServer: {
    command: `npm run start -- --hostname 127.0.0.1 --port ${port}`,
    url: baseURL,
    reuseExistingServer: !process.env.CI && !process.env.PLAYWRIGHT_PORT,
    timeout: 60_000,
  },
});
