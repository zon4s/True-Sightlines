// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
import { beforeEach, describe, expect, it, vi } from "vitest";

const localMocks = vi.hoisted(() => {
  const readyCallbacks: Array<(ready: boolean) => void> = [];
  const itemCallbacks: Array<(items: unknown[]) => void> = [];
  return {
    readyCallbacks,
    itemCallbacks,
    addItems: vi.fn(async () => undefined),
    updateItems: vi.fn(async () => undefined),
    deleteItems: vi.fn(async () => undefined),
    getItems: vi.fn(async () => []),
  };
});

vi.mock("@owlbear-rodeo/sdk", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@owlbear-rodeo/sdk")>();
  return {
    ...actual,
    default: {
      scene: {
        isReady: vi.fn(async () => true),
        onReadyChange: vi.fn((cb: (ready: boolean) => void) => {
          localMocks.readyCallbacks.push(cb);
          return () => undefined;
        }),
        items: {
          onChange: vi.fn((cb: (items: unknown[]) => void) => {
            localMocks.itemCallbacks.push(cb);
            return () => undefined;
          }),
          getItems: localMocks.getItems,
        },
        local: {
          addItems: localMocks.addItems,
          updateItems: localMocks.updateItems,
          deleteItems: localMocks.deleteItems,
        },
      },
    },
  };
});

import {
  buildCurve,
  buildLine,
  buildShape,
  Command,
  Item,
  Vector2,
  Wall,
} from "@owlbear-rodeo/sdk";
import { PathHelpers } from "../src/background/util/PathHelpers";
import { WallHelpers } from "../src/background/util/WallHelpers";
import { createOpening } from "../src/types/Opening";
import { getPluginId } from "../src/util/getPluginId";
import {
  getGeometrySignature,
  OpeningActor,
} from "../src/background/reconcile/actors/OpeningActor";
import { orientOneWayEndpoints } from "../src/background/reconcile/actors/WallActor";
import { Reconciler } from "../src/background/reconcile/Reconciler";
import { OpeningReactor } from "../src/background/reconcile/reactors/OpeningReactor";
import { WallReactor } from "../src/background/reconcile/reactors/WallReactor";
import { OpeningOverlayReactor } from "../src/background/reconcile/reactors/OpeningOverlayReactor";

beforeEach(() => {
  localMocks.readyCallbacks.length = 0;
  localMocks.itemCallbacks.length = 0;
  localMocks.addItems.mockClear();
  localMocks.updateItems.mockClear();
  localMocks.deleteItems.mockClear();
  localMocks.getItems.mockClear();
  localMocks.getItems.mockResolvedValue([]);
});

describe("Pure-TS Contour Geometry, WallActor, OpeningActor, and OpeningOverlayActor", () => {
  it("samples the final endpoint of path commands without off-by-one truncation", () => {
    const quadPts = PathHelpers.samplePathCommands(
      [
        [Command.MOVE, 0, 0],
        [Command.QUAD, 50, 80, 100, 0],
      ],
      35
    );
    expect(quadPts.length).toBeGreaterThan(3);
    expect(quadPts[0]).toEqual({ x: 0, y: 0 });
    expect(quadPts[quadPts.length - 1].x).toBeCloseTo(100);
    expect(quadPts[quadPts.length - 1].y).toBeCloseTo(0);
  });

  it("orients one-way wall endpoints without 180-degree inversion", () => {
    const a: Vector2 = { x: -50, y: 0 };
    const b: Vector2 = { x: 50, y: 0 };

    // Allowing upward (-y) sight/movement: vector (b -> a) = (-100, 0) has left-hand normal (-ey, ex) = (0, -100)
    const upOriented = orientOneWayEndpoints([a, b], { x: 0, y: -1 });
    expect(upOriented).toEqual([b, a]);

    // Allowing downward (+y): vector (a -> b) = (100, 0) has left-hand normal (-ey, ex) = (0, 100)
    const downOriented = orientOneWayEndpoints([a, b], { x: 0, y: 1 });
    expect(downOriented).toEqual([a, b]);
  });

  it("updates Curve geometry signature on interior point edits and scales wallStrokeWidth", () => {
    const curve1 = buildCurve()
      .id("curve-1")
      .layer("FOG")
      .points([
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 200, y: 0 },
      ])
      .strokeWidth(10)
      .scale({ x: 2, y: 2 })
      .metadata({
        [getPluginId("openings")]: [
          createOpening("door", { distance: 40, index: 0 }, { distance: 120, index: 0 }, "op-c1"),
        ],
      })
      .build();

    const curve2 = {
      ...curve1,
      points: [
        { x: 0, y: 0 },
        { x: 100, y: 50 },
        { x: 200, y: 0 },
      ],
    };

    expect(getGeometrySignature(curve1)).not.toBe(getGeometrySignature(curve2));

    const reconciler = new Reconciler();
    const actor = new OpeningActor(reconciler, curve1);
    expect(actor.openings).toHaveLength(1);
    expect(actor.openings[0].wallStrokeWidth).toBeCloseTo(20);
    actor.delete();
    reconciler.delete();
  });

  it("flips persistent one-way portal doubleSided atomically without flash or touching sibling walls", async () => {
    const oneWayDoor = createOpening(
      "door",
      { distance: 60, index: 0 },
      { distance: 140, index: 0 },
      "door-1"
    );
    oneWayDoor.direction = "up";

    const wall1 = buildLine()
      .id("wall-1")
      .layer("FOG")
      .startPosition({ x: 0, y: 0 })
      .endPosition({ x: 200, y: 0 })
      .strokeWidth(10)
      .metadata({ [getPluginId("openings")]: [oneWayDoor] })
      .build();

    const wall2 = buildLine()
      .id("wall-2")
      .layer("FOG")
      .startPosition({ x: 0, y: 300 })
      .endPosition({ x: 200, y: 300 })
      .strokeWidth(10)
      .build();

    localMocks.getItems.mockResolvedValue([wall1, wall2] as never);

    const reconciler = new Reconciler();
    reconciler.register(new OpeningReactor(reconciler));
    reconciler.register(new WallReactor(reconciler));
    localMocks.readyCallbacks[0](true);
    await new Promise((r) => setTimeout(r, 0));
    await reconciler.patcher.whenSubmitted();

    const addedItems = localMocks.addItems.mock.calls.flatMap(
      (c) => (c as unknown as [Item[]])[0]
    ) as Wall[];
    const initialPortal = addedItems.find((w) => w.blocking === true && w.doubleSided === true && w.points.length === 2);
    expect(initialPortal).toBeDefined();

    localMocks.addItems.mockClear();
    localMocks.updateItems.mockClear();
    localMocks.deleteItems.mockClear();

    // Open the one-way door
    const openedWall1 = {
      ...wall1,
      lastModified: "2026-12-12T00:00:02.000Z",
      metadata: {
        [getPluginId("openings")]: [{ ...oneWayDoor, open: true, passable: true }],
      },
    };
    localMocks.itemCallbacks[0]([openedWall1, wall2]);
    await reconciler.patcher.whenSubmitted();

    expect(localMocks.addItems).not.toHaveBeenCalled();
    expect(localMocks.deleteItems).not.toHaveBeenCalled();
    expect(localMocks.updateItems).toHaveBeenCalledTimes(1);

    const updatedIds = (
      localMocks.updateItems.mock.calls[0] as unknown as [
        string[],
        (drafts: Wall[]) => void,
      ]
    )[0];
    expect(updatedIds).toContain(initialPortal!.id);

    const draftClone = structuredClone(initialPortal!);
    const updater = (
      localMocks.updateItems.mock.calls[0] as unknown as [
        string[],
        (drafts: Wall[]) => void,
      ]
    )[1];
    updater([draftClone]);
    expect(draftClone.doubleSided).toBe(false);
    expect(draftClone.blocking).toBe(true);

    reconciler.delete();
  });

  it("removes only the deleted opening overlay items in OpeningOverlayActor", async () => {
    const op1 = createOpening("door", { distance: 20, index: 0 }, { distance: 60, index: 0 }, "op-1");
    const op2 = createOpening("window", { distance: 100, index: 0 }, { distance: 150, index: 0 }, "op-2");
    const wall = buildLine()
      .id("wall-ov")
      .layer("FOG")
      .startPosition({ x: 0, y: 0 })
      .endPosition({ x: 200, y: 0 })
      .strokeWidth(10)
      .metadata({ [getPluginId("openings")]: [op1, op2] })
      .build();

    localMocks.getItems.mockResolvedValue([wall] as never);

    const reconciler = new Reconciler();
    reconciler.register(new OpeningOverlayReactor(reconciler));
    localMocks.readyCallbacks[0](true);
    await new Promise((r) => setTimeout(r, 0));
    await reconciler.patcher.whenSubmitted();

    const added = localMocks.addItems.mock.calls.flatMap(
      (c) => (c as unknown as [Item[]])[0]
    );
    expect(added).toHaveLength(4);
    const op1Ids = added.slice(0, 2).map((i) => i.id);
    const op2Ids = added.slice(2, 4).map((i) => i.id);

    localMocks.addItems.mockClear();
    localMocks.deleteItems.mockClear();

    const updatedWall = {
      ...wall,
      lastModified: "2026-12-12T00:00:02.000Z",
      metadata: { [getPluginId("openings")]: [op2] },
    };
    localMocks.itemCallbacks[0]([updatedWall]);
    await reconciler.patcher.whenSubmitted();

    expect(localMocks.addItems).not.toHaveBeenCalled();
    expect(localMocks.deleteItems).toHaveBeenCalledTimes(1);
    const deletedIds = (localMocks.deleteItems.mock.calls[0] as unknown as [string[]])[0];
    expect(deletedIds.sort()).toEqual(op1Ids.sort());
    for (const keptId of op2Ids) {
      expect(deletedIds).not.toContain(keptId);
    }

    reconciler.delete();
  });

  // Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
  it("builds pure-TS wall ribbons for standard shapes and handles closed-contour seam wrap-around", () => {
    const shapeTypes = ["RECTANGLE", "CIRCLE", "TRIANGLE", "HEXAGON"] as const;
    for (const shapeType of shapeTypes) {
      const shape = buildShape()
        .id(`shape-${shapeType}`)
        .layer("FOG")
        .shapeType(shapeType)
        .position({ x: 0, y: 0 })
        .width(200)
        .height(200)
        .strokeWidth(10)
        .build();
      const { worldPolylines } = WallHelpers.drawingToPolylines(shape, [], () => false);
      expect(worldPolylines.length).toBeGreaterThanOrEqual(1);
      expect(worldPolylines[0].length).toBeGreaterThanOrEqual(4);
    }

    // Open passable door wrapping around RECTANGLE seam (distance = 0 on 800px perimeter)
    const seamDoor = {
      ...createOpening("door", { distance: 780, index: 0 }, { distance: 20, index: 0 }, "seam-door"),
      open: true,
      passable: true,
    };
    const rectWithSeamDoor = buildShape()
      .id("rect-seam")
      .layer("FOG")
      .shapeType("RECTANGLE")
      .position({ x: 0, y: 0 })
      .width(200)
      .height(200)
      .strokeWidth(10)
      .metadata({ [getPluginId("openings")]: [seamDoor] })
      .build();

    const reconciler = new Reconciler();
    const openingActor = new OpeningActor(reconciler, rectWithSeamDoor);
    expect(openingActor.openings).toHaveLength(1);
    const subtracted = WallHelpers.drawingToPolylines(
      rectWithSeamDoor,
      openingActor.openings,
      () => true
    );
    expect(subtracted.worldPolylines).toHaveLength(1);
    openingActor.delete();
    reconciler.delete();
  });

  // Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
  it("emits persistent blocking portal wall for two-way sight-open passage-blocked window", async () => {
    const sightOnlyWindow = {
      ...createOpening("window", { distance: 60, index: 0 }, { distance: 140, index: 0 }, "win-1"),
      open: true,
      passable: false,
    };
    const wall = buildLine()
      .id("wall-win")
      .layer("FOG")
      .startPosition({ x: 0, y: 0 })
      .endPosition({ x: 200, y: 0 })
      .strokeWidth(10)
      .metadata({ [getPluginId("openings")]: [sightOnlyWindow] })
      .build();

    localMocks.getItems.mockResolvedValue([wall] as never);

    const reconciler = new Reconciler();
    reconciler.register(new OpeningReactor(reconciler));
    const wallReactor = new WallReactor(reconciler);
    reconciler.register(wallReactor);
    localMocks.readyCallbacks[0](true);
    await new Promise((r) => setTimeout(r, 0));
    await reconciler.patcher.whenSubmitted();

    const addedWalls = localMocks.addItems.mock.calls.flatMap(
      (c) => (c as unknown as [Item[]])[0]
    ) as Wall[];
    const barrierWall = addedWalls.find(
      (w) => w.blocking === true && w.doubleSided === false && w.points.length === 2
    );
    expect(barrierWall).toBeDefined();

    const handles = wallReactor.getOneWayWallHandles();
    expect(handles).toHaveLength(1);
    expect(handles[0].dynamicTwoWaySightBarrier).toBe(true);
    expect(handles[0].blocking).toBe(true);
    expect(handles[0].passable).toBe(false);

    reconciler.delete();
  });

  // Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
  it("omits dynamicTwoWaySightBarrier on GM role so GM vision stays bidirectional and syncs on role toggle", async () => {
    const sightOnlyWindow = {
      ...createOpening("window", { distance: 60, index: 0 }, { distance: 140, index: 0 }, "win-gm"),
      open: true,
      passable: false,
    };
    const wall = buildLine()
      .id("wall-win-gm")
      .layer("FOG")
      .startPosition({ x: 0, y: 0 })
      .endPosition({ x: 200, y: 0 })
      .strokeWidth(10)
      .metadata({ [getPluginId("openings")]: [sightOnlyWindow] })
      .build();

    localMocks.getItems.mockResolvedValue([wall] as never);

    const reconciler = new Reconciler();
    reconciler.setRole("GM");
    reconciler.register(new OpeningReactor(reconciler));
    const wallReactor = new WallReactor(reconciler);
    reconciler.register(wallReactor);

    localMocks.readyCallbacks[0](true);
    await new Promise((r) => setTimeout(r, 0));
    await reconciler.patcher.whenSubmitted();

    const gmAdded = localMocks.addItems.mock.calls.flatMap(
      (c) => (c as unknown as [Item[]])[0]
    ) as Wall[];
    expect(gmAdded.some((w) => w.doubleSided === false)).toBe(false);
    expect(wallReactor.getOneWayWallHandles()).toHaveLength(0);

    // Switching role to PLAYER dynamically creates the one-way transparent barrier
    localMocks.addItems.mockClear();
    localMocks.deleteItems.mockClear();
    reconciler.setRole("PLAYER");
    await reconciler.patcher.whenSubmitted();

    const playerAdded = localMocks.addItems.mock.calls.flatMap(
      (c) => (c as unknown as [Item[]])[0]
    ) as Wall[];
    const barrierWall = playerAdded.find(
      (w) => w.doubleSided === false && w.blocking === true
    );
    expect(barrierWall).toBeDefined();
    expect(wallReactor.getOneWayWallHandles()).toHaveLength(1);

    // Switching back to GM removes the barrier so GM vision stays bidirectional
    reconciler.setRole("GM");
    await reconciler.patcher.whenSubmitted();
    expect(localMocks.deleteItems).toHaveBeenCalledWith([barrierWall!.id]);
    expect(wallReactor.getOneWayWallHandles()).toHaveLength(0);

    reconciler.delete();
  });
});
