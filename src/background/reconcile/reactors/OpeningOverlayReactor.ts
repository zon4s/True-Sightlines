// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { Reactor } from "../Reactor";
import { Reconciler } from "../Reconciler";
import { Item } from "@owlbear-rodeo/sdk";
import { isDrawing } from "../../../types/Drawing";
import { OpeningOverlayActor } from "../actors/OpeningOverlayActor";

export class OpeningOverlayReactor extends Reactor {
  constructor(reconciler: Reconciler) {
    super(reconciler, OpeningOverlayActor);
  }

  filter(item: Item): boolean {
    return item.layer === "FOG" && isDrawing(item);
  }
}
