// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)

const memoryStorage = new Map<string, string>();

// Guard property lookup itself because cross-origin iframes can throw SecurityError on localStorage access.
function getWebStorage(): Storage | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

export function safeGetStorageItem(key: string): string | null {
  const storage = getWebStorage();
  if (storage) {
    try {
      const value = storage.getItem(key);
      if (value !== null) {
        return value;
      }
    } catch {
      // Fall through to in-memory session storage when third-party storage is blocked.
    }
  }
  return memoryStorage.get(key) ?? null;
}

export function safeSetStorageItem(key: string, value: string): void {
  memoryStorage.set(key, value);
  const storage = getWebStorage();
  if (!storage) {
    return;
  }
  try {
    storage.setItem(key, value);
  } catch {
    // Keep value in memoryStorage for the active iframe session when localStorage quota/access fails.
  }
}
