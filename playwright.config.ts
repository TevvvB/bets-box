import { defineConfig, devices } from "@playwright/test";

const databaseUrl = "postgresql://betsbox:betsbox@127.0.0.1:5432/betsbox_e2e";
const port = 3025;

export default defineConfig({
  testDir: "e2e",
  timeout: 180_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    launchOptions: {
      executablePath: process.env.CHROME_PATH ?? "/usr/local/bin/google-chrome",
    },
    ...devices["Desktop Chrome"],
  },
  webServer: {
    command: `ALLOW_DEV_LOGIN=1 DATABASE_URL=${databaseUrl} npx next start -p ${port}`,
    url: `http://127.0.0.1:${port}/login`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
