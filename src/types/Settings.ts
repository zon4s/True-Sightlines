// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { Metadata } from "@owlbear-rodeo/sdk";
import { getPluginId } from "../util/getPluginId";
import { isPlainObject } from "../util/isPlainObject";
import { safeGetStorageItem, safeSetStorageItem } from "../util/storage";

export type Language = "en" | "ru";
export type UserLanguagePref = "room" | Language;

export type ClickModifierBinding =
  | "click"
  | "shift-click"
  | "ctrl-click"
  | "alt-click";

export interface RoomSettings {
  interactionDistanceEnabled: boolean;
  interactionDistanceFt: number;
  defaultLanguage: Language;
}

export interface GmControlsSettings {
  doorToggle: ClickModifierBinding;
  doorMenu: ClickModifierBinding;
  windowMenu: ClickModifierBinding;
  windowSightToggle: ClickModifierBinding;
  deleteOpening: ClickModifierBinding;
  doubleClickDelete: boolean;
  doorShortcut: string;
  windowShortcut: string;
  lineShortcut: string;
}

export interface PlayerControlsSettings {
  clickMode: "single" | "double";
  quickInteractShortcut: string;
}

export const ROOM_SETTINGS_KEY = getPluginId("room-settings");
export const SETTINGS_CHANGED_CHANNEL = getPluginId("settings-changed");

const GM_CONTROLS_STORAGE_KEY = getPluginId("gm-controls");
const PLAYER_CONTROLS_STORAGE_KEY = getPluginId("player-controls");
const USER_LANGUAGE_STORAGE_KEY = getPluginId("user-language");

export const DEFAULT_ROOM_SETTINGS: RoomSettings = {
  interactionDistanceEnabled: false,
  interactionDistanceFt: 5,
  defaultLanguage: "en",
};

export const DEFAULT_GM_CONTROLS: GmControlsSettings = {
  doorToggle: "click",
  doorMenu: "shift-click",
  windowMenu: "shift-click",
  windowSightToggle: "click",
  deleteOpening: "alt-click",
  doubleClickDelete: false,
  doorShortcut: "O",
  windowShortcut: "G",
  lineShortcut: "L",
};

export const DEFAULT_PLAYER_CONTROLS: PlayerControlsSettings = {
  clickMode: "single",
  quickInteractShortcut: "E",
};

function isLanguage(value: unknown): value is Language {
  return value === "en" || value === "ru";
}

function isClickModifierBinding(value: unknown): value is ClickModifierBinding {
  return (
    value === "click" ||
    value === "shift-click" ||
    value === "ctrl-click" ||
    value === "alt-click"
  );
}

export function sanitizeDistanceFt(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return DEFAULT_ROOM_SETTINGS.interactionDistanceFt;
  }
  return Math.max(1, value);
}

export function sanitizeShortcut(value: unknown, fallback: string): string {
  if (typeof value !== "string") {
    return fallback;
  }
  const trimmed = value.trim().toUpperCase();
  if (trimmed.length === 0) {
    return "";
  }
  return trimmed.slice(0, 1);
}

export function readRoomSettings(metadata: Metadata): RoomSettings {
  const raw = metadata[ROOM_SETTINGS_KEY];
  if (!isPlainObject(raw)) {
    return { ...DEFAULT_ROOM_SETTINGS };
  }
  return {
    interactionDistanceEnabled:
      typeof raw.interactionDistanceEnabled === "boolean"
        ? raw.interactionDistanceEnabled
        : DEFAULT_ROOM_SETTINGS.interactionDistanceEnabled,
    interactionDistanceFt: sanitizeDistanceFt(raw.interactionDistanceFt),
    defaultLanguage: isLanguage(raw.defaultLanguage)
      ? raw.defaultLanguage
      : DEFAULT_ROOM_SETTINGS.defaultLanguage,
  };
}

export function parseGmControls(raw: unknown): GmControlsSettings {
  if (!isPlainObject(raw)) {
    return { ...DEFAULT_GM_CONTROLS };
  }
  return {
    doorToggle: isClickModifierBinding(raw.doorToggle)
      ? raw.doorToggle
      : DEFAULT_GM_CONTROLS.doorToggle,
    doorMenu: isClickModifierBinding(raw.doorMenu)
      ? raw.doorMenu
      : DEFAULT_GM_CONTROLS.doorMenu,
    windowMenu: isClickModifierBinding(raw.windowMenu)
      ? raw.windowMenu
      : DEFAULT_GM_CONTROLS.windowMenu,
    windowSightToggle: isClickModifierBinding(raw.windowSightToggle)
      ? raw.windowSightToggle
      : DEFAULT_GM_CONTROLS.windowSightToggle,
    deleteOpening: isClickModifierBinding(raw.deleteOpening)
      ? raw.deleteOpening
      : DEFAULT_GM_CONTROLS.deleteOpening,
    doubleClickDelete:
      typeof raw.doubleClickDelete === "boolean"
        ? raw.doubleClickDelete
        : DEFAULT_GM_CONTROLS.doubleClickDelete,
    doorShortcut: sanitizeShortcut(
      raw.doorShortcut,
      DEFAULT_GM_CONTROLS.doorShortcut
    ),
    windowShortcut: sanitizeShortcut(
      raw.windowShortcut,
      DEFAULT_GM_CONTROLS.windowShortcut
    ),
    lineShortcut: sanitizeShortcut(
      raw.lineShortcut,
      DEFAULT_GM_CONTROLS.lineShortcut
    ),
  };
}

export function parsePlayerControls(raw: unknown): PlayerControlsSettings {
  if (!isPlainObject(raw)) {
    return { ...DEFAULT_PLAYER_CONTROLS };
  }
  return {
    clickMode:
      raw.clickMode === "double" || raw.clickMode === "single"
        ? raw.clickMode
        : DEFAULT_PLAYER_CONTROLS.clickMode,
    quickInteractShortcut: sanitizeShortcut(
      raw.quickInteractShortcut,
      DEFAULT_PLAYER_CONTROLS.quickInteractShortcut
    ),
  };
}

// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
export function findGmControlConflicts(gm: GmControlsSettings): string[] {
  const conflicts: string[] = [];

  if (
    gm.doorToggle === gm.doorMenu ||
    gm.doorToggle === gm.deleteOpening ||
    gm.doorMenu === gm.deleteOpening
  ) {
    conflicts.push("doorBindings");
  }

  if (
    gm.windowSightToggle === gm.windowMenu ||
    gm.windowSightToggle === gm.deleteOpening ||
    gm.windowMenu === gm.deleteOpening
  ) {
    conflicts.push("windowBindings");
  }

  const shortcuts = [
    gm.doorShortcut,
    gm.windowShortcut,
    gm.lineShortcut,
  ].filter((s) => s.length > 0);
  if (new Set(shortcuts).size !== shortcuts.length) {
    conflicts.push("toolShortcuts");
  }

  return conflicts;
}

export function parseUserLanguagePref(raw: unknown): UserLanguagePref {
  if (raw === "room" || raw === "en" || raw === "ru") {
    return raw;
  }
  return "room";
}

export function resolveEffectiveLanguage(
  room: RoomSettings,
  userPref: UserLanguagePref
): Language {
  if (userPref === "en" || userPref === "ru") {
    return userPref;
  }
  return room.defaultLanguage;
}

export function matchesMouseBinding(
  event: {
    altKey: boolean;
    shiftKey: boolean;
    ctrlKey: boolean;
    metaKey: boolean;
  },
  binding: ClickModifierBinding
): boolean {
  const hasCtrl = event.ctrlKey || event.metaKey;
  switch (binding) {
    case "click":
      return !event.altKey && !event.shiftKey && !hasCtrl;
    case "shift-click":
      return event.shiftKey && !event.altKey && !hasCtrl;
    case "ctrl-click":
      return hasCtrl && !event.altKey && !event.shiftKey;
    case "alt-click":
      return event.altKey && !event.shiftKey && !hasCtrl;
  }
}

// Local storage helpers guarded for cross-origin iframes and SSR/test environments

export function loadGmControls(): GmControlsSettings {
  const raw = safeGetStorageItem(GM_CONTROLS_STORAGE_KEY);
  if (!raw) {
    return { ...DEFAULT_GM_CONTROLS };
  }
  try {
    return parseGmControls(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_GM_CONTROLS };
  }
}

export function saveGmControls(settings: GmControlsSettings): void {
  safeSetStorageItem(GM_CONTROLS_STORAGE_KEY, JSON.stringify(settings));
}

export function loadPlayerControls(): PlayerControlsSettings {
  const raw = safeGetStorageItem(PLAYER_CONTROLS_STORAGE_KEY);
  if (!raw) {
    return { ...DEFAULT_PLAYER_CONTROLS };
  }
  try {
    return parsePlayerControls(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_PLAYER_CONTROLS };
  }
}

export function savePlayerControls(settings: PlayerControlsSettings): void {
  safeSetStorageItem(PLAYER_CONTROLS_STORAGE_KEY, JSON.stringify(settings));
}

export function loadUserLanguagePref(): UserLanguagePref {
  return parseUserLanguagePref(safeGetStorageItem(USER_LANGUAGE_STORAGE_KEY));
}

export function saveUserLanguagePref(pref: UserLanguagePref): void {
  safeSetStorageItem(USER_LANGUAGE_STORAGE_KEY, pref);
}
