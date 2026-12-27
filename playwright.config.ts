import { defineConfig, devices } from "@playwright/test";

const PORT = 3103;
const PHONE_SPECS = "**/*.phone.e2e.ts";

/**
 * End-to-end tests against the production build: run `bun run build` first.
 * The files are named *.e2e.ts, so `bun test` does not pick them up.
 */
export default defineConfig({
  forbidOnly: Boolean(process.env.CI),
  fullyParallel: true,
  projects: [
    {
      name: "desktop",
      testIgnore: PHONE_SPECS,
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "phone",
      testMatch: PHONE_SPECS,
      use: { ...devices["Pixel 7"] },
    },
  ],
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  retries: process.env.CI ? 1 : 0,
  testDir: "e2e",
  testMatch: "**/*.e2e.ts",
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: "sk-SK",
    // Only the offline spec runs the service worker; elsewhere it could answer with a cached page.
    serviceWorkers: "block",
    timezoneId: "Europe/Bratislava",
    trace: "retain-on-failure",
  },
  webServer: {
    command: `bun run start --port ${PORT}`,
    env: { TELEGRAM_BOT_TOKEN: "e2e", TELEGRAM_CHAT_ID: "e2e" },
    // A server left from an earlier build would test old code.
    reuseExistingServer: false,
    url: `http://localhost:${PORT}/bulk`,
  },
  workers: process.env.CI ? 2 : undefined,
});
