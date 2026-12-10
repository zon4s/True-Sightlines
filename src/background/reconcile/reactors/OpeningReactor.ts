// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { Reactor } from "../Reactor";
import { Reconciler } from "../Reconciler";
import { Item } from "@owlbear-rodeo/sdk";
import { isDrawing } from "../../../types/Drawing";
import { AABB } from "../../util/Geometry";
import { OpeningComponent } from "../../util/WallHelpers";
import { OpeningActor } from "../actors/OpeningActor";

export class OpeningReactor extends Reactor {
  private openings: OpeningComponent[] = [];
  private changedBounds: AABB[] = [];
  private allChanged = false;

  constructor(reconciler: Reconciler) {
    super(reconciler, OpeningActor);
  }

  filter(item: Item): boolean {
    return item.layer === "FOG" && isDrawing(item);
  }

  process(added: Item[], deleted: Item[], updated: Item[]): void {
    const deletedActors: OpeningActor[] = [];
    for (const parent of deleted) {
      const actor = this.actors.get(parent.id);
      if (actor instanceof OpeningActor) {
        deletedActors.push(actor);
      }
    }

    super.process(added, deleted, updated);

    this.openings = [];
    this.changedBounds = [];
    this.allChanged = false;

    for (const deletedActor of deletedActors) {
      const dirty = deletedActor.consumeDirty();
      this.changedBounds.push(...dirty.bounds);
      if (dirty.all) {
        this.allChanged = true;
      }
    }

    for (const actor of this.actors.values()) {
      if (actor instanceof OpeningActor) {
        this.openings.push(...actor.openings);
        const dirty = actor.consumeDirty();
        this.changedBounds.push(...dirty.bounds);
        if (dirty.all) {
          this.allChanged = true;
        }
      }
    }
  }

  getOpenings(): OpeningComponent[] {
    return this.openings;
  }

  getChangedBounds(): AABB[] {
    return this.changedBounds;
  }

  getAllChanged(): boolean {
    return this.allChanged;
  }
}
