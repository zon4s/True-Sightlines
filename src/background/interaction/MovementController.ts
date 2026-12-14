// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
import OBR, { isWall, Item, Vector2 } from "@owlbear-rodeo/sdk";
import { isOpeningPassable } from "../../types/Opening";
import { Reconciler } from "../reconcile/Reconciler";
import { OpeningReactor } from "../reconcile/reactors/OpeningReactor";
import { WallReactor } from "../reconcile/reactors/WallReactor";
import {
  hasReachableBypassPath,
  isMovementBlocked,
  Segment2D,
  shouldBlockOneWayForPoint,
  SpatialSegmentIndex,
} from "../util/Geometry";
import {
  estimateTokenCollisionRadiusPx,
  isTokenLayer,
  resolvePlayerTokens,
} from "../util/playerTokens";

const REVERT_MATCH_EPSILON = 1.5;
const REVERT_EXPIRY_MS = 1500;

function sameIdArray(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) {
      return false;
    }
  }
  return true;
}

export class MovementController {
  private reconciler: Reconciler;
  private wallReactor: WallReactor;
  private openingReactor: OpeningReactor;
  private lastValidPositions: Map<string, Vector2> = new Map();
  private inFlightReverts: Map<string, number> = new Map();
  private unsubscribeReconcile: (() => void) | null = null;
  private unsubscribePlayer: (() => void) | null = null;
  private playerId: string | null = null;
  private selectedIds: string[] = [];
  private syncGeneration = 0;
  private active = false;

  constructor(reconciler: Reconciler) {
    this.reconciler = reconciler;
    const wallReactor = reconciler.find(WallReactor);
    const openingReactor = reconciler.find(OpeningReactor);
    if (!wallReactor || !openingReactor) {
      throw Error("MovementController requires WallReactor and OpeningReactor");
    }
    this.wallReactor = wallReactor;
    this.openingReactor = openingReactor;
  }

  start(): void {
    if (this.active) {
      return;
    }
    this.active = true;
    this.playerId = OBR.player.id || null;
    if (!this.playerId) {
      void OBR.player.getId().then((id) => {
        if (this.active) {
          this.playerId = id;
          void this.syncOneWayWallBlocking();
        }
      });
    }
    void OBR.player.getSelection().then((sel) => {
      if (this.active) {
        this.selectedIds = sel ?? [];
        void this.syncOneWayWallBlocking();
      }
    });
    this.unsubscribePlayer = OBR.player.onChange((player) => {
      const nextSel = player.selection ?? [];
      if (sameIdArray(this.selectedIds, nextSel)) {
        return;
      }
      this.selectedIds = nextSel;
      void this.syncOneWayWallBlocking();
    });

    const initialItems = this.reconciler.getItems();
    this.seedPositions(initialItems);
    void this.syncOneWayWallBlocking();

    this.unsubscribeReconcile = this.reconciler.onAfterReconcile(
      (items, summary) => {
        if (
          !summary.tokensChanged &&
          !summary.wallsChanged &&
          !summary.openingsChanged &&
          !summary.sceneReset
        ) {
          return;
        }
        this.handleItems(items);
        void this.syncOneWayWallBlocking();
      }
    );
  }

  stop(): void {
    if (!this.active) {
      return;
    }
    this.active = false;
    this.syncGeneration++;
    this.unsubscribeReconcile?.();
    this.unsubscribeReconcile = null;
    this.unsubscribePlayer?.();
    this.unsubscribePlayer = null;
    this.selectedIds = [];
    this.lastValidPositions.clear();
    this.inFlightReverts.clear();
    if (this.reconciler.isReady()) {
      void this.releaseOneWayWalls();
    }
  }

  private async releaseOneWayWalls(): Promise<void> {
    await this.reconciler.patcher.whenSubmitted();
    if (this.active || !this.reconciler.isReady()) {
      return;
    }
    const toRelease: string[] = [];
    for (const handle of this.wallReactor.getOneWayWallHandles()) {
      if (handle.blocking) {
        handle.blocking = false;
        toRelease.push(handle.wallId);
      }
    }
    if (toRelease.length > 0) {
      await OBR.scene.local.updateItems(toRelease, (drafts) => {
        for (const item of drafts) {
          if (isWall(item)) {
            item.blocking = false;
          }
        }
      });
    }
  }

  // Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
  private async syncOneWayWallBlocking(): Promise<void> {
    const gen = ++this.syncGeneration;
    await this.reconciler.patcher.whenSubmitted();
    if (
      !this.active ||
      gen !== this.syncGeneration ||
      !this.reconciler.isReady()
    ) {
      return;
    }

    const handles = this.wallReactor.getOneWayWallHandles();
    if (handles.length === 0) {
      return;
    }

    const items = this.reconciler.getItems();
    const gridDpi = this.reconciler.getGridDpi();
    const selectedTokens: Vector2[] = [];
    if (this.selectedIds.length > 0) {
      for (const id of this.selectedIds) {
        const item = this.reconciler.getItem(id);
        if (item && item.visible && isTokenLayer(item.layer)) {
          selectedTokens.push(item.position);
        }
      }
    }
    const refPositions =
      selectedTokens.length > 0
        ? selectedTokens
        : resolvePlayerTokens(
            items,
            this.playerId ?? (OBR.player.id || null),
            [],
            gridDpi
          ).map((t) => t.position);

    const changes = new Map<
      string,
      { blocking?: boolean; points?: Vector2[] }
    >();

    for (const handle of handles) {
      if (handle.dynamicTwoWaySightBarrier && handle.baseNormal) {
        const patch: { blocking?: boolean; points?: Vector2[] } = {};
        if (!handle.blocking) {
          handle.blocking = true;
          patch.blocking = true;
        }
        if (refPositions.length > 0) {
          let nearest = refPositions[0];
          let bestDistSq = Infinity;
          for (const pos of refPositions) {
            const dx = pos.x - handle.center.x;
            const dy = pos.y - handle.center.y;
            const distSq = dx * dx + dy * dy;
            if (distSq < bestDistSq) {
              bestDistSq = distSq;
              nearest = pos;
            }
          }
          // Orient doubleSided(false) so vision from nearest player token looks through the window, while blocking remains true.
          const dot =
            (handle.center.x - nearest.x) * handle.baseNormal.x +
            (handle.center.y - nearest.y) * handle.baseNormal.y;
          const desiredDir =
            dot >= 0
              ? handle.baseNormal
              : {
                  x: -handle.baseNormal.x || 0,
                  y: -handle.baseNormal.y || 0,
                };
          if (
            desiredDir.x * handle.allowedDir.x +
              desiredDir.y * handle.allowedDir.y <
            0
          ) {
            handle.allowedDir = desiredDir;
            handle.localPoints = [...handle.localPoints].reverse();
            patch.points = handle.localPoints;
          }
        }
        if (patch.blocking !== undefined || patch.points !== undefined) {
          changes.set(handle.wallId, patch);
        }
        continue;
      }

      let desiredBlocking = true;
      if (handle.passable && refPositions.length > 0) {
        if (selectedTokens.length > 1) {
          let anyAllowed = false;
          let anyBlocked = false;
          for (const pos of selectedTokens) {
            if (
              shouldBlockOneWayForPoint(
                pos,
                handle.center,
                handle.allowedDir,
                handle.passable
              )
            ) {
              anyBlocked = true;
            } else {
              anyAllowed = true;
            }
          }
          desiredBlocking = anyBlocked || !anyAllowed;
        } else {
          let nearest = refPositions[0];
          let bestDistSq = Infinity;
          for (const pos of refPositions) {
            const dx = pos.x - handle.center.x;
            const dy = pos.y - handle.center.y;
            const distSq = dx * dx + dy * dy;
            if (distSq < bestDistSq) {
              bestDistSq = distSq;
              nearest = pos;
            }
          }
          desiredBlocking = shouldBlockOneWayForPoint(
            nearest,
            handle.center,
            handle.allowedDir,
            handle.passable
          );
        }
      }

      if (handle.blocking !== desiredBlocking) {
        handle.blocking = desiredBlocking;
        changes.set(handle.wallId, { blocking: desiredBlocking });
      }
    }

    if (changes.size > 0) {
      await OBR.scene.local.updateItems([...changes.keys()], (drafts) => {
        for (const item of drafts) {
          if (isWall(item)) {
            const patch = changes.get(item.id);
            if (!patch) {
              continue;
            }
            if (patch.blocking !== undefined) {
              item.blocking = patch.blocking;
            }
            if (patch.points !== undefined) {
              item.points = patch.points;
            }
          }
        }
      });
    }
  }

  private seedPositions(items: Item[]): void {
    this.lastValidPositions.clear();
    for (const item of items) {
      if (isTokenLayer(item.layer)) {
        this.lastValidPositions.set(item.id, { ...item.position });
      }
    }
  }

  // Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
  private handleItems(items: Item[]): void {
    if (!this.active) {
      return;
    }
    if (items.length === 0) {
      this.lastValidPositions.clear();
      this.inFlightReverts.clear();
      return;
    }

    const playerId = this.playerId ?? (OBR.player.id || null);
    if (!playerId) {
      this.seedPositions(items);
      return;
    }
    this.playerId = playerId;

    const now = Date.now();
    const seenIds = new Set<string>();
    const fullBarriers = this.wallReactor.getFullBarrierSegments();
    const fullBarrierIndex = this.wallReactor.getFullBarrierIndex();
    const gridDpi = this.reconciler.getGridDpi();
    const reverts: { id: string; position: Vector2 }[] = [];

    for (const item of items) {
      if (!isTokenLayer(item.layer)) {
        continue;
      }
      seenIds.add(item.id);
      const prevPos = this.lastValidPositions.get(item.id);
      const revertUntil = this.inFlightReverts.get(item.id);

      if (revertUntil !== undefined) {
        const revertedToOrigin =
          prevPos !== undefined &&
          Math.abs(item.position.x - prevPos.x) <= REVERT_MATCH_EPSILON &&
          Math.abs(item.position.y - prevPos.y) <= REVERT_MATCH_EPSILON;
        if (revertedToOrigin || now >= revertUntil) {
          this.inFlightReverts.delete(item.id);
        } else {
          continue;
        }
      }

      if (
        prevPos &&
        item.lastModifiedUserId === playerId &&
        isMovementBlocked(
          prevPos,
          item.position,
          fullBarriers,
          fullBarrierIndex
        ) &&
        !this.canBypassBlockedMove(
          prevPos,
          item.position,
          fullBarriers,
          fullBarrierIndex,
          estimateTokenCollisionRadiusPx(item, gridDpi)
        )
      ) {
        this.inFlightReverts.set(item.id, now + REVERT_EXPIRY_MS);
        reverts.push({ id: item.id, position: { ...prevPos } });
      } else {
        this.lastValidPositions.set(item.id, { ...item.position });
      }
    }

    for (const id of this.lastValidPositions.keys()) {
      if (!seenIds.has(id)) {
        this.lastValidPositions.delete(id);
        this.inFlightReverts.delete(id);
      }
    }

    if (reverts.length > 0) {
      const revertMap = new Map(reverts.map((r) => [r.id, r.position]));
      void OBR.scene.items.updateItems([...revertMap.keys()], (drafts) => {
        for (const draft of drafts) {
          const pos = revertMap.get(draft.id);
          if (pos) {
            draft.position = pos;
          }
        }
      });
    }
  }

  // Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
  // Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
  private canBypassBlockedMove(
    from: Vector2,
    to: Vector2,
    fullBarriers: Segment2D[],
    fullBarrierIndex: SpatialSegmentIndex,
    tokenExcessRadiusPx: number
  ): boolean {
    const waypoints: Vector2[] = [...this.wallReactor.getCornerWaypoints()];
    const minPassableWidth = tokenExcessRadiusPx * 1.4;
    for (const comp of this.openingReactor.getOpenings()) {
      if (
        !isOpeningPassable(comp.base) ||
        !comp.worldCenter ||
        !comp.worldNormal
      ) {
        continue;
      }
      if (minPassableWidth > 0 && comp.worldEndpoints) {
        const width = Math.hypot(
          comp.worldEndpoints[1].x - comp.worldEndpoints[0].x,
          comp.worldEndpoints[1].y - comp.worldEndpoints[0].y
        );
        if (width < minPassableWidth) {
          continue;
        }
      }
      const offset = Math.max(20, comp.wallStrokeWidth * 0.6 + 14);
      waypoints.push(
        {
          x: comp.worldCenter.x + comp.worldNormal.x * offset,
          y: comp.worldCenter.y + comp.worldNormal.y * offset,
        },
        {
          x: comp.worldCenter.x - comp.worldNormal.x * offset,
          y: comp.worldCenter.y - comp.worldNormal.y * offset,
        }
      );
    }
    if (waypoints.length === 0) {
      return false;
    }
    return hasReachableBypassPath(
      from,
      to,
      fullBarriers,
      waypoints,
      180,
      fullBarrierIndex
    );
  }
}
