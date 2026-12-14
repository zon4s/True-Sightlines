// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
import { Patcher } from "./Patcher";
import { Reactor } from "./Reactor";
import OBR, { Item } from "@owlbear-rodeo/sdk";
import { isTokenLayer } from "../util/playerTokens";
import { LightReactor } from "./reactors/LightReactor";
import { OpeningReactor } from "./reactors/OpeningReactor";
import { SelfLightReactor } from "./reactors/SelfLightReactor";
import { WallReactor } from "./reactors/WallReactor";

// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
export interface ReconcileSummary {
  lightsChanged: boolean;
  openingsChanged: boolean;
  wallsChanged: boolean;
  tokensChanged: boolean;
  sceneReset: boolean;
}

function hasTokenChanged(prev: Item, next: Item): boolean {
  return (
    prev.position.x !== next.position.x ||
    prev.position.y !== next.position.y ||
    prev.rotation !== next.rotation ||
    prev.scale.x !== next.scale.x ||
    prev.scale.y !== next.scale.y ||
    prev.visible !== next.visible ||
    prev.createdUserId !== next.createdUserId ||
    prev.lastModifiedUserId !== next.lastModifiedUserId ||
    prev.lastModified !== next.lastModified
  );
}

export class Reconciler {
  private reactors: Reactor[] = [];
  private prevItems: Map<string, Item> = new Map();
  private afterReconcileListeners: Set<
    (items: Item[], summary: ReconcileSummary) => void
  > = new Set();
  private subscriptions: VoidFunction[] = [];
  private ready = false;
  private sceneGeneration = 0;
  private role: "GM" | "PLAYER" = "PLAYER";
  private gridDpi = 150;

  patcher: Patcher = new Patcher();

  constructor() {
    OBR.scene.isReady().then(this.handleSceneReady);
    this.subscriptions.push(
      OBR.scene.items.onChange(this.reconcile),
      OBR.scene.onReadyChange(this.handleSceneReady)
    );
    if (OBR.scene.grid?.onChange) {
      this.subscriptions.push(
        OBR.scene.grid.onChange((grid) => {
          if (typeof grid?.dpi === "number" && Number.isFinite(grid.dpi) && grid.dpi > 0) {
            this.gridDpi = grid.dpi;
          }
        })
      );
    }
  }

  delete() {
    this.sceneGeneration++;
    for (const unsubscribe of this.subscriptions) {
      unsubscribe();
    }
    this.subscriptions.length = 0;
    this.afterReconcileListeners.clear();
    for (const reactor of this.reactors) {
      reactor.delete();
    }
    void this.patcher.submitChanges().catch((err) => {
      console.error("[True Sightlines] Patcher flush on delete failed:", err);
    });
  }

  getItems(): Item[] {
    return [...this.prevItems.values()];
  }

  getItem(id: string): Item | undefined {
    return this.prevItems.get(id);
  }

  getItemsMap(): ReadonlyMap<string, Item> {
    return this.prevItems;
  }

  getGridDpi(): number {
    return this.gridDpi;
  }

  isReady(): boolean {
    return this.ready;
  }

  // Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
  setRole(role: "GM" | "PLAYER"): void {
    if (this.role === role) {
      return;
    }
    this.role = role;
    if (!this.ready) {
      return;
    }
    const wallReactor = this.find(WallReactor);
    if (wallReactor) {
      wallReactor.refreshForRoleChange(this.prevItems);
      void this.patcher.submitChanges().catch((err) => {
        console.error("[True Sightlines] Role-change submit failed:", err);
      });
      const summary: ReconcileSummary = {
        lightsChanged: false,
        openingsChanged: false,
        wallsChanged: true,
        tokensChanged: false,
        sceneReset: false,
      };
      const items = this.getItems();
      for (const listener of this.afterReconcileListeners) {
        listener(items, summary);
      }
    }
  }

  getRole(): "GM" | "PLAYER" {
    return this.role;
  }

  onAfterReconcile(
    listener: (items: Item[], summary: ReconcileSummary) => void
  ): () => void {
    this.afterReconcileListeners.add(listener);
    return () => {
      this.afterReconcileListeners.delete(listener);
    };
  }

  // Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
  private handleSceneReady = (ready: boolean) => {
    const gen = ++this.sceneGeneration;
    this.ready = ready;
    this.patcher.setReady(ready);
    if (ready) {
      if (OBR.scene.grid?.getDpi) {
        void OBR.scene.grid.getDpi().then((dpi) => {
          if (
            this.ready &&
            gen === this.sceneGeneration &&
            typeof dpi === "number" &&
            Number.isFinite(dpi) &&
            dpi > 0
          ) {
            this.gridDpi = dpi;
          }
        });
      }
      void OBR.scene.items.getItems().then((items) => {
        if (this.ready && gen === this.sceneGeneration) {
          this.reconcile(items);
        }
      });
    } else {
      for (const reactor of this.reactors) {
        reactor.delete();
      }
      this.prevItems.clear();
      this.patcher.setReady(false);
      const resetSummary: ReconcileSummary = {
        lightsChanged: true,
        openingsChanged: true,
        wallsChanged: true,
        tokensChanged: true,
        sceneReset: true,
      };
      for (const listener of this.afterReconcileListeners) {
        listener([], resetSummary);
      }
    }
  };

  // Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
  private reconcile = (items: Item[]) => {
    if (!this.ready) {
      return;
    }

    const nextMap = new Map<string, Item>();
    let tokensChanged = false;

    for (const item of items) {
      nextMap.set(item.id, item);
      if (isTokenLayer(item.layer)) {
        const prev = this.prevItems.get(item.id);
        if (!prev || hasTokenChanged(prev, item)) {
          tokensChanged = true;
        }
      }
    }

    const deletedPrevItems: Item[] = [];
    for (const [id, prev] of this.prevItems.entries()) {
      if (!nextMap.has(id)) {
        deletedPrevItems.push(prev);
        if (isTokenLayer(prev.layer)) {
          tokensChanged = true;
        }
      }
    }

    let lightsChanged = false;
    let openingsChanged = false;
    let wallsChanged = false;

    for (const reactor of this.reactors) {
      const changed = this.processReactor(reactor, items, deletedPrevItems);
      if (!changed) {
        continue;
      }
      if (reactor instanceof LightReactor || reactor instanceof SelfLightReactor) {
        lightsChanged = true;
      } else if (reactor instanceof OpeningReactor) {
        openingsChanged = true;
      } else if (reactor instanceof WallReactor) {
        wallsChanged = true;
      }
    }

    void this.patcher.submitChanges().catch((err) => {
      console.error("[True Sightlines] Reconcile submit failed:", err);
    });
    this.prevItems = nextMap;

    const summary: ReconcileSummary = {
      lightsChanged,
      openingsChanged,
      wallsChanged,
      tokensChanged,
      sceneReset: false,
    };

    for (const listener of this.afterReconcileListeners) {
      listener(items, summary);
    }
  };

  register(...reactors: Reactor[]) {
    this.reactors.push(...reactors);

    for (const reactor of reactors) {
      const added: Item[] = [];
      for (const item of this.prevItems.values()) {
        if (reactor.filter(item)) {
          added.push(item);
        }
      }
      reactor.process(added, [], []);
    }

    void this.patcher.submitChanges().catch((err) => {
      console.error("[True Sightlines] Register submit failed:", err);
    });
  }

  unregister(...reactors: Reactor[]) {
    for (const reactor of reactors) {
      const index = this.reactors.indexOf(reactor);
      if (index >= 0) {
        this.reactors.splice(index, 1);
        reactor.delete();
      }
    }
    void this.patcher.submitChanges().catch((err) => {
      console.error("[True Sightlines] Unregister submit failed:", err);
    });
  }

  find<R extends Reactor>(reactor: new (...args: never[]) => R): R | null {
    return (this.reactors.find((r) => r instanceof reactor) as R) ?? null;
  }

  private processReactor(
    reactor: Reactor,
    items: Item[],
    deletedPrevItems: Item[]
  ): boolean {
    const added: Item[] = [];
    const deleted: Item[] = [];
    const updated: Item[] = [];

    for (const item of items) {
      if (reactor.filter(item)) {
        const prev = this.prevItems.get(item.id);
        if (prev && reactor.has(item.id)) {
          if (reactor.diff(prev, item)) {
            updated.push(item);
          }
        } else {
          added.push(item);
        }
      } else if (reactor.has(item.id)) {
        const prev = this.prevItems.get(item.id);
        if (prev) {
          deleted.push(prev);
        }
      }
    }

    for (const prev of deletedPrevItems) {
      if (reactor.has(prev.id)) {
        deleted.push(prev);
      }
    }

    reactor.process(added, deleted, updated);
    return added.length > 0 || deleted.length > 0 || updated.length > 0;
  }
}
