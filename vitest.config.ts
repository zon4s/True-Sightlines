// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    setupFiles: ["./tests/setup.ts"],
    environment: "node",
  },
});
