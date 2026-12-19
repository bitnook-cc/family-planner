import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  // One .env at the repository root serves every app.
  envDir: "../..",
  plugins: [
    react(),
    VitePWA({
      strategies: "injectManifest",
      srcDir: "src",
      filename: "sw.ts",
      registerType: "autoUpdate",
      includeAssets: ["homebase-mark.svg", "apple-touch-icon.png"],
      manifest: {
        id: "/",
        name: "Homebase",
        short_name: "Homebase",
        description: "A calm home for family schedules, tasks, lists, and routines.",
        theme_color: "#f6f6fa",
        background_color: "#f6f6fa",
        display: "standalone",
        orientation: "any",
        start_url: "/",
        scope: "/",
        icons: [
          {
            src: "/homebase-192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "/homebase-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any",
          },
        ],
        // Long-press the home-screen icon.
        shortcuts: [
          {
            name: "Add to shopping",
            short_name: "Shopping",
            description: "Add an item to the shopping list",
            url: "/shopping?add=1",
            icons: [{ src: "/homebase-192.png", sizes: "192x192", type: "image/png" }],
          },
          {
            name: "New task",
            short_name: "New task",
            description: "Create a task",
            url: "/tasks?new=1",
            icons: [{ src: "/homebase-192.png", sizes: "192x192", type: "image/png" }],
          },
        ],
        // Share a list or recipe from another app straight into shopping.
        share_target: {
          action: "/share",
          method: "GET",
          params: { title: "title", text: "text", url: "url" },
        },
      },
      devOptions: {
        enabled: true,
        type: "module",
      },
    }),
  ],
  test: {
    exclude: ["tests/browser/**", "node_modules/**", "dist/**"],
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    css: true,
  },
});
