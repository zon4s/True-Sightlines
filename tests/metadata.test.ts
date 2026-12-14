// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { describe, expect, it } from "vitest";
import { getMetadata } from "../src/util/getMetadata";
import {
  getPluginId,
  LEGACY_DYNAMIC_FOG_DOORS_KEY,
} from "../src/util/getPluginId";
import {
  createOpening,
  MAX_CONTOUR_DISTANCE,
  MAX_CONTOUR_INDEX,
  MAX_OPENINGS_PER_WALL,
  readOpenings,
} from "../src/types/Opening";
import { MAX_ATTENUATION_RADIUS, parseLightConfig } from "../src/types/LightConfig";

describe("Metadata & migration", () => {
  it("reads typed metadata with explicit fallback on mismatch", () => {
    const metadata = {
      num: 42,
      flag: true,
      bad: "not-a-number",
    };
    expect(getMetadata(metadata, "num", 0)).toBe(42);
    expect(getMetadata(metadata, "flag", false)).toBe(true);
    expect(getMetadata(metadata, "bad", 10)).toBe(10);
    expect(getMetadata(metadata, "missing", "default")).toBe("default");
  });

  it("parses unified openings, migrates legacy interactive kinds, and drops malformed entries", () => {
    const valid = createOpening(
      "window",
      { distance: 5, index: 0 },
      { distance: 40, index: 0 },
      "op-valid"
    );
    const legacyInteractiveDoor = {
      id: "op-id",
      kind: "interactive-door",
      start: { distance: 10, index: 0 },
      end: { distance: 30, index: 0 },
      open: true,
    };
    const legacyInteractiveWindow = {
      id: "op-iw",
      kind: "interactive-window",
      start: { distance: 50, index: 0 },
      end: { distance: 80, index: 0 },
      open: true,
      passable: true,
    };
    const metadata = {
      [getPluginId("openings")]: [
        valid,
        legacyInteractiveDoor,
        legacyInteractiveWindow,
        { id: "", kind: "door" },
        "invalid-entry",
      ],
    };
    const openings = readOpenings(metadata);
    expect(openings).toHaveLength(3);
    expect(openings[0]).toEqual(valid);
    expect(openings[1].kind).toBe("door");
    expect(openings[1].passable).toBe(true);
    expect(openings[2].kind).toBe("window");
    expect(openings[2].passable).toBe(true);
  });

  it("migrates legacy dynamic-fog doors when True Sightlines key is absent", () => {
    const metadata = {
      [LEGACY_DYNAMIC_FOG_DOORS_KEY]: [
        {
          open: true,
          start: { distance: 12, index: 0 },
          end: { distance: 55, index: 0 },
        },
      ],
    };
    const openings = readOpenings(metadata);
    expect(openings).toHaveLength(1);
    expect(openings[0]).toEqual({
      id: "legacy-door-0",
      kind: "door",
      start: { distance: 12, index: 0 },
      end: { distance: 55, index: 0 },
      open: true,
      passable: true,
      locked: false,
      secret: false,
      direction: "both",
    });
  });

  // Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
  it("guards getMetadata against null, array-for-object, and non-finite numbers", () => {
    const metadata = {
      obj: null,
      arr: [1, 2],
      nanVal: Number.NaN,
      infVal: Number.POSITIVE_INFINITY,
    };
    const fallbackObj = { a: 1 };
    expect(getMetadata(metadata, "obj", fallbackObj)).toBe(fallbackObj);
    expect(getMetadata(metadata, "arr", fallbackObj)).toBe(fallbackObj);
    expect(getMetadata(metadata, "nanVal", 5)).toBe(5);
    expect(getMetadata(metadata, "infVal", 5)).toBe(5);
  });

  // Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
  it("parses and clamps light metadata safely", () => {
    expect(parseLightConfig({})).toBeNull();
    expect(parseLightConfig({ [getPluginId("light")]: null })).toBeNull();
    expect(parseLightConfig({ [getPluginId("light")]: "bad" })).toBeNull();

    const parsed = parseLightConfig({
      [getPluginId("light")]: {
        attenuationRadius: MAX_ATTENUATION_RADIUS * 10,
        sourceRadius: -5,
        falloff: 99,
        innerAngle: 500,
        outerAngle: 0,
        lightType: "INVALID",
        rotation: -90,
      },
    });
    expect(parsed).toEqual({
      attenuationRadius: MAX_ATTENUATION_RADIUS,
      sourceRadius: 0,
      falloff: 10,
      innerAngle: 360,
      outerAngle: 1,
      rotation: 270,
    });
  });

  // Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
  it("rejects out-of-bounds, degenerate openings and caps readOpenings at MAX_OPENINGS_PER_WALL", () => {
    const valid = createOpening("door", { distance: 10, index: 0 }, { distance: 50, index: 0 }, "ok-1");
    const negativeDist = createOpening("door", { distance: -5, index: 0 }, { distance: 50, index: 0 }, "neg");
    const hugeDist = createOpening(
      "door",
      { distance: 0, index: 0 },
      { distance: MAX_CONTOUR_DISTANCE + 1, index: 0 },
      "huge"
    );
    const badIndex = createOpening(
      "door",
      { distance: 0, index: MAX_CONTOUR_INDEX + 1 },
      { distance: 40, index: 0 },
      "bad-idx"
    );
    const zeroLen = createOpening("door", { distance: 25, index: 0 }, { distance: 25, index: 0 }, "zero");

    const parsed = readOpenings({
      [getPluginId("openings")]: [valid, negativeDist, hugeDist, badIndex, zeroLen],
    });
    expect(parsed.map((o) => o.id)).toEqual(["ok-1"]);

    const flood = Array.from({ length: MAX_OPENINGS_PER_WALL + 20 }, (_, i) =>
      createOpening("door", { distance: i * 10, index: 0 }, { distance: i * 10 + 5, index: 0 }, `f-${i}`)
    );
    const capped = readOpenings({ [getPluginId("openings")]: flood });
    expect(capped).toHaveLength(MAX_OPENINGS_PER_WALL);
  });
});
