import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "./scripts/review", testMatch: "review.e2e.ts", workers: 1, timeout: 120000,
  expect: { timeout: 30000 }, outputDir: ".notebooks/review-browser-results",
  reporter: [["list"], ["json", { outputFile: ".notebooks/review-browser-report.json" }]],
  use: { baseURL: "http://localhost:3212", screenshot: "only-on-failure", trace: "retain-on-failure" },
  projects: [{ name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 1000 } } },
    { name: "phone", use: { ...devices["iPhone 13"], defaultBrowserType: "chromium" } }],
});
