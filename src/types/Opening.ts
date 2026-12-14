// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
import OBR, { Metadata } from "@owlbear-rodeo/sdk";
import { getPluginId, LEGACY_DYNAMIC_FOG_DOORS_KEY } from "../util/getPluginId";

export const MAX_OPENINGS_PER_WALL = 256;
export const MAX_CONTOUR_INDEX = 64;
export const MAX_CONTOUR_DISTANCE = 1e7;

export interface ContourMarker {
  distance: number;
  index: number;
}

export type OpeningKind = "door" | "window";
export type OpeningDirection = "both" | "up" | "down";
export type BulkOpeningScope = "all" | "locked" | "secret";

export interface Opening {
  id: string;
  kind: OpeningKind;
  start: ContourMarker;
  end: ContourMarker;
  /** Allows light and line of sight to pass through. */
  open: boolean;
  /** Desired passage setting when the opening is open. */
  passable: boolean;
  /** Prevents player interaction and plays a locked sound. */
  locked: boolean;
  /** Hides opening icons from players until cleared by GM. */
  secret: boolean;
  /** Controls bidirectional or one-way passage/vision behavior. */
  direction: OpeningDirection;
}

export type OpeningAction =
  | "toggle-open"
  | "toggle-sight"
  | "toggle-passage"
  | "toggle-locked"
  | "toggle-secret"
  | "set-direction-both"
  | "set-direction-up"
  | "set-direction-down";

export interface OpeningActionResult {
  changed: boolean;
  reason?: "locked" | "secret" | "forbidden" | "closed" | "invalid";
  opening: Opening;
}

export function isWindowKind(kind: OpeningKind): boolean {
  return kind === "window";
}

export function isOpeningPassable(opening: Opening): boolean {
  if (opening.kind === "window") {
    return opening.open && opening.passable;
  }
  return opening.open;
}

export function sameContourMarkers(a: Opening, b: Opening): boolean {
  return (
    a.start.index === b.start.index &&
    a.start.distance === b.start.distance &&
    a.end.index === b.end.index &&
    a.end.distance === b.end.distance
  );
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
  throw new Error("Secure Web Crypto API is unavailable for generating opening ID");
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
    direction: "both",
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
    v.distance >= 0 &&
    v.distance <= MAX_CONTOUR_DISTANCE &&
    typeof v.index === "number" &&
    Number.isInteger(v.index) &&
    v.index >= 0 &&
    v.index <= MAX_CONTOUR_INDEX
  );
}

// Migrates legacy interactive-* kinds into unified door/window types
function normalizeOpeningKind(value: unknown): OpeningKind | null {
  if (value === "door" || value === "interactive-door") {
    return "door";
  }
  if (value === "window" || value === "interactive-window") {
    return "window";
  }
  return null;
}

function normalizeOpeningDirection(value: unknown): OpeningDirection {
  if (value === "up" || value === "down" || value === "both") {
    return value;
  }
  return "both";
}

function parseOpening(value: unknown): Opening | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const raw = value as Record<string, unknown>;
  const kind = normalizeOpeningKind(raw.kind);
  if (
    typeof raw.id !== "string" ||
    raw.id.length === 0 ||
    !kind ||
    !isValidContourMarker(raw.start) ||
    !isValidContourMarker(raw.end)
  ) {
    return null;
  }
  if (
    raw.start.index === raw.end.index &&
    Math.abs(raw.start.distance - raw.end.distance) < 1e-3
  ) {
    return null;
  }

  const open = typeof raw.open === "boolean" ? raw.open : false;
  const passable = isWindowKind(kind)
    ? typeof raw.passable === "boolean"
      ? raw.passable
      : false
    : open;

  return {
    id: raw.id,
    kind,
    start: { distance: raw.start.distance, index: raw.start.index },
    end: { distance: raw.end.distance, index: raw.end.index },
    open,
    passable,
    locked: typeof raw.locked === "boolean" ? raw.locked : false,
    secret: typeof raw.secret === "boolean" ? raw.secret : false,
    direction: normalizeOpeningDirection(raw.direction),
  };
}

// Reads True Sightlines openings or migrates legacy dynamic-fog doors
export function readOpenings(metadata: Metadata): Opening[] {
  const rawOpenings = metadata[getPluginId("openings")];
  if (Array.isArray(rawOpenings)) {
    const parsed: Opening[] = [];
    for (const entry of rawOpenings) {
      if (parsed.length >= MAX_OPENINGS_PER_WALL) {
        break;
      }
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
      if (migrated.length >= MAX_OPENINGS_PER_WALL) {
        break;
      }
      const entry = legacyDoors[i];
      if (typeof entry !== "object" || entry === null) {
        continue;
      }
      const d = entry as Record<string, unknown>;
      if (!isValidContourMarker(d.start) || !isValidContourMarker(d.end)) {
        continue;
      }
      if (
        d.start.index === d.end.index &&
        Math.abs(d.start.distance - d.end.distance) < 1e-3
      ) {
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
        direction: "both",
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
    if (opening.secret) {
      return { changed: false, reason: "secret", opening };
    }
    if (opening.locked) {
      return { changed: false, reason: "locked", opening };
    }
    if (
      action === "toggle-locked" ||
      action === "toggle-secret" ||
      action === "set-direction-both" ||
      action === "set-direction-up" ||
      action === "set-direction-down"
    ) {
      return { changed: false, reason: "forbidden", opening };
    }
  }

  if (
    action === "set-direction-both" ||
    action === "set-direction-up" ||
    action === "set-direction-down"
  ) {
    const nextDirection: OpeningDirection =
      action === "set-direction-up"
        ? "up"
        : action === "set-direction-down"
          ? "down"
          : "both";
    if (opening.direction === nextDirection) {
      return { changed: false, opening };
    }
    return {
      changed: true,
      opening: { ...opening, direction: nextDirection },
    };
  }

  if (action === "toggle-locked") {
    return {
      changed: true,
      opening: { ...opening, locked: !opening.locked },
    };
  }
  if (action === "toggle-secret") {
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
      if (!opening.open) {
        return { changed: false, reason: "closed", opening };
      }
      return {
        changed: true,
        opening: { ...opening, passable: !opening.passable },
      };
    }
    return { changed: false, reason: "invalid", opening };
  }

  // Doors synchronize sight and physical passage together
  if (
    action === "toggle-open" ||
    action === "toggle-sight" ||
    action === "toggle-passage"
  ) {
    const nextOpen = !opening.open;
    return {
      changed: true,
      opening: { ...opening, open: nextOpen, passable: nextOpen },
    };
  }

  return { changed: false, reason: "invalid", opening };
}

export function applyBulkOpeningState(
  openings: Opening[],
  open: boolean,
  scope: BulkOpeningScope
): { openings: Opening[]; changed: boolean } {
  let changed = false;
  const next = openings.map((opening) => {
    const matches =
      scope === "all" ||
      (scope === "locked" && opening.locked) ||
      (scope === "secret" && opening.secret);
    if (!matches) {
      return opening;
    }

    if (isWindowKind(opening.kind)) {
      if (opening.open === open) {
        return opening;
      }
      changed = true;
      return { ...opening, open };
    }

    if (opening.open === open && opening.passable === open) {
      return opening;
    }
    changed = true;
    return { ...opening, open, passable: open };
  });

  return { openings: next, changed };
}

// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
export function intervalsOverlap(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number,
  minGap = 1
): boolean {
  const minA = Math.min(aStart, aEnd);
  const maxA = Math.max(aStart, aEnd);
  const minB = Math.min(bStart, bEnd);
  const maxB = Math.max(bStart, bEnd);
  return Math.max(minA, minB) < Math.min(maxA, maxB) - minGap;
}

function splitIntervalParts(
  startDist: number,
  endDist: number,
  contour?: { closed: boolean; totalLength: number }
): Array<[number, number]> {
  const lo = Math.min(startDist, endDist);
  const hi = Math.max(startDist, endDist);
  if (!contour || !contour.closed || hi - lo <= contour.totalLength * 0.5) {
    return [[lo, hi]];
  }
  const parts: Array<[number, number]> = [];
  if (contour.totalLength - hi > 1e-6) {
    parts.push([hi, contour.totalLength]);
  }
  if (lo > 1e-6) {
    parts.push([0, lo]);
  }
  return parts;
}

// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
export function hasOverlappingOpening(
  existing: Opening[],
  contourIndex: number,
  startDist: number,
  endDist: number,
  contour?: { closed: boolean; totalLength: number }
): boolean {
  const nextParts = splitIntervalParts(startDist, endDist, contour);
  for (const opening of existing) {
    if (
      opening.start.index !== contourIndex ||
      opening.end.index !== contourIndex
    ) {
      continue;
    }
    const existingParts = splitIntervalParts(
      opening.start.distance,
      opening.end.distance,
      contour
    );
    for (const [aStart, aEnd] of existingParts) {
      for (const [bStart, bEnd] of nextParts) {
        if (intervalsOverlap(aStart, aEnd, bStart, bEnd)) {
          return true;
        }
      }
    }
  }
  return false;
}

// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
export async function updateWallOpeningMetadata(
  wallId: string,
  openingId: string,
  action: OpeningAction,
  actorRole: "GM" | "PLAYER"
): Promise<boolean> {
  let didChange = false;
  await OBR.scene.items.updateItems([wallId], (drafts) => {
    const target = drafts[0];
    if (!target) {
      return;
    }
    const nextOpenings = readOpenings(target.metadata);
    const targetIndex = nextOpenings.findIndex((o) => o.id === openingId);
    if (targetIndex < 0) {
      return;
    }
    const result = applyOpeningAction(
      nextOpenings[targetIndex],
      action,
      actorRole
    );
    if (result.changed) {
      nextOpenings[targetIndex] = result.opening;
      target.metadata[getPluginId("openings")] = nextOpenings;
      didChange = true;
    }
  });
  return didChange;
}

// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
export async function deleteWallOpeningMetadata(
  wallId: string,
  openingId: string
): Promise<boolean> {
  let deleted = false;
  await OBR.scene.items.updateItems([wallId], (drafts) => {
    const target = drafts[0];
    if (!target) {
      return;
    }
    const openings = readOpenings(target.metadata);
    const next = openings.filter((o) => o.id !== openingId);
    if (next.length !== openings.length) {
      target.metadata[getPluginId("openings")] = next;
      deleted = true;
    }
  });
  return deleted;
}
