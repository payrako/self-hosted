import { defineConfig } from "@playwright/test";
process.loadEnvFile(".env");
export default defineConfig({
  testDir: "./test",
  workers: 1,
  timeout: 45000,
  retries: 0,
  use: {
    baseURL:
      "http://127.0.0.1:" +
      Number(process.env.PAYRAKO_TEST_DASHBOARD_PORT || 4601),
    trace: "off",
    screenshot: "off",
  },
});
