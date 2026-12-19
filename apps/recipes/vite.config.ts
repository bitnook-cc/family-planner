import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // One .env at the repository root serves every app.
  envDir: "../..",
  plugins: [react()],
  test: {
    exclude: ["tests/browser/**", "node_modules/**", "dist/**"],
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    css: true,
  },
});
