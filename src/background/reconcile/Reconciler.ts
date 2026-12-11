// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { Patcher } from "./Patcher";
import { Reactor } from "./Reactor";
import OBR, { Item } from "@owlbear-rodeo/sdk";
import { CanvasKit } from "canvaskit-wasm";

export class Reconciler {
  CanvasKit: CanvasKit;
  private reactors: Reactor[] = [];
  private prevItems: Map<string, Item> = new Map();
  private afterReconcileListeners: Set<(items: Item[]) => void> = new Set();
  private subscriptions: VoidFunction[] = [];
  private ready = false;
  private role: "GM" | "PLAYER" = "PLAYER";

  patcher: Patcher = new Patcher();

  constructor(CanvasKit: CanvasKit) {
    this.CanvasKit = CanvasKit;
    OBR.scene.isReady().then(this.handleSceneReady);
    this.subscriptions.push(
      OBR.scene.items.onChange(this.reconcile),
      OBR.scene.onReadyChange(this.handleSceneReady)
    );
  }

  delete() {
    for (const unsubscribe of this.subscriptions) {
      unsubscribe();
    }
    this.afterReconcileListeners.clear();
    for (const reactor of this.reactors) {
      reactor.delete();
    }
    this.patcher.submitChanges();
  }

  getItems(): Item[] {
    return [...this.prevItems.values()];
  }

  isReady(): boolean {
    return this.ready;
  }

  setRole(role: "GM" | "PLAYER"): void {
    this.role = role;
  }

  getRole(): "GM" | "PLAYER" {
    return this.role;
  }

  onAfterReconcile(listener: (items: Item[]) => void): () => void {
    this.afterReconcileListeners.add(listener);
    return () => {
      this.afterReconcileListeners.delete(listener);
    };
  }

  private handleSceneReady = (ready: boolean) => {
    this.ready = ready;
    this.patcher.setReady(ready);
    if (ready) {
      OBR.scene.items.getItems().then(this.reconcile);
    } else {
      for (const reactor of this.reactors) {
        reactor.delete();
      }
      this.prevItems.clear();
      this.patcher.submitChanges();
      for (const listener of this.afterReconcileListeners) {
        listener([]);
      }
    }
  };

  private reconcile = (items: Item[]) => {
    for (const reactor of this.reactors) {
      this.processReactor(reactor, items);
    }

    this.patcher.submitChanges();

    this.prevItems.clear();
    for (const item of items) {
      this.prevItems.set(item.id, item);
    }

    for (const listener of this.afterReconcileListeners) {
      listener(items);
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

    this.patcher.submitChanges();
  }

  unregister(...reactors: Reactor[]) {
    for (const reactor of reactors) {
      const index = this.reactors.indexOf(reactor);
      if (index >= 0) {
        this.reactors.splice(index, 1);
        reactor.delete();
      }
    }
    this.patcher.submitChanges();
  }

  find<R extends Reactor>(reactor: new (...args: never[]) => R): R | null {
    return (this.reactors.find((r) => r instanceof reactor) as R) ?? null;
  }

  private processReactor(reactor: Reactor, items: Item[]) {
    const added: Item[] = [];
    const deleted: Item[] = [];
    const updated: Item[] = [];

    const deletedIds = new Set<string>([...this.prevItems.keys()]);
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
        deletedIds.delete(item.id);
      }
    }

    for (const id of deletedIds) {
      const prev = this.prevItems.get(id);
      if (prev && reactor.filter(prev)) {
        deleted.push(prev);
      }
    }

    reactor.process(added, deleted, updated);
  }
}
