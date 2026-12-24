import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:8941";

export default defineConfig({
  testDir: ".",
  timeout: 45_000,
  expect: { timeout: 12_000 },
  use: { baseURL, actionTimeout: 12_000, viewport: { width: 1280, height: 860 } },
  webServer: {
    command: "npx vite preview --config demo/vite.config.ts --host 127.0.0.1 --port 8941 --strictPort",
    cwd: "..",
    url: baseURL,
  },
});
