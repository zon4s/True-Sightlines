// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { Reactor } from "../Reactor";
import { Reconciler } from "../Reconciler";
import { Item } from "@owlbear-rodeo/sdk";
import { parseLightConfig } from "../../../types/LightConfig";
import { LightOverlayActor } from "../actors/LightOverlayActor";

export class LightOverlayReactor extends Reactor {
  constructor(reconciler: Reconciler) {
    super(reconciler, LightOverlayActor);
  }

  filter(item: Item): boolean {
    return parseLightConfig(item.metadata) !== null;
  }
}
