import { defineConfig, devices } from "@playwright/test";

/**
 * E2E config. Defaults to Vite's dev server on 5173; point E2E_BASE_URL at a
 * running docker-compose stack instead to exercise a real backend.
 */
export default defineConfig({
  testDir: "./e2e",
  // Above Playwright's 30s default: the workflow specs wait out the inference
  // job's polling fallback, and a cold CI run also pays Vite's first-request
  // compile on top of that.
  timeout: 60_000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:5173",
    // The production test brings a certificate of its own.
    ignoreHTTPSErrors: Boolean(process.env.E2E_PRODUCTION),
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        launchOptions: {
          // A fake capture device, so the dictation spec's real
          // getUserMedia/MediaRecorder path has something to record. CI runners
          // have no microphone, and a prompt would block the run.
          args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
          // Pin to the sandbox's pre-installed Chromium build when present,
          // instead of the revision this @playwright/test version would
          // otherwise try to download (which network policy may block).
          ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
            ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }
            : {}),
        },
      },
    },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "npm run dev",
        port: 5173,
        reuseExistingServer: !process.env.CI,
      },
});
