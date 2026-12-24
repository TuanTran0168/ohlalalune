import { defineConfig, devices } from "@playwright/test";

/** Runs against the whole local stack, with the real YouTube and real voice. */
export default defineConfig({
  testDir: "tests/stack",
  outputDir: "test-results/stack",
  timeout: 150_000,
  expect: { timeout: 12_000 },
  reporter: "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: process.env.LOUNGE_ADDRESS ?? "http://localhost:42300",
    locale: "vi-VN",
    timezoneId: "Asia/Ho_Chi_Minh",
    actionTimeout: 15_000,
    permissions: ["microphone"],
    launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--mute-audio"] },
  },
});
