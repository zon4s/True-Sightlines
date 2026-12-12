// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
if (typeof globalThis.window === "undefined") {
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      location: {
        search: "",
        origin: "https://example.com",
      },
      addEventListener: (
        type: string,
        listener: (event: { origin: string; data: unknown }) => void
      ) => {
        if (type === "message") {
          listener({
            origin: "",
            data: {
              id: "OBR_READY",
              data: { ref: "test-ref", userId: "player-1" },
            },
          });
        }
      },
      removeEventListener: () => undefined,
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
    },
  });
}
