// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import OBR, { Item, Vector2 } from "@owlbear-rodeo/sdk";
import { Reconciler } from "../reconcile/Reconciler";
import { WallReactor } from "../reconcile/reactors/WallReactor";
import { isMovementBlocked } from "../util/Geometry";

const REVERT_MATCH_EPSILON = 0.5;

export class MovementController {
  private reconciler: Reconciler;
  private wallReactor: WallReactor;
  private lastValidPositions: Map<string, Vector2> = new Map();
  private inFlightReverts: Set<string> = new Set();
  private unsubscribeReconcile: (() => void) | null = null;
  private playerId: string | null = null;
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
    void OBR.player.getId().then((id) => {
      if (this.active) {
        this.playerId = id;
      }
    });
    this.seedPositions(this.reconciler.getItems());
    this.unsubscribeReconcile = this.reconciler.onAfterReconcile((items) => {
      void this.handleItems(items);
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
      if (item.layer === "CHARACTER") {
        this.lastValidPositions.set(item.id, { ...item.position });
      }
    }
  }

  private async handleItems(items: Item[]): Promise<void> {
    if (!this.active) {
      return;
    }
    if (items.length === 0) {
      this.lastValidPositions.clear();
      this.inFlightReverts.clear();
      return;
    }

    const playerId = this.playerId ?? (await OBR.player.getId());
    this.playerId = playerId;

    const seenIds = new Set<string>();
    const barriers = this.wallReactor.getMovementSegments();
    const reverts: { id: string; position: Vector2 }[] = [];

    for (const item of items) {
      if (item.layer !== "CHARACTER") {
        continue;
      }
      seenIds.add(item.id);
      const prevPos = this.lastValidPositions.get(item.id);

      if (this.inFlightReverts.has(item.id)) {
        if (
          prevPos &&
          Math.abs(item.position.x - prevPos.x) <= REVERT_MATCH_EPSILON &&
          Math.abs(item.position.y - prevPos.y) <= REVERT_MATCH_EPSILON
        ) {
          this.inFlightReverts.delete(item.id);
        }
        continue;
      }

      if (
        prevPos &&
        item.lastModifiedUserId === playerId &&
        isMovementBlocked(prevPos, item.position, barriers)
      ) {
        this.inFlightReverts.add(item.id);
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
      await OBR.scene.items.updateItems([...revertMap.keys()], (drafts) => {
        for (const draft of drafts) {
          const pos = revertMap.get(draft.id);
          if (pos) {
            draft.position = pos;
          }
        }
      });
    }
  }
}
