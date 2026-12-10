// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { describe, expect, it } from "vitest";
import { getMetadata } from "../src/util/getMetadata";
import {
  getPluginId,
  LEGACY_DYNAMIC_FOG_DOORS_KEY,
} from "../src/util/getPluginId";
import { createOpening, readOpenings } from "../src/types/Opening";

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

  it("parses True Sightlines openings and drops malformed entries", () => {
    const valid = createOpening(
      "interactive-window",
      { distance: 5, index: 0 },
      { distance: 40, index: 0 },
      "op-valid"
    );
    const metadata = {
      [getPluginId("openings")]: [
        valid,
        { id: "", kind: "door" },
        "invalid-entry",
      ],
    };
    const openings = readOpenings(metadata);
    expect(openings).toHaveLength(1);
    expect(openings[0]).toEqual(valid);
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
    });
  });
});
