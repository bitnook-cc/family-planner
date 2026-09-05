import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/browser",
  use: { baseURL: "http://127.0.0.1:5173", trace: "retain-on-failure" },
  projects: [
    { name: "phone", use: { ...devices["Pixel 7"] } },
    { name: "wall-portrait", use: { viewport: { width: 1080, height: 1920 } } },
    { name: "wall-landscape", use: { viewport: { width: 1920, height: 1080 } } },
  ],
  webServer: { command: "pnpm dev --host 0.0.0.0", url: "http://127.0.0.1:5173", reuseExistingServer: false, env: { VITE_SUPABASE_URL: "", VITE_SUPABASE_PUBLISHABLE_KEY: "" } },
});
