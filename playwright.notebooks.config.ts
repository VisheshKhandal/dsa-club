import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "./scripts/notebooks", testMatch: "reader.e2e.ts", workers: 1, timeout: 90000,
  expect: { timeout: 20000 },
  outputDir: ".notebooks/browser-results", reporter: [["list"], ["json", { outputFile: ".notebooks/browser-report.json" }]],
  use: { baseURL: process.env.NOTEBOOK_QA_URL || "http://localhost:3210", trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [{ name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 1000 } } },
    { name: "phone", use: { ...devices["iPhone 13"], defaultBrowserType: "chromium" } }],
});
