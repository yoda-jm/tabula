import { defineConfig, devices } from "@playwright/test";

// The tests in e2e/ drive the real programs in a real browser: tabula with
// the GUI built in (`make build`), connected to tabula-emu. Ports of their
// own, so a tabula in use on this machine is left alone.
//
// CHROMIUM=/path/to/chrome uses a browser already installed instead of the
// one from `npx playwright install chromium`.
export default defineConfig({
  testDir: "e2e",
  workers: 1, // one console for all of them
  timeout: 60_000,
  expect: { timeout: 15_000 },
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [["list"], ["github"], ["html", { open: "never" }]] : "list",
  use: {
    trace: "retain-on-failure",
    // the full browser: the "headless shell" Playwright takes by default has no
    // page warning about a certificate, which https.spec.ts goes through
    channel: "chromium",
    launchOptions: { executablePath: process.env.CHROMIUM },
  },
  projects: [{ name: "phone", use: devices["Pixel 7"] }],
  webServer: [
    {
      name: "emulator",
      command: "../bin/tabula-emu -listen 127.0.0.1:10123 -http 127.0.0.1:8132 -scene ../testdata/scenes/demo.scn",
      url: "http://127.0.0.1:8132",
    },
    {
      // on every address: a phone does not come from this machine's loopback
      name: "tabula",
      command: 'd=$(mktemp -d) && exec ../bin/tabula -http :8133 -https :8543 -console 127.0.0.1:10123 -access "$d/access.json" -sessions "$d/sessions" -scenes "$d/scenes"',
      url: "http://127.0.0.1:8133/api/status",
      gracefulShutdown: { signal: "SIGTERM", timeout: 5000 },
    },
  ],
});
