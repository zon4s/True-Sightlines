// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { Item } from "@owlbear-rodeo/sdk";
import { Reconciler } from "./Reconciler";
import { Actor } from "./Actor";

export abstract class Reactor {
  protected reconciler: Reconciler;
  protected actors: Map<string, Actor> = new Map();
  private ActorClass: new (reconciler: Reconciler, parent: Item) => Actor;

  constructor(
    reconciler: Reconciler,
    ActorClass: new (reconciler: Reconciler, parent: Item) => Actor
  ) {
    this.reconciler = reconciler;
    this.ActorClass = ActorClass;
  }

  abstract filter(item: Item): boolean;

  delete(): void {
    for (const actor of this.actors.values()) {
      actor.delete();
    }
    this.actors.clear();
  }

  process(added: Item[], deleted: Item[], updated: Item[]): void {
    for (const parent of added) {
      const actor = new this.ActorClass(this.reconciler, parent);
      this.actors.set(parent.id, actor);
    }
    for (const parent of deleted) {
      const actor = this.actors.get(parent.id);
      if (actor) {
        actor.delete();
        this.actors.delete(parent.id);
      }
    }
    for (const parent of updated) {
      const actor = this.actors.get(parent.id);
      if (!actor) {
        continue;
      }
      actor.update(parent);
    }
  }

  diff(a: Item, b: Item): boolean {
    if (a.lastModified === b.lastModified) {
      return false;
    }
    const aLastMod = Date.parse(a.lastModified);
    const bLastMod = Date.parse(b.lastModified);
    if (Number.isNaN(aLastMod) || Number.isNaN(bLastMod)) {
      return true;
    }
    return aLastMod !== bLastMod;
  }

  has(id: string): boolean {
    return this.actors.has(id);
  }
}
