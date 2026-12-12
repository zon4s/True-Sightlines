// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { describe, expect, it } from "vitest";
import {
  isMovementBlocked,
  polylinesToSegments,
} from "../src/background/util/Geometry";

describe("Movement barrier checks", () => {
  it("blocks movement crossing a wall segment", () => {
    const barriers = polylinesToSegments([
      [
        { x: 0, y: 0 },
        { x: 200, y: 0 },
      ],
    ]);

    expect(
      isMovementBlocked({ x: 100, y: 50 }, { x: 100, y: -50 }, barriers)
    ).toBe(true);
  });

  it("allows movement parallel to a wall or through a subtracted opening gap", () => {
    // Wall split by a passable window or open door between x=80 and x=120
    const barriersWithGap = polylinesToSegments([
      [
        { x: 0, y: 0 },
        { x: 80, y: 0 },
      ],
      [
        { x: 120, y: 0 },
        { x: 200, y: 0 },
      ],
    ]);

    // Walking parallel along y=40 is allowed
    expect(
      isMovementBlocked({ x: 20, y: 40 }, { x: 180, y: 40 }, barriersWithGap)
    ).toBe(false);

    // Passing through the open gap (x=100) is allowed
    expect(
      isMovementBlocked({ x: 100, y: 40 }, { x: 100, y: -40 }, barriersWithGap)
    ).toBe(false);

    // Crossing the solid side (x=40) is blocked
    expect(
      isMovementBlocked({ x: 40, y: 40 }, { x: 40, y: -40 }, barriersWithGap)
    ).toBe(true);
  });

  it("ignores zero-distance movement", () => {
    const barriers = polylinesToSegments([
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ],
    ]);
    expect(
      isMovementBlocked({ x: 50, y: 0 }, { x: 50, y: 0 }, barriers)
    ).toBe(false);
  });
});
