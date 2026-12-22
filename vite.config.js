import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
export default defineConfig({
  base: "./",
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      manifest: {
        name: "Routine · 나의 캐릭터, 나의 하루",
        short_name: "Routine",
        description: "캐릭터와 이야기하며 오늘의 습관을 기록해요.",
        lang: "ko",
        start_url: "./",
        scope: "./",
        display: "standalone",
        background_color: "#fbf8f6",
        theme_color: "#68456d",
        icons: [192, 512].map((n) => ({
          src: "icon-" + n + ".png",
          sizes: n + "x" + n,
          type: "image/png",
        })),
      },
      workbox: {
        navigateFallback: "index.html",
        navigateFallbackDenylist: [/^\/api\//],
        globPatterns: ["**/*.{js,css,html,svg,png,webmanifest}"],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
});
