// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { describe, expect, it } from "vitest";
import { t } from "../src/i18n/translations";
import {
  DEFAULT_GM_CONTROLS,
  DEFAULT_PLAYER_CONTROLS,
  DEFAULT_ROOM_SETTINGS,
  matchesMouseBinding,
  parseGmControls,
  parsePlayerControls,
  readRoomSettings,
  resolveEffectiveLanguage,
  ROOM_SETTINGS_KEY,
  sanitizeDistanceFt,
} from "../src/types/Settings";

describe("Settings, bindings, and i18n", () => {
  it("sanitizes interaction distance with minimum 1 ft and no upper cap", () => {
    expect(sanitizeDistanceFt(0)).toBe(1);
    expect(sanitizeDistanceFt(-20)).toBe(1);
    expect(sanitizeDistanceFt(1)).toBe(1);
    expect(sanitizeDistanceFt(5000)).toBe(5000);
    expect(sanitizeDistanceFt(NaN)).toBe(
      DEFAULT_ROOM_SETTINGS.interactionDistanceFt
    );
  });

  it("reads room settings with safe defaults", () => {
    expect(readRoomSettings({})).toEqual(DEFAULT_ROOM_SETTINGS);
    const parsed = readRoomSettings({
      [ROOM_SETTINGS_KEY]: {
        interactionDistanceEnabled: true,
        interactionDistanceFt: 15,
        defaultLanguage: "ru",
      },
    });
    expect(parsed).toEqual({
      interactionDistanceEnabled: true,
      interactionDistanceFt: 15,
      defaultLanguage: "ru",
    });
  });

  it("resolves effective language from room default and user override", () => {
    const ruRoom = { ...DEFAULT_ROOM_SETTINGS, defaultLanguage: "ru" as const };
    expect(resolveEffectiveLanguage(ruRoom, "room")).toBe("ru");
    expect(resolveEffectiveLanguage(ruRoom, "en")).toBe("en");
    expect(resolveEffectiveLanguage(DEFAULT_ROOM_SETTINGS, "ru")).toBe("ru");
    expect(t("ru", "tooFar", { distance: 10 })).toContain("10");
    expect(t("en", "tooFar", { distance: 10 })).toContain("10");
  });

  it("matches click modifier bindings accurately", () => {
    const plain = {
      altKey: false,
      shiftKey: false,
      ctrlKey: false,
      metaKey: false,
    };
    const shift = { ...plain, shiftKey: true };
    const ctrl = { ...plain, ctrlKey: true };
    const alt = { ...plain, altKey: true };

    expect(matchesMouseBinding(plain, "click")).toBe(true);
    expect(matchesMouseBinding(shift, "click")).toBe(false);
    expect(matchesMouseBinding(shift, "shift-click")).toBe(true);
    expect(matchesMouseBinding(ctrl, "ctrl-click")).toBe(true);
    expect(matchesMouseBinding(alt, "alt-click")).toBe(true);
  });

  it("parses GM and Player control settings with fallback on invalid fields", () => {
    const gm = parseGmControls({
      doorToggle: "ctrl-click",
      doorShortcut: " d ",
      doubleClickDelete: false,
    });
    expect(gm.doorToggle).toBe("ctrl-click");
    expect(gm.doorShortcut).toBe("D");
    expect(gm.doubleClickDelete).toBe(false);
    expect(gm.windowShortcut).toBe(DEFAULT_GM_CONTROLS.windowShortcut);

    const player = parsePlayerControls({
      clickMode: "double",
      quickInteractShortcut: " f ",
    });
    expect(player.clickMode).toBe("double");
    expect(player.quickInteractShortcut).toBe("F");
    expect(parsePlayerControls(null)).toEqual(DEFAULT_PLAYER_CONTROLS);
  });
});
