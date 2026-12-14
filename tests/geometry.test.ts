// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { describe, expect, it } from "vitest";
import {
  boundsOverlap,
  canonicalizeUpNormal,
  computePointsBounds,
  deduplicateWaypoints,
  extendPolyline,
  extendSegment,
  extractWallCornerWaypoints,
  getAllowedDirectionVector,
  getVisibleLights,
  hasLineOfSight,
  hasReachableBypassPath,
  isMovementBlocked,
  isOpeningVisibleToLights,
  isPointInLightCone,
  isWithinInteractionDistance,
  LightSource,
  polylinesToSegments,
  segmentBounds,
  segmentsIntersect,
  shouldBlockOneWayForPoint,
  SpatialSegmentIndex,
} from "../src/background/util/Geometry";
import {
  computeTokenVisualCenter,
  convertDistanceFtToPixels,
  estimateTokenExcessRadiusPx,
} from "../src/background/util/playerTokens";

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

  it("canonicalizes up normals and enforces one-way vision and movement", () => {
    expect(canonicalizeUpNormal({ x: 0, y: 5 })).toEqual({ x: 0, y: -1 });
    expect(canonicalizeUpNormal({ x: 5, y: 0 })).toEqual({ x: -1, y: 0 });

    const upAllowed = getAllowedDirectionVector({ x: 0, y: 1 }, "up");
    expect(upAllowed).toEqual({ x: 0, y: -1 });
    expect(getAllowedDirectionVector({ x: 0, y: 1 }, "both")).toBeUndefined();

    const a = { x: -100, y: 0 };
    const b = { x: 100, y: 0 };
    const oneWayUp = [
      { a, b, bounds: segmentBounds(a, b), allowedDir: upAllowed },
    ];

    // Moving or looking upwards (from y=50 to y=-50) is allowed
    expect(isMovementBlocked({ x: 0, y: 50 }, { x: 0, y: -50 }, oneWayUp)).toBe(
      false
    );
    expect(hasLineOfSight({ x: 0, y: 50 }, { x: 0, y: -50 }, oneWayUp)).toBe(
      true
    );

    // Moving or looking downwards (from y=-50 to y=50) is blocked
    expect(isMovementBlocked({ x: 0, y: -50 }, { x: 0, y: 50 }, oneWayUp)).toBe(
      true
    );
    expect(hasLineOfSight({ x: 0, y: -50 }, { x: 0, y: 50 }, oneWayUp)).toBe(
      false
    );
  });

  it("allows bypassing a blocked window through an adjacent open door, while rejecting when closed", () => {
    // Wall split into [-200..-80], middle pillar [-20..20], and [80..200]
    // Open door is at [-80..-20]; blocked window is at [20..80]
    const wallSegments = polylinesToSegments([
      [
        { x: -200, y: 0 },
        { x: -80, y: 0 },
      ],
      [
        { x: -20, y: 0 },
        { x: 20, y: 0 },
      ],
      [
        { x: 80, y: 0 },
        { x: 200, y: 0 },
      ],
    ]);
    const windowSegment = {
      a: { x: 20, y: 0 },
      b: { x: 80, y: 0 },
      bounds: segmentBounds({ x: 20, y: 0 }, { x: 80, y: 0 }),
    };

    const fullBarriersWithDoorOpen = [...wallSegments, windowSegment];
    const doorWaypoints = [
      { x: -50, y: 20 },
      { x: -50, y: -20 },
    ];

    // Direct move from front of window (50, 40) to behind window (50, -40) can bypass via open door (-50)
    expect(
      hasReachableBypassPath(
        { x: 50, y: 40 },
        { x: 50, y: -40 },
        fullBarriersWithDoorOpen,
        doorWaypoints
      )
    ).toBe(true);

    // If the door is closed (no waypoints and solid barrier across [-80..-20]), bypass is rejected
    const closedDoorSegment = {
      a: { x: -80, y: 0 },
      b: { x: -20, y: 0 },
      bounds: segmentBounds({ x: -80, y: 0 }, { x: -20, y: 0 }),
    };
    expect(
      hasReachableBypassPath(
        { x: 50, y: 40 },
        { x: 50, y: -40 },
        [...fullBarriersWithDoorOpen, closedDoorSegment],
        []
      )
    ).toBe(false);

    // Corner waypoints extract exterior corners on closed wall polygons
    const corners = extractWallCornerWaypoints([
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 20 },
        { x: 0, y: 20 },
      ],
    ]);
    expect(corners).toHaveLength(4);

    // Extending a one-way segment closes seam gaps and blocks reverse bypasses even with door probes
    const [ea, eb] = extendSegment({ x: -30, y: 0 }, { x: 30, y: 0 }, 12);
    expect(ea).toEqual({ x: -42, y: 0 });
    expect(eb).toEqual({ x: 42, y: 0 });

    const roomWalls = polylinesToSegments([
      [
        { x: -200, y: 0 },
        { x: -30, y: 0 },
      ],
      [
        { x: 30, y: 0 },
        { x: 200, y: 0 },
      ],
    ]);
    const oneWayDoor = {
      a: ea,
      b: eb,
      bounds: segmentBounds(ea, eb),
      allowedDir: { x: 0, y: -1 },
    };
    const oneWayBarriers = [...roomWalls, oneWayDoor];
    const doorProbes = [
      { x: 0, y: 20 },
      { x: 0, y: -20 },
    ];

    expect(
      hasReachableBypassPath(
        { x: 0, y: 50 },
        { x: 0, y: -50 },
        oneWayBarriers,
        doorProbes
      )
    ).toBe(true);
    expect(
      hasReachableBypassPath(
        { x: 0, y: -50 },
        { x: 0, y: 50 },
        oneWayBarriers,
        doorProbes
      )
    ).toBe(false);

    // Dynamic native blocking: non-blocking on visible side, blocking on non-visible side
    const center = { x: 0, y: 0 };
    const allowedUp = { x: 0, y: -1 };
    expect(
      shouldBlockOneWayForPoint({ x: 0, y: 40 }, center, allowedUp, true)
    ).toBe(false);
    expect(
      shouldBlockOneWayForPoint({ x: 0, y: -40 }, center, allowedUp, true)
    ).toBe(true);
    expect(
      shouldBlockOneWayForPoint({ x: 0, y: 40 }, center, allowedUp, false)
    ).toBe(true);
  });

  // Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
  it("hides one-way openings from lights on the blocked side and supports scaled wall thickness", () => {
    const wallSegments = polylinesToSegments([
      [
        { x: -200, y: 0 },
        { x: 200, y: 0 },
      ],
    ]);
    const allowedUp = { x: 0, y: -1 };
    const lightFront: LightSource = {
      id: "front",
      position: { x: 0, y: 120 },
      attenuationRadius: 300,
      outerAngle: 360,
      rotation: 0,
      lightType: "PRIMARY",
    };
    const lightBack: LightSource = {
      id: "back",
      position: { x: 0, y: -120 },
      attenuationRadius: 300,
      outerAngle: 360,
      rotation: 0,
      lightType: "PRIMARY",
    };

    expect(
      isOpeningVisibleToLights(
        { x: 0, y: 0 },
        { x: 0, y: 1 },
        60,
        [lightFront],
        wallSegments,
        allowedUp
      )
    ).toBe(true);

    expect(
      isOpeningVisibleToLights(
        { x: 0, y: 0 },
        { x: 0, y: 1 },
        60,
        [lightBack],
        wallSegments,
        allowedUp
      )
    ).toBe(false);
  });

  // Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
  it("matches SpatialSegmentIndex queries to brute-force across dense and oversized segments", () => {
    const denseSegments = polylinesToSegments([
      [
        { x: -50, y: 10 },
        { x: 50, y: 10 },
      ],
      [
        { x: 100, y: -50 },
        { x: 100, y: 50 },
      ],
      [
        { x: -200000, y: 300 },
        { x: 200000, y: 300 },
      ],
    ]);
    const index = new SpatialSegmentIndex(denseSegments, 64);

    const probes: Array<[number, number, number, number]> = [
      [0, -20, 0, 40],
      [0, -20, 40, -20],
      [60, 0, 140, 0],
      [0, 250, 0, 350],
    ];
    for (const [ax, ay, bx, by] of probes) {
      const a = { x: ax, y: ay };
      const b = { x: bx, y: by };
      expect(hasLineOfSight(a, b, denseSegments, index)).toBe(
        hasLineOfSight(a, b, denseSegments)
      );
      expect(isMovementBlocked(a, b, denseSegments, index)).toBe(
        isMovementBlocked(a, b, denseSegments)
      );
    }
  });

  // Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
  it("converts metric/cell grid units and measures reach from token edges to wide door segments", () => {
    // 1.5m per cell, 150 DPI -> 10 ft (~3.048 m) = ~2.032 cells = ~304.8 px
    const metricPx = convertDistanceFtToPixels(10, 150, 1.5, "m");
    expect(metricPx).toBeCloseTo((10 / 3.28084 / 1.5) * 150, 2);
    expect(convertDistanceFtToPixels(10, 150, 1, "cells")).toBeCloseTo(300, 2);
    expect(convertDistanceFtToPixels(10, 150, 5, "ft")).toBeCloseTo(300, 2);

    const hugeTokenItem = {
      id: "dragon",
      type: "IMAGE",
      name: "Dragon",
      layer: "CHARACTER",
      position: { x: 0, y: 0 },
      rotation: 0,
      scale: { x: 1, y: 1 },
      visible: true,
      locked: false,
      createdUserId: "u1",
      zIndex: 0,
      lastModified: "0",
      lastModifiedUserId: "u1",
      metadata: {},
      image: {
        width: 450,
        height: 450,
        mime: "image/png",
        url: "https://example.com/d.png",
      },
      grid: { dpi: 150, offset: { x: 0, y: 0 } },
    } as never;

    const excessRadius = estimateTokenExcessRadiusPx(hugeTokenItem, 150);
    expect(excessRadius).toBeCloseTo(150);

    // Wide door endpoint at x=210, token center at x=0 -> distance 210 - 150 edge radius = 60 <= 75
    expect(
      isWithinInteractionDistance(
        [{ position: { x: 0, y: 0 }, radiusPx: excessRadius }],
        { x: 300, y: 0 },
        75,
        [
          { x: 210, y: 0 },
          { x: 390, y: 0 },
        ]
      )
    ).toBe(true);
  });

  // Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
  it("computes visual centers for centered and bottom-anchored rotated tokens", () => {
    const baseImg = {
      id: "tok",
      type: "IMAGE",
      name: "Tok",
      layer: "CHARACTER",
      position: { x: 100, y: 200 },
      rotation: 0,
      scale: { x: 1, y: 1 },
      visible: true,
      locked: false,
      createdUserId: "u1",
      zIndex: 0,
      lastModified: "0",
      lastModifiedUserId: "u1",
      metadata: {},
      image: { width: 150, height: 150, mime: "image/png", url: "https://example.com/t.png" },
      grid: { dpi: 150, offset: { x: 75, y: 75 } },
    } as never;

    expect(computeTokenVisualCenter(baseImg, 150)).toEqual({ x: 100, y: 200 });

    // Bottom-anchored character (offset y=150 -> center shifted up by -75px before rotation)
    const bottomAnchored = {
      ...(baseImg as object),
      grid: { dpi: 150, offset: { x: 75, y: 150 } },
    } as never;
    expect(computeTokenVisualCenter(bottomAnchored, 150)).toEqual({ x: 100, y: 125 });

    // Rotated 90deg clockwise: local (0, -75) becomes world (+75, 0)
    const rotated = {
      ...(bottomAnchored as object),
      rotation: 90,
    } as never;
    const rotatedCenter = computeTokenVisualCenter(rotated, 150);
    expect(rotatedCenter.x).toBeCloseTo(175);
    expect(rotatedCenter.y).toBeCloseTo(200);

    // Non-CHARACTER layer returns raw position
    const propItem = {
      ...(bottomAnchored as object),
      layer: "PROP",
    } as never;
    expect(computeTokenVisualCenter(propItem, 150)).toEqual({ x: 100, y: 200 });
  });

  // Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
  it("deduplicates dense waypoints via spatial grid and extends polyline endpoints", () => {
    const deduped = deduplicateWaypoints(
      [
        { x: 0, y: 0 },
        { x: 3, y: 4 }, // dist = 5 < 8 -> collapsed
        { x: 12, y: 0 }, // dist = 12 >= 8 -> kept
        { x: 15, y: 2 }, // dist < 8 to (12,0) -> collapsed
      ],
      8
    );
    expect(deduped).toEqual([
      { x: 0, y: 0 },
      { x: 12, y: 0 },
    ]);

    const extended = extendPolyline(
      [
        { x: 0, y: 0 },
        { x: 30, y: 0 },
        { x: 30, y: 40 },
      ],
      10
    );
    expect(extended).toEqual([
      { x: -10, y: 0 },
      { x: 30, y: 0 },
      { x: 30, y: 50 },
    ]);
  });
});
