import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/browser",
  use: { baseURL: "http://127.0.0.1:5174", trace: "retain-on-failure" },
  projects: [
    { name: "phone", use: { ...devices["Pixel 7"] } },
    { name: "tablet", use: { viewport: { width: 1080, height: 1920 } } },
  ],
  // The built app in demo mode: no backend, recipes kept in the browser.
  webServer: { command: "pnpm build && pnpm preview --host 0.0.0.0 --port 5174", url: "http://127.0.0.1:5174", timeout: 120000, reuseExistingServer: false, env: { VITE_SUPABASE_URL: "", VITE_SUPABASE_PUBLISHABLE_KEY: "" } },
});
