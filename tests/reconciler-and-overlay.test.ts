// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
import { beforeEach, describe, expect, it, vi } from "vitest";

const sdkHarness = vi.hoisted(() => {
  const readyListeners: Array<(ready: boolean) => void> = [];
  const itemListeners: Array<(items: unknown[]) => void> = [];
  const toolListeners: Array<(id: string) => void> = [];
  const playerListeners: Array<(player: { selection?: string[] }) => void> = [];
  const gridListeners: Array<(grid: { dpi: number }) => void> = [];
  const partyListeners: Array<(players: Array<{ id: string; connectionId: string }>) => void> = [];
  const toolActionConfigs: Array<{ id: string; onClick: () => void }> = [];
  const broadcastListeners = new Map<
    string,
    Array<(event: { connectionId: string; data: unknown }) => void>
  >();

  return {
    readyListeners,
    itemListeners,
    toolListeners,
    playerListeners,
    gridListeners,
    partyListeners,
    toolActionConfigs,
    broadcastListeners,
    activeTool: "rodeo.owlbear.tool/move",
    playerRole: "PLAYER" as "GM" | "PLAYER",
    playerId: "player-1",
    connectionId: "conn-1",
    playerSelection: [] as string[],
    players: [] as Array<{ id: string; connectionId: string }>,
    getItems: vi.fn(async () => [] as unknown[]),
    sceneUpdateItems: vi.fn(async () => undefined),
    localAddItems: vi.fn(async () => undefined),
    localUpdateItems: vi.fn(async () => undefined),
    localDeleteItems: vi.fn(async () => undefined),
    playerSelect: vi.fn(async () => undefined),
    playerDeselect: vi.fn(async () => undefined),
    broadcastSendMessage: vi.fn(async () => undefined),
    notificationShow: vi.fn(async () => "notif-1"),
    notificationClose: vi.fn(async () => undefined),
    popoverOpen: vi.fn(async () => undefined),
    viewportTransformPoint: vi.fn(async (p: { x: number; y: number }) => p),
    gridScale: { parsed: { multiplier: 5, unit: "ft" }, raw: "5ft" },
    gridDpi: 150,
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
          sdkHarness.readyListeners.push(cb);
          return () => undefined;
        }),
        grid: {
          getDpi: vi.fn(async () => sdkHarness.gridDpi),
          getScale: vi.fn(async () => sdkHarness.gridScale),
          onChange: vi.fn((cb: (grid: { dpi: number }) => void) => {
            sdkHarness.gridListeners.push(cb);
            return () => undefined;
          }),
        },
        items: {
          getItems: sdkHarness.getItems,
          onChange: vi.fn((cb: (items: unknown[]) => void) => {
            sdkHarness.itemListeners.push(cb);
            return () => undefined;
          }),
          updateItems: sdkHarness.sceneUpdateItems,
        },
        local: {
          addItems: sdkHarness.localAddItems,
          updateItems: sdkHarness.localUpdateItems,
          deleteItems: sdkHarness.localDeleteItems,
        },
      },
      player: {
        id: "player-1",
        getId: vi.fn(async () => sdkHarness.playerId),
        getRole: vi.fn(async () => sdkHarness.playerRole),
        getSelection: vi.fn(async () => sdkHarness.playerSelection),
        select: sdkHarness.playerSelect,
        deselect: sdkHarness.playerDeselect,
        onChange: vi.fn(
          (cb: (player: { selection?: string[] }) => void) => {
            sdkHarness.playerListeners.push(cb);
            return () => undefined;
          }
        ),
      },
      party: {
        getPlayers: vi.fn(async () => sdkHarness.players),
        onChange: vi.fn(
          (cb: (players: Array<{ id: string; connectionId: string }>) => void) => {
            sdkHarness.partyListeners.push(cb);
            return () => undefined;
          }
        ),
      },
      tool: {
        getActiveTool: vi.fn(async () => sdkHarness.activeTool),
        createAction: vi.fn(async (cfg: { id: string; onClick: () => void }) => {
          sdkHarness.toolActionConfigs.push(cfg);
        }),
        onToolChange: vi.fn((cb: (id: string) => void) => {
          sdkHarness.toolListeners.push(cb);
          return () => undefined;
        }),
      },
      notification: {
        show: sdkHarness.notificationShow,
        close: sdkHarness.notificationClose,
      },
      popover: {
        open: sdkHarness.popoverOpen,
      },
      viewport: {
        transformPoint: sdkHarness.viewportTransformPoint,
      },
      broadcast: {
        sendMessage: sdkHarness.broadcastSendMessage,
        onMessage: vi.fn(
          (
            channel: string,
            cb: (event: { connectionId: string; data: unknown }) => void
          ) => {
            const arr = sdkHarness.broadcastListeners.get(channel) ?? [];
            arr.push(cb);
            sdkHarness.broadcastListeners.set(channel, arr);
            return () => undefined;
          }
        ),
      },
    },
  };
});

import {
  buildBillboard,
  buildImage,
  buildLine,
  buildShape,
  Item,
} from "@owlbear-rodeo/sdk";
import { Patcher } from "../src/background/reconcile/Patcher";
import { Reconciler, ReconcileSummary } from "../src/background/reconcile/Reconciler";
import { createOverlayController } from "../src/background/overlay";
import { LightOverlayReactor } from "../src/background/reconcile/reactors/LightOverlayReactor";
import { OpeningOverlayReactor } from "../src/background/reconcile/reactors/OpeningOverlayReactor";
import { OpeningReactor } from "../src/background/reconcile/reactors/OpeningReactor";
import { WallReactor } from "../src/background/reconcile/reactors/WallReactor";
import { LightReactor } from "../src/background/reconcile/reactors/LightReactor";
import { SelfLightReactor } from "../src/background/reconcile/reactors/SelfLightReactor";
import { PlayerOpeningOverlay } from "../src/background/reconcile/PlayerOpeningOverlay";
import { MovementController } from "../src/background/interaction/MovementController";
import { initBroadcastController } from "../src/background/interaction/BroadcastController";
import { PlayerInteractionController } from "../src/background/interaction/PlayerInteractionController";
import { OPENING_ACTION_CHANNEL } from "../src/types/Broadcast";
import { createOpening, readOpenings } from "../src/types/Opening";
import { DEFAULT_PLAYER_CONTROLS, DEFAULT_ROOM_SETTINGS } from "../src/types/Settings";
import { getPluginId } from "../src/util/getPluginId";

beforeEach(() => {
  sdkHarness.readyListeners.length = 0;
  sdkHarness.itemListeners.length = 0;
  sdkHarness.toolListeners.length = 0;
  sdkHarness.playerListeners.length = 0;
  sdkHarness.gridListeners.length = 0;
  sdkHarness.partyListeners.length = 0;
  sdkHarness.toolActionConfigs.length = 0;
  sdkHarness.broadcastListeners.clear();
  sdkHarness.activeTool = "rodeo.owlbear.tool/move";
  sdkHarness.playerRole = "PLAYER";
  sdkHarness.playerSelection = [];
  sdkHarness.players = [{ id: "player-1", connectionId: "conn-1" }];
  sdkHarness.getItems.mockReset();
  sdkHarness.getItems.mockResolvedValue([]);
  sdkHarness.sceneUpdateItems.mockReset();
  sdkHarness.sceneUpdateItems.mockResolvedValue(undefined);
  sdkHarness.localAddItems.mockReset();
  sdkHarness.localAddItems.mockResolvedValue(undefined);
  sdkHarness.localUpdateItems.mockReset();
  sdkHarness.localUpdateItems.mockResolvedValue(undefined);
  sdkHarness.localDeleteItems.mockReset();
  sdkHarness.localDeleteItems.mockResolvedValue(undefined);
  sdkHarness.playerSelect.mockReset();
  sdkHarness.playerSelect.mockResolvedValue(undefined);
  sdkHarness.playerDeselect.mockReset();
  sdkHarness.playerDeselect.mockResolvedValue(undefined);
  sdkHarness.broadcastSendMessage.mockReset();
  sdkHarness.broadcastSendMessage.mockResolvedValue(undefined);
  sdkHarness.notificationShow.mockReset();
  sdkHarness.notificationShow.mockResolvedValue("notif-1");
  sdkHarness.notificationClose.mockReset();
  sdkHarness.notificationClose.mockResolvedValue(undefined);
  sdkHarness.popoverOpen.mockReset();
  sdkHarness.popoverOpen.mockResolvedValue(undefined);
});

describe("Patcher, Reconciler, Overlay, Movement, and Broadcast", () => {
  it("buffers mutations while Patcher is not ready and executes add -> update -> delete on ready", async () => {
    const order: string[] = [];
    sdkHarness.localAddItems.mockImplementation(async () => {
      order.push("add");
    });
    sdkHarness.localUpdateItems.mockImplementation(async () => {
      order.push("update");
    });
    sdkHarness.localDeleteItems.mockImplementation(async () => {
      order.push("delete");
    });

    const patcher = new Patcher();
    const dummy = buildBillboard({
      url: "https://example.com/a.png",
      mime: "image/png",
      width: 10,
      height: 10,
    })
      .id("b-1")
      .build();

    patcher.addItems(dummy);
    patcher.updateItems(["b-keep", () => undefined]);
    patcher.deleteItems("b-old");
    await patcher.submitChanges();
    expect(order).toEqual([]);

    patcher.setReady(true);
    await patcher.whenSubmitted();
    expect(order).toEqual(["add", "update", "delete"]);
  });

  it("ignores stale Reconciler getItems snapshots and reports token-only summaries", async () => {
    let resolveStale!: (items: Item[]) => void;
    sdkHarness.getItems
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveStale = resolve;
          })
      )
      .mockResolvedValueOnce([]);

    const reconciler = new Reconciler();
    reconciler.register(new OpeningReactor(reconciler));
    reconciler.register(new WallReactor(reconciler));
    const summaries: ReconcileSummary[] = [];
    reconciler.onAfterReconcile((_items, summary) => {
      summaries.push(summary);
    });

    // Trigger gen 1 -> reset -> gen 2
    sdkHarness.readyListeners[0](true);
    sdkHarness.readyListeners[0](false);
    sdkHarness.readyListeners[0](true);
    await new Promise((r) => setTimeout(r, 0));

    const rogueToken = buildImage(
      { url: "https://example.com/t.png", mime: "image/png", width: 150, height: 150 },
      { dpi: 150, offset: { x: 0, y: 0 } }
    )
      .id("stale-token")
      .layer("CHARACTER")
      .build();
    resolveStale([rogueToken]);
    await new Promise((r) => setTimeout(r, 0));
    expect(reconciler.getItems()).toEqual([]);

    // Emit live token movement update
    summaries.length = 0;
    sdkHarness.itemListeners[0]([rogueToken]);
    expect(summaries).toHaveLength(1);
    expect(summaries[0]).toEqual({
      lightsChanged: false,
      openingsChanged: false,
      wallsChanged: false,
      tokensChanged: true,
      sceneReset: false,
    });

    reconciler.delete();
  });

  it("mounts fog overlays only when active tool is fog and role verifies as GM", async () => {
    const reconciler = new Reconciler();
    let currentRole: "GM" | "PLAYER" = "GM";
    sdkHarness.playerRole = "GM";
    sdkHarness.activeTool = "rodeo.owlbear.tool/fog";

    const controller = createOverlayController(reconciler, () => currentRole);
    await new Promise((r) => setTimeout(r, 0));

    expect(reconciler.find(LightOverlayReactor)).not.toBeNull();
    expect(reconciler.find(OpeningOverlayReactor)).not.toBeNull();

    currentRole = "PLAYER";
    controller.syncRole();
    expect(reconciler.find(LightOverlayReactor)).toBeNull();
    expect(reconciler.find(OpeningOverlayReactor)).toBeNull();

    controller.dispose();
    reconciler.delete();
  });

  it("serializes PlayerOpeningOverlay syncs, respects one-way LoS, and applies optimistic updates", async () => {
    const door = createOpening(
      "door",
      { distance: 80, index: 0 },
      { distance: 120, index: 0 },
      "door-ow"
    );
    door.direction = "up";

    const wall = buildLine()
      .id("wall-ow")
      .layer("FOG")
      .startPosition({ x: 0, y: 0 })
      .endPosition({ x: 200, y: 0 })
      .strokeWidth(10)
      .metadata({ [getPluginId("openings")]: [door] })
      .build();

    const frontLight = buildImage(
      { url: "https://example.com/p.png", mime: "image/png", width: 150, height: 150 },
      { dpi: 150, offset: { x: 0, y: 0 } }
    )
      .id("light-front")
      .layer("CHARACTER")
      .position({ x: 100, y: 80 })
      .metadata({
        [getPluginId("light")]: {
          attenuationRadius: 300,
          lightType: "PRIMARY",
        },
      })
      .build();

    const backLight = {
      ...frontLight,
      id: "light-back",
      position: { x: 100, y: -80 },
      lastModified: "2026-12-12T00:00:02.000Z",
    };

    sdkHarness.getItems.mockResolvedValue([wall, frontLight]);

    const reconciler = new Reconciler();
    reconciler.register(new LightReactor(reconciler));
    reconciler.register(new SelfLightReactor(reconciler));
    reconciler.register(new OpeningReactor(reconciler));
    reconciler.register(new WallReactor(reconciler));
    sdkHarness.readyListeners[0](true);
    await new Promise((r) => setTimeout(r, 0));
    await reconciler.patcher.whenSubmitted();

    let releaseAdd!: () => void;
    sdkHarness.localAddItems.mockClear();
    sdkHarness.localUpdateItems.mockClear();
    sdkHarness.localAddItems.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          releaseAdd = () => resolve(undefined);
        })
    );

    const overlay = new PlayerOpeningOverlay(reconciler);
    overlay.start();
    // Schedule an overlapping sync immediately before localAddItems finishes
    sdkHarness.itemListeners[0]([
      wall,
      { ...frontLight, lastModified: "2026-12-12T00:00:01.000Z" },
    ]);
    await new Promise((r) => setTimeout(r, 0));
    expect(sdkHarness.localAddItems).toHaveBeenCalledTimes(1);

    releaseAdd();
    await new Promise((r) => setTimeout(r, 10));
    expect(overlay.getVisibleHandles()).toHaveLength(1);

    // Optimistic state flip updates billboard immediately
    overlay.applyOptimisticOpening("wall-ow", "door-ow", {
      ...door,
      open: true,
      passable: true,
    });
    await new Promise((r) => setTimeout(r, 10));
    expect(sdkHarness.localUpdateItems).toHaveBeenCalled();

    // Moving light to the blocked (-y) side hides the one-way door billboard
    sdkHarness.itemListeners[0]([wall, backLight]);
    await new Promise((r) => setTimeout(r, 10));
    expect(overlay.getVisibleHandles()).toHaveLength(0);

    overlay.stop();
    reconciler.delete();
  });

  it("allows L-corner MovementController bypass via WallReactor corner waypoints while reverting through-wall moves", async () => {
    const sealedRoom = buildShape()
      .id("l-wall")
      .layer("FOG")
      .shapeType("RECTANGLE")
      .position({ x: -100, y: -100 })
      .width(200)
      .height(200)
      .strokeWidth(4)
      .build();

    const token = buildImage(
      { url: "https://example.com/tok.png", mime: "image/png", width: 150, height: 150 },
      { dpi: 150, offset: { x: 0, y: 0 } }
    )
      .id("tok-1")
      .layer("CHARACTER")
      .createdUserId("player-1")
      .lastModifiedUserId("player-1")
      .position({ x: -120, y: -60 })
      .build();

    sdkHarness.getItems.mockResolvedValue([sealedRoom, token]);

    const reconciler = new Reconciler();
    reconciler.register(new OpeningReactor(reconciler));
    reconciler.register(new WallReactor(reconciler));
    sdkHarness.readyListeners[0](true);
    await new Promise((r) => setTimeout(r, 0));

    const movement = new MovementController(reconciler);
    movement.start();

    // Step 1: move around top-left exterior corner (-120, -60) -> (-60, -120): chord clips, corner waypoint permits bypass
    sdkHarness.itemListeners[0]([
      sealedRoom,
      { ...token, position: { x: -60, y: -120 }, lastModified: "2" },
    ]);
    expect(sdkHarness.sceneUpdateItems).not.toHaveBeenCalled();

    // Step 2: attempt entering sealed room from outside (-120, 0) -> (0, 0): blocked with no bypass
    sdkHarness.itemListeners[0]([
      sealedRoom,
      { ...token, position: { x: -120, y: 0 }, lastModified: "3" },
    ]);
    sdkHarness.itemListeners[0]([
      sealedRoom,
      { ...token, position: { x: 0, y: 0 }, lastModified: "4" },
    ]);
    expect(sdkHarness.sceneUpdateItems).toHaveBeenCalledTimes(1);

    movement.stop();
    reconciler.delete();
  });

  it("authoritatively validates broadcast player actions on GM client", async () => {
    const unlockedDoor = createOpening(
      "door",
      { distance: 80, index: 0 },
      { distance: 120, index: 0 },
      "door-open"
    );
    const lockedDoor = {
      ...createOpening(
        "door",
        { distance: 140, index: 0 },
        { distance: 180, index: 0 },
        "door-locked"
      ),
      locked: true,
    };

    const wall = buildLine()
      .id("wall-bc")
      .layer("FOG")
      .startPosition({ x: 0, y: 0 })
      .endPosition({ x: 250, y: 0 })
      .strokeWidth(10)
      .metadata({ [getPluginId("openings")]: [unlockedDoor, lockedDoor] })
      .build();

    const playerToken = buildImage(
      { url: "https://example.com/tok.png", mime: "image/png", width: 150, height: 150 },
      { dpi: 150, offset: { x: 0, y: 0 } }
    )
      .id("p-tok")
      .layer("CHARACTER")
      .createdUserId("player-1")
      .position({ x: 100, y: 60 })
      .metadata({
        [getPluginId("light")]: {
          attenuationRadius: 300,
          lightType: "PRIMARY",
        },
      })
      .build();

    sdkHarness.getItems.mockResolvedValue([wall, playerToken]);

    const reconciler = new Reconciler();
    const openingReactor = new OpeningReactor(reconciler);
    reconciler.register(new LightReactor(reconciler));
    reconciler.register(new SelfLightReactor(reconciler));
    reconciler.register(openingReactor);
    const wallReactor = new WallReactor(reconciler);
    reconciler.register(wallReactor);
    sdkHarness.readyListeners[0](true);
    await new Promise((r) => setTimeout(r, 0));

    let role: "GM" | "PLAYER" = "GM";
    const stopBc = initBroadcastController({
      reconciler,
      openingReactor,
      wallReactor,
      getRole: () => role,
      getRoomSettings: () => ({
        ...DEFAULT_ROOM_SETTINGS,
        interactionDistanceEnabled: true,
        interactionDistanceFt: 5,
      }),
    });

    const listener = sdkHarness.broadcastListeners.get(OPENING_ACTION_CHANNEL)![0];

    // Reject locked door
    listener({
      connectionId: "conn-1",
      data: { wallId: "wall-bc", openingId: "door-locked", action: "toggle-open" },
    });
    await new Promise((r) => setTimeout(r, 10));
    expect(sdkHarness.sceneUpdateItems).not.toHaveBeenCalled();

    // Reject when receiver is not GM
    role = "PLAYER";
    listener({
      connectionId: "conn-1",
      data: { wallId: "wall-bc", openingId: "door-open", action: "toggle-open" },
    });
    await new Promise((r) => setTimeout(r, 10));
    expect(sdkHarness.sceneUpdateItems).not.toHaveBeenCalled();

    // Accept valid visible in-range opening on GM
    role = "GM";
    listener({
      connectionId: "conn-1",
      data: { wallId: "wall-bc", openingId: "door-open", action: "toggle-open" },
    });
    await new Promise((r) => setTimeout(r, 10));
    expect(sdkHarness.sceneUpdateItems).toHaveBeenCalledTimes(1);

    const draft = structuredClone(wall);
    const updater = (
      sdkHarness.sceneUpdateItems.mock.calls[0] as unknown as [
        string[],
        (drafts: Item[]) => void,
      ]
    )[1];
    updater([draft]);
    const saved = readOpenings(draft.metadata);
    expect(saved.find((o) => o.id === "door-open")?.open).toBe(true);

    stopBc();
    reconciler.delete();
  });

  // Assisted-by: Antigravity:gemini-4-neon (2026-12-12)
  it("requires OpeningReactor to be registered before constructing WallReactor and boots cleanly in main.ts order", async () => {
    const brokenReconciler = new Reconciler();
    expect(() => new WallReactor(brokenReconciler)).toThrow(
      "Unable to create WallReactor: OpeningReactor must exist"
    );
    brokenReconciler.delete();

    const existingDoor = createOpening(
      "door",
      { distance: 40, index: 0 },
      { distance: 100, index: 0 },
      "existing-door"
    );
    const existingWall = buildLine()
      .id("existing-wall")
      .layer("FOG")
      .startPosition({ x: 0, y: 0 })
      .endPosition({ x: 160, y: 0 })
      .strokeWidth(10)
      .metadata({ [getPluginId("openings")]: [existingDoor] })
      .build();

    sdkHarness.getItems.mockResolvedValue([existingWall]);

    const reconciler = new Reconciler();
    reconciler.setRole("GM");
    const openingReactor = new OpeningReactor(reconciler);
    reconciler.register(
      new LightReactor(reconciler),
      new SelfLightReactor(reconciler),
      openingReactor
    );
    const wallReactor = new WallReactor(reconciler);
    reconciler.register(wallReactor);

    const overlay = new PlayerOpeningOverlay(reconciler);
    const movement = new MovementController(reconciler);

    sdkHarness.readyListeners[sdkHarness.readyListeners.length - 1](true);
    await new Promise((r) => setTimeout(r, 0));
    await reconciler.patcher.whenSubmitted();

    expect(openingReactor.getOpenings()).toHaveLength(1);
    expect(wallReactor.getVisionSegments().length).toBeGreaterThan(0);

    overlay.stop();
    movement.stop();
    reconciler.delete();
  });

  // Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
  it("recovers Patcher and PlayerOpeningOverlay after transient SDK rejections and expires unconfirmed optimistic state", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    try {
      const patcher = new Patcher();
      patcher.setReady(true);
      const dummy1 = buildBillboard({
        url: "https://example.com/a.png",
        mime: "image/png",
        width: 10,
        height: 10,
      })
        .id("b-err-1")
        .build();
      const dummy2 = { ...dummy1, id: "b-ok-2" };

      sdkHarness.localAddItems.mockRejectedValueOnce(new Error("transient add failure"));
      patcher.addItems(dummy1);
      await expect(patcher.submitChanges()).rejects.toThrow("transient add failure");

      // Next mutation must still execute without queue deadlock
      patcher.addItems(dummy2);
      await patcher.submitChanges();
      await patcher.whenSubmitted();
      expect(sdkHarness.localAddItems).toHaveBeenCalledTimes(2);
      expect(errorSpy).toHaveBeenCalled();

      // PlayerOpeningOverlay recovery + optimistic TTL rollback
      const door = createOpening("door", { distance: 60, index: 0 }, { distance: 140, index: 0 }, "door-ttl");
      const wall = buildLine()
        .id("wall-ttl")
        .layer("FOG")
        .startPosition({ x: 0, y: 0 })
        .endPosition({ x: 200, y: 0 })
        .strokeWidth(10)
        .metadata({ [getPluginId("openings")]: [door] })
        .build();
      const light = buildImage(
        { url: "https://example.com/p.png", mime: "image/png", width: 150, height: 150 },
        { dpi: 150, offset: { x: 0, y: 0 } }
      )
        .id("light-ttl")
        .layer("CHARACTER")
        .position({ x: 100, y: 80 })
        .metadata({
          [getPluginId("light")]: { attenuationRadius: 300, lightType: "PRIMARY" },
        })
        .build();

      sdkHarness.getItems.mockResolvedValue([wall, light]);
      const reconciler = new Reconciler();
      const openingReactor = new OpeningReactor(reconciler);
      reconciler.register(
        new LightReactor(reconciler),
        new SelfLightReactor(reconciler),
        openingReactor
      );
      reconciler.register(new WallReactor(reconciler));
      sdkHarness.readyListeners[sdkHarness.readyListeners.length - 1](true);
      await new Promise((r) => setTimeout(r, 0));
      await reconciler.patcher.whenSubmitted();

      sdkHarness.localAddItems.mockRejectedValueOnce(new Error("overlay transient"));
      const overlay = new PlayerOpeningOverlay(reconciler);
      overlay.start();
      await new Promise((r) => setTimeout(r, 10));

      // Trigger follow-up reconcile; queue continues cleanly
      sdkHarness.localAddItems.mockResolvedValue(undefined);
      sdkHarness.itemListeners[sdkHarness.itemListeners.length - 1]([
        wall,
        { ...light, lastModified: "ttl-1" },
      ]);
      await new Promise((r) => setTimeout(r, 10));
      const initialHandles = overlay.getVisibleHandles();
      expect(initialHandles).toHaveLength(1);
      expect(initialHandles[0].opening.open).toBe(false);

      vi.useFakeTimers();
      const setTimeoutSpy = vi
        .spyOn(window, "setTimeout")
        .mockImplementation((cb: TimerHandler, ms?: number) =>
          globalThis.setTimeout(cb as () => void, ms) as unknown as number
        );
      const clearTimeoutSpy = vi
        .spyOn(window, "clearTimeout")
        .mockImplementation((id?: number) => {
          globalThis.clearTimeout(id);
        });
      try {
        overlay.applyOptimisticOpening("wall-ttl", "door-ttl", {
          ...door,
          open: true,
          passable: true,
        });
        await vi.advanceTimersByTimeAsync(10);
        expect(overlay.getVisibleHandles()[0].opening.open).toBe(true);

        // Wait past OPTIMISTIC_TTL_MS (1200ms): overlay automatically rolls back to canonical closed state
        await vi.advanceTimersByTimeAsync(1250);
        await vi.advanceTimersByTimeAsync(10);
        expect(overlay.getVisibleHandles()[0].opening.open).toBe(false);
      } finally {
        setTimeoutSpy.mockRestore();
        clearTimeoutSpy.mockRestore();
        vi.useRealTimers();
      }

      overlay.stop();
      reconciler.delete();
    } finally {
      errorSpy.mockRestore();
    }
  });

  // Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
  it("flips dynamicTwoWaySightBarrier points by player token side and blocks side-of-window Line bypass", async () => {
    const sightWindow = {
      ...createOpening("window", { distance: 60, index: 0 }, { distance: 140, index: 0 }, "win-barrier"),
      open: true,
      passable: false,
    };
    const wall = buildLine()
      .id("wall-line-win")
      .layer("FOG")
      .startPosition({ x: 0, y: 0 })
      .endPosition({ x: 200, y: 0 })
      .strokeWidth(10)
      .metadata({ [getPluginId("openings")]: [sightWindow] })
      .build();

    const token = buildImage(
      { url: "https://example.com/tok.png", mime: "image/png", width: 150, height: 150 },
      { dpi: 150, offset: { x: 0, y: 0 } }
    )
      .id("tok-win")
      .layer("CHARACTER")
      .createdUserId("player-1")
      .lastModifiedUserId("player-1")
      .position({ x: 100, y: 80 })
      .build();

    sdkHarness.getItems.mockResolvedValue([wall, token]);

    const reconciler = new Reconciler();
    const openingReactor = new OpeningReactor(reconciler);
    reconciler.register(openingReactor);
    const wallReactor = new WallReactor(reconciler);
    reconciler.register(wallReactor);
    sdkHarness.readyListeners[sdkHarness.readyListeners.length - 1](true);
    await new Promise((r) => setTimeout(r, 0));
    await reconciler.patcher.whenSubmitted();

    const addedWalls = sdkHarness.localAddItems.mock.calls.flatMap(
      (c) => (c as unknown as [Item[]])[0]
    ) as Array<{ id: string; blocking?: boolean; doubleSided?: boolean; points: Array<{ x: number; y: number }> }>;
    const barrierItem = addedWalls.find((w) => w.blocking === true && w.doubleSided === false);
    expect(barrierItem).toBeDefined();

    const movement = new MovementController(reconciler);
    sdkHarness.localUpdateItems.mockClear();
    movement.start();
    await new Promise((r) => setTimeout(r, 0));

    // Attempt diagonal/side crossing through the sight-open passage-blocked window area (142, 40) -> (142, -40)
    sdkHarness.itemListeners[sdkHarness.itemListeners.length - 1]([
      wall,
      { ...token, position: { x: 142, y: 40 }, lastModified: "w-1" },
    ]);
    sdkHarness.itemListeners[sdkHarness.itemListeners.length - 1]([
      wall,
      { ...token, position: { x: 142, y: -40 }, lastModified: "w-2" },
    ]);
    expect(sdkHarness.sceneUpdateItems).toHaveBeenCalledTimes(1);

    // Move token legally far around outside wall to opposite side (100, -100): barrier wall flips points order
    sdkHarness.sceneUpdateItems.mockClear();
    sdkHarness.localUpdateItems.mockClear();
    sdkHarness.itemListeners[sdkHarness.itemListeners.length - 1]([
      wall,
      { ...token, position: { x: 260, y: 40 }, lastModified: "w-3" },
    ]);
    sdkHarness.itemListeners[sdkHarness.itemListeners.length - 1]([
      wall,
      { ...token, position: { x: 260, y: -100 }, lastModified: "w-4" },
    ]);
    sdkHarness.itemListeners[sdkHarness.itemListeners.length - 1]([
      wall,
      { ...token, position: { x: 100, y: -100 }, lastModified: "w-5" },
    ]);
    await new Promise((r) => setTimeout(r, 10));

    expect(sdkHarness.localUpdateItems).toHaveBeenCalled();
    const lastCall = sdkHarness.localUpdateItems.mock.calls[
      sdkHarness.localUpdateItems.mock.calls.length - 1
    ] as unknown as [string[], (drafts: Array<{ id: string; points: Array<{ x: number; y: number }>; blocking: boolean }>) => void];
    expect(lastCall[0]).toContain(barrierItem!.id);

    movement.stop();
    reconciler.delete();
  });

  // Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
  it("never selects player token on billboard clicks, notifies plain Too Far, and enforces allowedDir with empty tokens", async () => {
    const oneWayDoor = createOpening("door", { distance: 60, index: 0 }, { distance: 140, index: 0 }, "door-pic");
    oneWayDoor.direction = "up";

    const unlockedDoor = createOpening("door", { distance: 150, index: 0 }, { distance: 200, index: 0 }, "door-unlocked");
    const lockedDoor = {
      ...createOpening("door", { distance: 210, index: 0 }, { distance: 260, index: 0 }, "door-locked"),
      locked: true,
    };

    const wall = buildLine()
      .id("wall-pic")
      .layer("FOG")
      .startPosition({ x: 0, y: 0 })
      .endPosition({ x: 300, y: 0 })
      .strokeWidth(10)
      .metadata({ [getPluginId("openings")]: [oneWayDoor, unlockedDoor, lockedDoor] })
      .build();

    const lightAndToken = buildImage(
      { url: "https://example.com/tok.png", mime: "image/png", width: 150, height: 150 },
      { dpi: 150, offset: { x: 0, y: 0 } }
    )
      .id("tok-pic")
      .layer("CHARACTER")
      .createdUserId("player-1")
      .position({ x: 175, y: 60 })
      .metadata({
        [getPluginId("light")]: { attenuationRadius: 500, lightType: "PRIMARY" },
      })
      .build();

    sdkHarness.getItems.mockResolvedValue([wall, lightAndToken]);

    const reconciler = new Reconciler();
    const openingReactor = new OpeningReactor(reconciler);
    reconciler.register(
      new LightReactor(reconciler),
      new SelfLightReactor(reconciler),
      openingReactor
    );
    reconciler.register(new WallReactor(reconciler));
    sdkHarness.readyListeners[sdkHarness.readyListeners.length - 1](true);
    await new Promise((r) => setTimeout(r, 0));
    await reconciler.patcher.whenSubmitted();

    const overlay = new PlayerOpeningOverlay(reconciler);
    overlay.start();
    await new Promise((r) => setTimeout(r, 10));

    let maxDistEnabled = true;
    const interaction = new PlayerInteractionController({
      reconciler,
      overlay,
      getRoomSettings: () => ({
        ...DEFAULT_ROOM_SETTINGS,
        interactionDistanceEnabled: maxDistEnabled,
        interactionDistanceFt: 1, // 30px
      }),
      getPlayerControls: () => ({ ...DEFAULT_PLAYER_CONTROLS, clickMode: "single" }),
      getLanguage: () => "en",
    });
    interaction.start();
    await new Promise((r) => setTimeout(r, 0));

    const handles = overlay.getVisibleHandles();
    const unlockedHandle = handles.find((h) => h.openingId === "door-unlocked")!;
    const lockedHandle = handles.find((h) => h.openingId === "door-locked")!;
    const oneWayHandle = handles.find((h) => h.openingId === "door-pic")!;

    // Select token first, then clear selection before billboard click
    sdkHarness.playerListeners[sdkHarness.playerListeners.length - 1]({ selection: ["tok-pic"] });
    sdkHarness.playerListeners[sdkHarness.playerListeners.length - 1]({ selection: [] });

    vi.useFakeTimers();
    try {
      // Too far click: notifies plain "Too Far" (no ft limit) and does NOT call OBR.player.select
      sdkHarness.playerListeners[sdkHarness.playerListeners.length - 1]({
        selection: [unlockedHandle.billboardId],
      });
      await vi.advanceTimersByTimeAsync(10);
      expect(sdkHarness.playerDeselect).toHaveBeenCalledWith([unlockedHandle.billboardId]);
      expect(sdkHarness.playerSelect).not.toHaveBeenCalled();
      expect(sdkHarness.notificationShow).toHaveBeenCalledWith("Too Far", "INFO");
      const firstMsg = sdkHarness.notificationShow.mock.calls[0]?.[0] as string;
      expect(firstMsg).not.toMatch(/ft/i);

      // Advance past NOTIFICATION_COOLDOWN_MS (600ms) and disable range check -> locked door notifies Locked
      await vi.advanceTimersByTimeAsync(650);
      maxDistEnabled = false;
      sdkHarness.playerListeners[sdkHarness.playerListeners.length - 1]({
        selection: [lockedHandle.billboardId],
      });
      await vi.advanceTimersByTimeAsync(10);
      expect(sdkHarness.playerSelect).not.toHaveBeenCalled();
      expect(sdkHarness.notificationShow).toHaveBeenLastCalledWith("Locked", "WARNING");

      // Normal unlocked click -> broadcasts toggle-open and does NOT call OBR.player.select
      sdkHarness.playerListeners[sdkHarness.playerListeners.length - 1]({
        selection: [unlockedHandle.billboardId],
      });
      await vi.advanceTimersByTimeAsync(10);
      expect(sdkHarness.playerSelect).not.toHaveBeenCalled();
      expect(sdkHarness.broadcastSendMessage).toHaveBeenCalledWith(
        OPENING_ACTION_CHANNEL,
        expect.objectContaining({ openingId: "door-unlocked", action: "toggle-open" }),
        { destination: "REMOTE" }
      );

      // One-way handle with zero player tokens on scene -> rejected even when distance check is off
      const unownedLight = buildImage(
        { url: "https://example.com/gm.png", mime: "image/png", width: 150, height: 150 },
        { dpi: 150, offset: { x: 0, y: 0 } }
      )
        .id("gm-light")
        .layer("PROP")
        .createdUserId("gm-1")
        .position({ x: 100, y: 60 })
        .metadata({
          [getPluginId("light")]: { attenuationRadius: 500, lightType: "PRIMARY" },
        })
        .build();
      sdkHarness.broadcastSendMessage.mockClear();
      sdkHarness.itemListeners[sdkHarness.itemListeners.length - 1]([wall, unownedLight]);
      await vi.advanceTimersByTimeAsync(10);
      sdkHarness.playerListeners[sdkHarness.playerListeners.length - 1]({
        selection: [oneWayHandle.billboardId],
      });
      await vi.advanceTimersByTimeAsync(10);
      expect(sdkHarness.broadcastSendMessage).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }

    interaction.stop();
    overlay.stop();
    reconciler.delete();
  });

  // Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
  it("enforces BroadcastController allowedDir even with distance limit disabled and rate-limits duplicate bursts", async () => {
    const oneWayDoor = createOpening("door", { distance: 60, index: 0 }, { distance: 140, index: 0 }, "door-ow-bc");
    oneWayDoor.direction = "up"; // allowed normal +y (front) vs blocked -y (back)

    const twoWayDoor = createOpening("door", { distance: 150, index: 0 }, { distance: 200, index: 0 }, "door-2w-bc");

    const wall = buildLine()
      .id("wall-bc-sec")
      .layer("FOG")
      .startPosition({ x: 0, y: 0 })
      .endPosition({ x: 250, y: 0 })
      .strokeWidth(10)
      .metadata({ [getPluginId("openings")]: [oneWayDoor, twoWayDoor] })
      .build();

    // Put player token on blocked (+y) side with an independent light on -y side
    const playerTokenBlockedSide = buildImage(
      { url: "https://example.com/tok.png", mime: "image/png", width: 150, height: 150 },
      { dpi: 150, offset: { x: 0, y: 0 } }
    )
      .id("tok-blocked-side")
      .layer("CHARACTER")
      .createdUserId("player-1")
      .position({ x: 100, y: -80 })
      .build();

    const sceneLight = buildImage(
      { url: "https://example.com/l.png", mime: "image/png", width: 150, height: 150 },
      { dpi: 150, offset: { x: 0, y: 0 } }
    )
      .id("light-open-side")
      .layer("PROP")
      .createdUserId("gm-1")
      .position({ x: 100, y: 80 })
      .metadata({
        [getPluginId("light")]: { attenuationRadius: 400, lightType: "PRIMARY" },
      })
      .build();

    sdkHarness.getItems.mockResolvedValue([wall, playerTokenBlockedSide, sceneLight]);

    const reconciler = new Reconciler();
    const openingReactor = new OpeningReactor(reconciler);
    reconciler.register(
      new LightReactor(reconciler),
      new SelfLightReactor(reconciler),
      openingReactor
    );
    const wallReactor = new WallReactor(reconciler);
    reconciler.register(wallReactor);
    sdkHarness.readyListeners[sdkHarness.readyListeners.length - 1](true);
    await new Promise((r) => setTimeout(r, 0));

    const stopBc = initBroadcastController({
      reconciler,
      openingReactor,
      wallReactor,
      getRole: () => "GM",
      getRoomSettings: () => ({
        ...DEFAULT_ROOM_SETTINGS,
        interactionDistanceEnabled: false,
      }),
    });

    const listener = sdkHarness.broadcastListeners.get(OPENING_ACTION_CHANNEL)![0];

    // Wrong side of one-way door must be rejected even with interactionDistanceEnabled = false
    listener({
      connectionId: "conn-1",
      data: { wallId: "wall-bc-sec", openingId: "door-ow-bc", action: "toggle-open" },
    });
    await new Promise((r) => setTimeout(r, 15));
    expect(sdkHarness.sceneUpdateItems).not.toHaveBeenCalled();

    // Two-way door bursts within 250ms must be serialized and rate-limited to 1 update
    listener({
      connectionId: "conn-1",
      data: { wallId: "wall-bc-sec", openingId: "door-2w-bc", action: "toggle-open" },
    });
    listener({
      connectionId: "conn-1",
      data: { wallId: "wall-bc-sec", openingId: "door-2w-bc", action: "toggle-open" },
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(sdkHarness.sceneUpdateItems).toHaveBeenCalledTimes(1);

    stopBc();
    reconciler.delete();
  });
});
