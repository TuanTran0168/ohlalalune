import { defineConfig, devices } from "@playwright/test";

import base from "./playwright.config";

/** Measures drawing and sound with a real graphics card; alone, so nothing slows it. */
export default defineConfig({
  ...base,
  testDir: "tests/measure",
  outputDir: "test-results/measure",
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  projects: [{ name: "desktop", use: { ...devices["Desktop Chrome"] } }],
  use: {
    ...base.use,
    launchOptions: {
      args: [
        "--enable-gpu",
        "--ignore-gpu-blocklist",
        "--mute-audio",
        ...(process.platform === "win32" ? ["--use-angle=d3d11"] : []),
      ],
    },
  },
});
