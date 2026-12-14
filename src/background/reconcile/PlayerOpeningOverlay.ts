// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
import OBR, {
  Billboard,
  buildBillboard,
  isBillboard,
  Item,
  Vector2,
} from "@owlbear-rodeo/sdk";
import { Opening } from "../../types/Opening";
import { getPluginId } from "../../util/getPluginId";
import {
  getAllowedDirectionVector,
  getVisibleLights,
  isOpeningVisibleToLights,
} from "../util/Geometry";
import { getOpeningBillboardImage } from "../util/openingVisuals";
import { extractSceneLights } from "../util/playerTokens";
import { Reconciler, ReconcileSummary } from "./Reconciler";
import { OpeningReactor } from "./reactors/OpeningReactor";
import { WallReactor } from "./reactors/WallReactor";

export interface PlayerOpeningHandle {
  billboardId: string;
  wallId: string;
  openingId: string;
  opening: Opening;
  worldCenter: Vector2;
  worldEndpoints: [Vector2, Vector2] | null;
  allowedDir?: Vector2;
  imageUrl: string;
  visible: boolean;
}

interface BillboardPatch {
  id: string;
  position: Vector2;
  imageUrl: string;
  visible: boolean;
}

interface OptimisticOverride {
  opening: Opening;
  expiresAt: number;
}

const OPTIMISTIC_TTL_MS = 1200;

export class PlayerOpeningOverlay {
  private reconciler: Reconciler;
  private openingReactor: OpeningReactor;
  private wallReactor: WallReactor;
  private handlesByOpeningKey: Map<string, PlayerOpeningHandle> = new Map();
  private handlesByBillboardId: Map<string, PlayerOpeningHandle> = new Map();
  private optimisticOverrides: Map<string, OptimisticOverride> = new Map();
  private optimisticTimers: Map<string, number> = new Map();
  private unsubscribeReconcile: (() => void) | null = null;
  private syncChain: Promise<void> = Promise.resolve();
  private pendingSyncItems: Item[] | null = null;
  private syncScheduled = false;
  private generation = 0;
  private active = false;

  constructor(reconciler: Reconciler) {
    this.reconciler = reconciler;
    const openingReactor = reconciler.find(OpeningReactor);
    const wallReactor = reconciler.find(WallReactor);
    if (!openingReactor || !wallReactor) {
      throw Error(
        "PlayerOpeningOverlay requires OpeningReactor and WallReactor"
      );
    }
    this.openingReactor = openingReactor;
    this.wallReactor = wallReactor;
  }

  private enqueueSyncStep(label: string, task: () => Promise<void>): void {
    const run = this.syncChain.then(task);
    this.syncChain = run.catch((err) => {
      console.error(`[True Sightlines] PlayerOpeningOverlay ${label} failed:`, err);
    });
  }

  private clearOptimisticOverride(key: string): void {
    this.optimisticOverrides.delete(key);
    const timer = this.optimisticTimers.get(key);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      this.optimisticTimers.delete(key);
    }
  }

  // Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
  start(): void {
    if (this.active) {
      return;
    }
    this.active = true;
    const gen = ++this.generation;
    this.unsubscribeReconcile = this.reconciler.onAfterReconcile(
      (items, summary) => {
        if (!this.shouldSyncForSummary(summary)) {
          return;
        }
        this.scheduleSync(items, gen);
      }
    );
    this.scheduleSync(this.reconciler.getItems(), gen);
  }

  // Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
  stop(): void {
    if (!this.active) {
      return;
    }
    this.active = false;
    this.generation++;
    this.pendingSyncItems = null;
    this.syncScheduled = false;
    this.unsubscribeReconcile?.();
    this.unsubscribeReconcile = null;
    for (const timer of this.optimisticTimers.values()) {
      window.clearTimeout(timer);
    }
    this.optimisticTimers.clear();
    this.optimisticOverrides.clear();

    this.enqueueSyncStep("stop", async () => {
      if (this.active) {
        return;
      }
      const toDelete = [...this.handlesByBillboardId.keys()];
      this.handlesByOpeningKey.clear();
      this.handlesByBillboardId.clear();
      if (toDelete.length > 0 && this.reconciler.isReady()) {
        await OBR.scene.local.deleteItems(toDelete);
      }
    });
  }

  getHandleByBillboardId(billboardId: string): PlayerOpeningHandle | null {
    const handle = this.handlesByBillboardId.get(billboardId);
    return handle && handle.visible ? handle : null;
  }

  getVisibleHandles(): PlayerOpeningHandle[] {
    const result: PlayerOpeningHandle[] = [];
    for (const handle of this.handlesByOpeningKey.values()) {
      if (handle.visible) {
        result.push(handle);
      }
    }
    return result;
  }

  // Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
  // Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
  applyOptimisticOpening(
    wallId: string,
    openingId: string,
    nextOpening: Opening
  ): void {
    if (!this.active || !this.reconciler.isReady()) {
      return;
    }
    const key = `${wallId}:${openingId}`;
    const handle = this.handlesByOpeningKey.get(key);
    if (!handle) {
      return;
    }
    this.clearOptimisticOverride(key);
    this.optimisticOverrides.set(key, {
      opening: nextOpening,
      expiresAt: Date.now() + OPTIMISTIC_TTL_MS,
    });
    const gen = this.generation;
    const rollbackTimer = window.setTimeout(() => {
      this.optimisticTimers.delete(key);
      if (
        this.optimisticOverrides.delete(key) &&
        this.active &&
        gen === this.generation
      ) {
        this.scheduleSync(this.reconciler.getItems(), gen);
      }
    }, OPTIMISTIC_TTL_MS);
    this.optimisticTimers.set(key, rollbackTimer);

    const nextUrl = getOpeningBillboardImage(nextOpening, "PLAYER").url;
    handle.opening = nextOpening;
    if (handle.imageUrl === nextUrl) {
      return;
    }
    handle.imageUrl = nextUrl;
    const billboardId = handle.billboardId;
    this.enqueueSyncStep("optimistic", async () => {
      if (!this.active || gen !== this.generation || !this.reconciler.isReady()) {
        return;
      }
      await OBR.scene.local.updateItems([billboardId], (drafts) => {
        const item = drafts[0];
        if (item && isBillboard(item) && item.image.url !== nextUrl) {
          item.image.url = nextUrl;
        }
      });
    });
  }

  private shouldSyncForSummary(summary: ReconcileSummary): boolean {
    return (
      summary.lightsChanged ||
      summary.openingsChanged ||
      summary.wallsChanged ||
      summary.sceneReset
    );
  }

  private scheduleSync(items: Item[], gen: number): void {
    this.pendingSyncItems = items;
    if (this.syncScheduled) {
      return;
    }
    this.syncScheduled = true;
    this.enqueueSyncStep("sync", async () => {
      this.syncScheduled = false;
      const latest = this.pendingSyncItems;
      this.pendingSyncItems = null;
      if (!latest || !this.active || gen !== this.generation) {
        return;
      }
      await this.sync(latest, gen);
    });
  }

  private async sync(items: Item[], gen: number): Promise<void> {
    if (!this.active || gen !== this.generation || !this.reconciler.isReady()) {
      return;
    }

    const opaqueSegments = this.wallReactor.getVisionSegments();
    const visionIndex = this.wallReactor.getVisionIndex();
    const activeLights = getVisibleLights(
      extractSceneLights(items, this.reconciler.getGridDpi()),
      opaqueSegments,
      visionIndex
    );

    const now = Date.now();
    const activeNonSecretKeys = new Set<string>();
    const toAdd: Billboard[] = [];
    const toUpdate: BillboardPatch[] = [];

    for (const comp of this.openingReactor.getOpenings()) {
      let opening = comp.base;
      if (opening.secret || !comp.worldCenter || !comp.worldNormal) {
        continue;
      }

      const key = `${comp.wallId}:${opening.id}`;
      activeNonSecretKeys.add(key);

      const override = this.optimisticOverrides.get(key);
      if (override) {
        if (
          now >= override.expiresAt ||
          (override.opening.open === opening.open &&
            override.opening.passable === opening.passable)
        ) {
          this.clearOptimisticOverride(key);
        } else {
          opening = override.opening;
        }
      }

      const allowedDir = getAllowedDirectionVector(
        comp.worldNormal,
        opening.direction
      );
      const visible = isOpeningVisibleToLights(
        comp.worldCenter,
        comp.worldNormal,
        comp.wallStrokeWidth,
        activeLights,
        opaqueSegments,
        allowedDir,
        visionIndex
      );

      const image = getOpeningBillboardImage(opening, "PLAYER");
      const existing = this.handlesByOpeningKey.get(key);

      if (!existing) {
        if (!visible) {
          continue;
        }
        const billboard = buildBillboard(image, {
          dpi: 300,
          offset: { x: 40, y: 40 },
        })
          .position(comp.worldCenter)
          .maxViewScale(2)
          .visible(true)
          .locked(false)
          .disableHit(false)
          .disableAutoZIndex(true)
          .metadata({
            [getPluginId("player-interactive")]: true,
            [getPluginId("opening-wall-id")]: comp.wallId,
            [getPluginId("opening-id")]: opening.id,
          })
          .build();

        const handle: PlayerOpeningHandle = {
          billboardId: billboard.id,
          wallId: comp.wallId,
          openingId: opening.id,
          opening,
          worldCenter: comp.worldCenter,
          worldEndpoints: comp.worldEndpoints,
          allowedDir,
          imageUrl: image.url,
          visible: true,
        };
        this.handlesByOpeningKey.set(key, handle);
        this.handlesByBillboardId.set(billboard.id, handle);
        toAdd.push(billboard);
      } else {
        const moved =
          existing.worldCenter.x !== comp.worldCenter.x ||
          existing.worldCenter.y !== comp.worldCenter.y;
        const iconChanged = existing.imageUrl !== image.url;
        const visChanged = existing.visible !== visible;

        existing.opening = opening;
        existing.worldCenter = comp.worldCenter;
        existing.worldEndpoints = comp.worldEndpoints;
        existing.allowedDir = allowedDir;
        existing.imageUrl = image.url;
        existing.visible = visible;

        if (moved || iconChanged || visChanged) {
          toUpdate.push({
            id: existing.billboardId,
            position: comp.worldCenter,
            imageUrl: image.url,
            visible,
          });
        }
      }
    }

    const toDelete: string[] = [];
    for (const [key, handle] of this.handlesByOpeningKey.entries()) {
      if (!activeNonSecretKeys.has(key)) {
        toDelete.push(handle.billboardId);
        this.handlesByOpeningKey.delete(key);
        this.handlesByBillboardId.delete(handle.billboardId);
        this.clearOptimisticOverride(key);
      }
    }

    if (toDelete.length > 0 && this.active && gen === this.generation) {
      await OBR.scene.local.deleteItems(toDelete);
    }
    if (toAdd.length > 0 && this.active && gen === this.generation) {
      await OBR.scene.local.addItems(toAdd);
    }
    if (toUpdate.length > 0 && this.active && gen === this.generation) {
      const updateMap = new Map(toUpdate.map((u) => [u.id, u]));
      await OBR.scene.local.updateItems([...updateMap.keys()], (drafts) => {
        for (const item of drafts) {
          const patch = updateMap.get(item.id);
          if (!patch) {
            continue;
          }
          if (
            item.position.x !== patch.position.x ||
            item.position.y !== patch.position.y
          ) {
            item.position = patch.position;
          }
          if (item.visible !== patch.visible) {
            item.visible = patch.visible;
            item.disableHit = !patch.visible;
            item.locked = !patch.visible;
          }
          if (isBillboard(item) && item.image.url !== patch.imageUrl) {
            item.image.url = patch.imageUrl;
          }
        }
      });
    }
  }
}
