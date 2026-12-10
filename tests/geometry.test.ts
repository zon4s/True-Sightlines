// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { describe, expect, it } from "vitest";
import {
  boundsOverlap,
  computePointsBounds,
  getVisibleLights,
  hasLineOfSight,
  isOpeningVisibleToLights,
  isPointInLightCone,
  isWithinInteractionDistance,
  LightSource,
  polylinesToSegments,
  segmentsIntersect,
} from "../src/background/util/Geometry";

describe("Geometry utilities", () => {
  it("computes segment intersections accurately", () => {
    const t = segmentsIntersect(
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 50, y: -50 },
      { x: 50, y: 50 }
    );
    expect(t).toBeCloseTo(0.5);

    const miss = segmentsIntersect(
      { x: 0, y: 0 },
      { x: 40, y: 0 },
      { x: 50, y: -50 },
      { x: 50, y: 50 }
    );
    expect(miss).toBeNull();
  });

  it("checks bounding box overlap with optional padding", () => {
    const a = computePointsBounds([
      { x: 0, y: 0 },
      { x: 10, y: 10 },
    ]);
    const b = computePointsBounds([
      { x: 12, y: 5 },
      { x: 20, y: 15 },
    ]);
    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
    expect(boundsOverlap(a!, b!, 0)).toBe(false);
    expect(boundsOverlap(a!, b!, 3)).toBe(true);
  });

  it("evaluates omnidirectional and directional light cones", () => {
    const omni: LightSource = {
      id: "l1",
      position: { x: 0, y: 0 },
      attenuationRadius: 200,
      outerAngle: 360,
      rotation: 0,
      lightType: "PRIMARY",
    };
    expect(isPointInLightCone(omni, { x: 150, y: 0 })).toBe(true);
    expect(isPointInLightCone(omni, { x: 250, y: 0 })).toBe(false);

    const coneUp: LightSource = {
      ...omni,
      outerAngle: 60,
      rotation: 0,
    };
    expect(isPointInLightCone(coneUp, { x: 0, y: -100 })).toBe(true);
    expect(isPointInLightCone(coneUp, { x: 0, y: 100 })).toBe(false);
    expect(isPointInLightCone(coneUp, { x: 100, y: 0 })).toBe(false);

    const coneRight: LightSource = {
      ...omni,
      outerAngle: 60,
      rotation: 90,
    };
    expect(isPointInLightCone(coneRight, { x: 100, y: 0 })).toBe(true);
    expect(isPointInLightCone(coneRight, { x: 0, y: -100 })).toBe(false);
  });

  it("detects LoS to closed doors without self-occlusion using normal probes", () => {
    const wallSegments = polylinesToSegments([
      [
        { x: -200, y: 0 },
        { x: 200, y: 0 },
      ],
    ]);

    const playerLight: LightSource = {
      id: "player",
      position: { x: 0, y: 100 },
      attenuationRadius: 300,
      outerAngle: 360,
      rotation: 0,
      lightType: "PRIMARY",
    };

    expect(
      isOpeningVisibleToLights(
        { x: 0, y: 0 },
        { x: 0, y: 1 },
        10,
        [playerLight],
        wallSegments
      )
    ).toBe(true);

    const occludedWalls = polylinesToSegments([
      [
        { x: -200, y: 0 },
        { x: 200, y: 0 },
      ],
      [
        { x: -200, y: 50 },
        { x: 200, y: 50 },
      ],
    ]);
    expect(
      isOpeningVisibleToLights(
        { x: 0, y: 0 },
        { x: 0, y: 1 },
        10,
        [playerLight],
        occludedWalls
      )
    ).toBe(false);
  });

  it("activates secondary lights only when illuminated by a primary light", () => {
    const wallSegments = polylinesToSegments([
      [
        { x: -100, y: 50 },
        { x: 100, y: 50 },
      ],
    ]);
    const primary: LightSource = {
      id: "p1",
      position: { x: 0, y: 150 },
      attenuationRadius: 300,
      outerAngle: 360,
      rotation: 0,
      lightType: "PRIMARY",
    };
    const hiddenCampfire: LightSource = {
      id: "s1",
      position: { x: 0, y: -20 },
      attenuationRadius: 300,
      outerAngle: 360,
      rotation: 0,
      lightType: "SECONDARY",
    };
    const visibleCampfire: LightSource = {
      id: "s2",
      position: { x: 60, y: 120 },
      attenuationRadius: 300,
      outerAngle: 360,
      rotation: 0,
      lightType: "SECONDARY",
    };

    expect(
      hasLineOfSight(primary.position, hiddenCampfire.position, wallSegments)
    ).toBe(false);
    const active = getVisibleLights(
      [primary, hiddenCampfire, visibleCampfire],
      wallSegments
    );
    expect(active.map((l) => l.id)).toEqual(["p1", "s2"]);
  });

  it("checks interaction distance from token centers to opening center", () => {
    const tokens = [
      { x: 0, y: 0 },
      { x: 140, y: 0 },
    ];
    expect(isWithinInteractionDistance(tokens, { x: 200, y: 0 }, 75)).toBe(true);
    expect(isWithinInteractionDistance(tokens, { x: 250, y: 0 }, 75)).toBe(false);
    expect(isWithinInteractionDistance([], { x: 0, y: 0 }, 75)).toBe(false);
  });
});
