import { defineConfig, devices } from "@playwright/test";

import { basePath } from "./lib/site";

const port = process.env.PORT ?? "4181";
const url = `http://localhost:${port}${basePath}/`;

export default defineConfig({
  testDir: "test/browser",
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL: url },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: "bun run preview",
    env: { PORT: port },
    url,
    reuseExistingServer: false,
  },
});
