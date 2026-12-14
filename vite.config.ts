// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
import { defineConfig, Plugin } from "vite";
import { resolve } from "path";

function devHmrCspPlugin(): Plugin {
  return {
    name: "dev-hmr-csp",
    apply: "serve",
    transformIndexHtml(html) {
      return html.replace(
        "connect-src 'self';",
        "connect-src 'self' ws: wss:;"
      );
    },
  };
}

export default defineConfig({
  base: "/True-Sightlines/",
  plugins: [devHmrCspPlugin()],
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
