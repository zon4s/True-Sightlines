import OBR, { isWall, Vector2 } from "@owlbear-rodeo/sdk";
import { Reconciler } from "../reconcile/Reconciler";
import { WallReactor } from "../reconcile/reactors/WallReactor";
import { shouldBlockOneWayForPoint } from "../util/Geometry";
import { isTokenLayer, resolvePlayerTokens } from "../util/playerTokens";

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
  private unsubscribeReconcile: (() => void) | null = null;
  private unsubscribePlayer: (() => void) | null = null;
  private playerId: string | null = null;
  private selectedIds: string[] = [];
  private syncGeneration = 0;
  private active = false;

  constructor(reconciler: Reconciler) {
    this.reconciler = reconciler;
    const wallReactor = reconciler.find(WallReactor);
    if (!wallReactor) {
      throw Error("MovementController requires WallReactor");
    }
    this.wallReactor = wallReactor;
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

    void this.syncOneWayWallBlocking();

    this.unsubscribeReconcile = this.reconciler.onAfterReconcile(
      (_items, summary) => {
        if (
          !summary.tokensChanged &&
          !summary.wallsChanged &&
          !summary.openingsChanged &&
          !summary.sceneReset
        ) {
          return;
        }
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
}
