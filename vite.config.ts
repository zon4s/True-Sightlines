// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { defineConfig } from "vite";
import { resolve } from "path";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: "/True-Sightlines/",
  plugins: [react()],
  server: {
    cors: {
      origin: "https://www.owlbear.rodeo",
    },
  },
  preview: {
    cors: {
      origin: "https://www.owlbear.rodeo",
    },
  },
  build: {
    assetsInlineLimit: 0,
    rollupOptions: {
      input: {
        menu: resolve(__dirname, "menu.html"),
        openingMenu: resolve(__dirname, "opening-menu.html"),
        settings: resolve(__dirname, "settings.html"),
        background: resolve(__dirname, "background.html"),
      },
    },
  },
});
