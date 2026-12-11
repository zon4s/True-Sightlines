// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import OBR, { Item, Vector2 } from "@owlbear-rodeo/sdk";
import { isOpeningPassable } from "../../types/Opening";
import { Reconciler } from "../reconcile/Reconciler";
import { OpeningReactor } from "../reconcile/reactors/OpeningReactor";
import { WallReactor } from "../reconcile/reactors/WallReactor";
import {
  extractWallCornerWaypoints,
  hasReachableBypassPath,
  isMovementBlocked,
  Segment2D,
} from "../util/Geometry";

const REVERT_MATCH_EPSILON = 1.5;
const REVERT_EXPIRY_MS = 1500;

function isTokenLayer(layer: Item["layer"]): boolean {
  return layer === "CHARACTER" || layer === "MOUNT";
}

export class MovementController {
  private reconciler: Reconciler;
  private wallReactor: WallReactor;
  private openingReactor: OpeningReactor;
  private lastValidPositions: Map<string, Vector2> = new Map();
  private inFlightReverts: Map<string, number> = new Map();
  private unsubscribeReconcile: (() => void) | null = null;
  private playerId: string | null = null;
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
        }
      });
    }
    this.seedPositions(this.reconciler.getItems());
    this.unsubscribeReconcile = this.reconciler.onAfterReconcile((items) => {
      this.handleItems(items);
    });
  }

  stop(): void {
    if (!this.active) {
      return;
    }
    this.active = false;
    this.unsubscribeReconcile?.();
    this.unsubscribeReconcile = null;
    this.lastValidPositions.clear();
    this.inFlightReverts.clear();
  }

  private seedPositions(items: Item[]): void {
    this.lastValidPositions.clear();
    for (const item of items) {
      if (isTokenLayer(item.layer)) {
        this.lastValidPositions.set(item.id, { ...item.position });
      }
    }
  }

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
    const barriers = this.wallReactor.getMovementSegments();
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
        isMovementBlocked(prevPos, item.position, barriers) &&
        !this.canBypassBlockedMove(prevPos, item.position, barriers)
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

  private canBypassBlockedMove(
    from: Vector2,
    to: Vector2,
    openingBarriers: Segment2D[]
  ): boolean {
    const fullBarriers = [
      ...this.wallReactor.getSolidWallSegments(),
      ...openingBarriers,
    ];
    const waypoints: Vector2[] = [];
    for (const comp of this.openingReactor.getOpenings()) {
      if (
        !isOpeningPassable(comp.base) ||
        !comp.worldCenter ||
        !comp.worldNormal
      ) {
        continue;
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
    waypoints.push(
      ...extractWallCornerWaypoints(this.wallReactor.getSolidWallPolylines(), 16)
    );
    return hasReachableBypassPath(from, to, fullBarriers, waypoints);
  }
}
