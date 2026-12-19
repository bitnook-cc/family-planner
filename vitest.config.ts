import { defineConfig } from "vitest/config";

// Edge Function helpers live outside the apps; their tests run from the repository root.
export default defineConfig({
  test: {
    include: ["supabase/functions/**/*.test.ts"],
    environment: "node",
  },
});
