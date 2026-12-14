// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { describe, expect, it } from "vitest";
import { t } from "../src/i18n/translations";
import {
  DEFAULT_GM_CONTROLS,
  DEFAULT_PLAYER_CONTROLS,
  DEFAULT_ROOM_SETTINGS,
  findGmControlConflicts,
  matchesMouseBinding,
  parseGmControls,
  parsePlayerControls,
  readRoomSettings,
  resolveEffectiveLanguage,
  ROOM_SETTINGS_KEY,
  sanitizeDistanceFt,
} from "../src/types/Settings";
import { safeGetStorageItem, safeSetStorageItem } from "../src/util/storage";
import { isSafeCssColor } from "../src/ui/dom";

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
    expect(t("ru", "tooFar")).toBe("Слишком далеко");
    expect(t("en", "tooFar")).toBe("Too Far");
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

  it("uses unified non-conflicting default GM hotkeys", () => {
    expect(DEFAULT_GM_CONTROLS.doorToggle).toBe("click");
    expect(DEFAULT_GM_CONTROLS.doorMenu).toBe("shift-click");
    expect(DEFAULT_GM_CONTROLS.windowSightToggle).toBe("click");
    expect(DEFAULT_GM_CONTROLS.windowMenu).toBe("shift-click");
    expect(DEFAULT_GM_CONTROLS.deleteOpening).toBe("alt-click");
    expect(DEFAULT_GM_CONTROLS.doubleClickDelete).toBe(false);
    expect(DEFAULT_GM_CONTROLS.doorShortcut).toBe("O");
    expect(DEFAULT_GM_CONTROLS.windowShortcut).toBe("G");
    expect(DEFAULT_GM_CONTROLS.lineShortcut).toBe("L");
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

  // Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
  it("detects GM binding and shortcut conflicts and substitutes translation parameters", () => {
    expect(findGmControlConflicts(DEFAULT_GM_CONTROLS)).toEqual([]);
    expect(
      findGmControlConflicts({
        ...DEFAULT_GM_CONTROLS,
        doorToggle: "shift-click",
        windowShortcut: "O",
      })
    ).toEqual(["doorBindings", "toolShortcuts"]);

    expect(t("en", "tooFar")).toBe("Too Far");
    expect(t("ru", "tooFar")).toBe("Слишком далеко");
    expect(t("ru", "openingOverlapError")).toBe(
      "Нельзя разместить проём поверх существующего"
    );
  });

  // Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
  it("validates strict CSS color tokens in isSafeCssColor", () => {
    expect(isSafeCssColor("#fff")).toBe(true);
    expect(isSafeCssColor("#112233")).toBe(true);
    expect(isSafeCssColor("#112233aa")).toBe(true);
    expect(isSafeCssColor("rgb(10, 20, 30)")).toBe(true);
    expect(isSafeCssColor("rgba(0, 0, 0, 0.5)")).toBe(true);
    expect(isSafeCssColor("oklch(0.6 0.15 240)")).toBe(true);

    expect(isSafeCssColor("#12345")).toBe(false);
    expect(isSafeCssColor("rgb(url(x))")).toBe(false);
    expect(isSafeCssColor("expression(alert(1))")).toBe(false);
    expect(isSafeCssColor("red; background: url(x)")).toBe(false);
  });

  // Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
  it("falls back to in-memory storage when window.localStorage throws SecurityError", () => {
    const prevWindow = (globalThis as { window?: unknown }).window;
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: {
        get localStorage() {
          throw new DOMException("Blocked", "SecurityError");
        },
      },
    });
    try {
      safeSetStorageItem("test-key", "stored-value");
      expect(safeGetStorageItem("test-key")).toBe("stored-value");
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        Object.defineProperty(globalThis, "window", {
          configurable: true,
          value: prevWindow,
        });
      }
    }
  });
});
