// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { Metadata } from "@owlbear-rodeo/sdk";
import { getPluginId, LEGACY_DYNAMIC_FOG_DOORS_KEY } from "../util/getPluginId";

export interface ContourMarker {
  distance: number;
  index: number;
}

export type OpeningKind =
  | "door"
  | "window"
  | "interactive-door"
  | "interactive-window";

export interface Opening {
  id: string;
  kind: OpeningKind;
  start: ContourMarker;
  end: ContourMarker;
  /** Allows light and line of sight to pass through. */
  open: boolean;
  /** Allows tokens to move through physically. */
  passable: boolean;
  /** Prevents player interaction and plays a locked sound. */
  locked: boolean;
  /** Hides interactive opening icons from players until cleared by GM. */
  secret: boolean;
}

export type OpeningAction =
  | "toggle-open"
  | "toggle-sight"
  | "toggle-passage"
  | "toggle-locked"
  | "toggle-secret";

export interface OpeningActionResult {
  changed: boolean;
  reason?: "locked" | "secret" | "forbidden" | "invalid";
  opening: Opening;
}

export function isInteractiveKind(kind: OpeningKind): boolean {
  return kind === "interactive-door" || kind === "interactive-window";
}

export function isWindowKind(kind: OpeningKind): boolean {
  return kind === "window" || kind === "interactive-window";
}

export function generateOpeningId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.getRandomValues === "function"
  ) {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(
      ""
    );
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  return `op-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createOpening(
  kind: OpeningKind,
  start: ContourMarker,
  end: ContourMarker,
  id: string = generateOpeningId()
): Opening {
  const windowType = isWindowKind(kind);
  return {
    id,
    kind,
    start,
    end,
    open: windowType,
    passable: false,
    locked: false,
    secret: false,
  };
}

function isValidContourMarker(value: unknown): value is ContourMarker {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const v = value as Record<string, unknown>;
  return (
    typeof v.distance === "number" &&
    Number.isFinite(v.distance) &&
    typeof v.index === "number" &&
    Number.isInteger(v.index) &&
    v.index >= 0
  );
}

function isOpeningKind(value: unknown): value is OpeningKind {
  return (
    value === "door" ||
    value === "window" ||
    value === "interactive-door" ||
    value === "interactive-window"
  );
}

function parseOpening(value: unknown): Opening | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const raw = value as Record<string, unknown>;
  if (
    typeof raw.id !== "string" ||
    raw.id.length === 0 ||
    !isOpeningKind(raw.kind) ||
    !isValidContourMarker(raw.start) ||
    !isValidContourMarker(raw.end)
  ) {
    return null;
  }

  const open = typeof raw.open === "boolean" ? raw.open : false;
  const passable = isWindowKind(raw.kind)
    ? typeof raw.passable === "boolean"
      ? raw.passable
      : false
    : open;

  return {
    id: raw.id,
    kind: raw.kind,
    start: { distance: raw.start.distance, index: raw.start.index },
    end: { distance: raw.end.distance, index: raw.end.index },
    open,
    passable,
    locked: typeof raw.locked === "boolean" ? raw.locked : false,
    secret: typeof raw.secret === "boolean" ? raw.secret : false,
  };
}

// Reads True Sightlines openings or migrates legacy dynamic-fog doors in memory
export function readOpenings(metadata: Metadata): Opening[] {
  const rawOpenings = metadata[getPluginId("openings")];
  if (Array.isArray(rawOpenings)) {
    const parsed: Opening[] = [];
    for (const entry of rawOpenings) {
      const opening = parseOpening(entry);
      if (opening) {
        parsed.push(opening);
      }
    }
    return parsed;
  }

  const legacyDoors = metadata[LEGACY_DYNAMIC_FOG_DOORS_KEY];
  if (Array.isArray(legacyDoors)) {
    const migrated: Opening[] = [];
    for (let i = 0; i < legacyDoors.length; i++) {
      const entry = legacyDoors[i];
      if (typeof entry !== "object" || entry === null) {
        continue;
      }
      const d = entry as Record<string, unknown>;
      if (!isValidContourMarker(d.start) || !isValidContourMarker(d.end)) {
        continue;
      }
      const open = typeof d.open === "boolean" ? d.open : false;
      migrated.push({
        id: `legacy-door-${i}`,
        kind: "door",
        start: { distance: d.start.distance, index: d.start.index },
        end: { distance: d.end.distance, index: d.end.index },
        open,
        passable: open,
        locked: false,
        secret: false,
      });
    }
    return migrated;
  }

  return [];
}

export function applyOpeningAction(
  opening: Opening,
  action: OpeningAction,
  actorRole: "GM" | "PLAYER"
): OpeningActionResult {
  if (actorRole === "PLAYER") {
    if (!isInteractiveKind(opening.kind)) {
      return { changed: false, reason: "forbidden", opening };
    }
    if (opening.secret) {
      return { changed: false, reason: "secret", opening };
    }
    if (opening.locked) {
      return { changed: false, reason: "locked", opening };
    }
    if (action === "toggle-locked" || action === "toggle-secret") {
      return { changed: false, reason: "forbidden", opening };
    }
  }

  if (action === "toggle-locked" || action === "toggle-secret") {
    if (!isInteractiveKind(opening.kind)) {
      return { changed: false, reason: "invalid", opening };
    }
    if (action === "toggle-locked") {
      return {
        changed: true,
        opening: { ...opening, locked: !opening.locked },
      };
    }
    return {
      changed: true,
      opening: { ...opening, secret: !opening.secret },
    };
  }

  if (isWindowKind(opening.kind)) {
    if (action === "toggle-sight" || action === "toggle-open") {
      return {
        changed: true,
        opening: { ...opening, open: !opening.open },
      };
    }
    if (action === "toggle-passage") {
      return {
        changed: true,
        opening: { ...opening, passable: !opening.passable },
      };
    }
    return { changed: false, reason: "invalid", opening };
  }

  // Doors synchronize sight and physical passage together
  if (action === "toggle-open" || action === "toggle-sight" || action === "toggle-passage") {
    const nextOpen = !opening.open;
    return {
      changed: true,
      opening: { ...opening, open: nextOpen, passable: nextOpen },
    };
  }

  return { changed: false, reason: "invalid", opening };
}
