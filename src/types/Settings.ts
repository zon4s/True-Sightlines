// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { Metadata } from "@owlbear-rodeo/sdk";
import { getPluginId } from "../util/getPluginId";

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
  if (typeof raw !== "object" || raw === null) {
    return { ...DEFAULT_ROOM_SETTINGS };
  }
  const obj = raw as Record<string, unknown>;
  return {
    interactionDistanceEnabled:
      typeof obj.interactionDistanceEnabled === "boolean"
        ? obj.interactionDistanceEnabled
        : DEFAULT_ROOM_SETTINGS.interactionDistanceEnabled,
    interactionDistanceFt: sanitizeDistanceFt(obj.interactionDistanceFt),
    defaultLanguage: isLanguage(obj.defaultLanguage)
      ? obj.defaultLanguage
      : DEFAULT_ROOM_SETTINGS.defaultLanguage,
  };
}

export function parseGmControls(raw: unknown): GmControlsSettings {
  if (typeof raw !== "object" || raw === null) {
    return { ...DEFAULT_GM_CONTROLS };
  }
  const obj = raw as Record<string, unknown>;
  return {
    doorToggle: isClickModifierBinding(obj.doorToggle)
      ? obj.doorToggle
      : DEFAULT_GM_CONTROLS.doorToggle,
    doorMenu: isClickModifierBinding(obj.doorMenu)
      ? obj.doorMenu
      : DEFAULT_GM_CONTROLS.doorMenu,
    windowMenu: isClickModifierBinding(obj.windowMenu)
      ? obj.windowMenu
      : DEFAULT_GM_CONTROLS.windowMenu,
    windowSightToggle: isClickModifierBinding(obj.windowSightToggle)
      ? obj.windowSightToggle
      : DEFAULT_GM_CONTROLS.windowSightToggle,
    deleteOpening: isClickModifierBinding(obj.deleteOpening)
      ? obj.deleteOpening
      : DEFAULT_GM_CONTROLS.deleteOpening,
    doubleClickDelete:
      typeof obj.doubleClickDelete === "boolean"
        ? obj.doubleClickDelete
        : DEFAULT_GM_CONTROLS.doubleClickDelete,
    doorShortcut: sanitizeShortcut(
      obj.doorShortcut,
      DEFAULT_GM_CONTROLS.doorShortcut
    ),
    windowShortcut: sanitizeShortcut(
      obj.windowShortcut,
      DEFAULT_GM_CONTROLS.windowShortcut
    ),
    lineShortcut: sanitizeShortcut(
      obj.lineShortcut,
      DEFAULT_GM_CONTROLS.lineShortcut
    ),
  };
}

export function parsePlayerControls(raw: unknown): PlayerControlsSettings {
  if (typeof raw !== "object" || raw === null) {
    return { ...DEFAULT_PLAYER_CONTROLS };
  }
  const obj = raw as Record<string, unknown>;
  return {
    clickMode:
      obj.clickMode === "double" || obj.clickMode === "single"
        ? obj.clickMode
        : DEFAULT_PLAYER_CONTROLS.clickMode,
    quickInteractShortcut: sanitizeShortcut(
      obj.quickInteractShortcut,
      DEFAULT_PLAYER_CONTROLS.quickInteractShortcut
    ),
  };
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

// Local storage helpers guarded for SSR/test environments

export function loadGmControls(): GmControlsSettings {
  if (typeof localStorage === "undefined") {
    return { ...DEFAULT_GM_CONTROLS };
  }
  try {
    const raw = localStorage.getItem(GM_CONTROLS_STORAGE_KEY);
    return raw ? parseGmControls(JSON.parse(raw)) : { ...DEFAULT_GM_CONTROLS };
  } catch {
    return { ...DEFAULT_GM_CONTROLS };
  }
}

export function saveGmControls(settings: GmControlsSettings): void {
  if (typeof localStorage === "undefined") {
    return;
  }
  localStorage.setItem(GM_CONTROLS_STORAGE_KEY, JSON.stringify(settings));
}

export function loadPlayerControls(): PlayerControlsSettings {
  if (typeof localStorage === "undefined") {
    return { ...DEFAULT_PLAYER_CONTROLS };
  }
  try {
    const raw = localStorage.getItem(PLAYER_CONTROLS_STORAGE_KEY);
    return raw
      ? parsePlayerControls(JSON.parse(raw))
      : { ...DEFAULT_PLAYER_CONTROLS };
  } catch {
    return { ...DEFAULT_PLAYER_CONTROLS };
  }
}

export function savePlayerControls(settings: PlayerControlsSettings): void {
  if (typeof localStorage === "undefined") {
    return;
  }
  localStorage.setItem(PLAYER_CONTROLS_STORAGE_KEY, JSON.stringify(settings));
}

export function loadUserLanguagePref(): UserLanguagePref {
  if (typeof localStorage === "undefined") {
    return "room";
  }
  return parseUserLanguagePref(
    localStorage.getItem(USER_LANGUAGE_STORAGE_KEY)
  );
}

export function saveUserLanguagePref(pref: UserLanguagePref): void {
  if (typeof localStorage === "undefined") {
    return;
  }
  localStorage.setItem(USER_LANGUAGE_STORAGE_KEY, pref);
}
