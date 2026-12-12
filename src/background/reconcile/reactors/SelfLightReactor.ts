// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { Reactor } from "../Reactor";
import { SelfLightActor } from "../actors/SelfLightActor";
import { Reconciler } from "../Reconciler";
import { Item } from "@owlbear-rodeo/sdk";
import { parseLightConfig } from "../../../types/LightConfig";

export class SelfLightReactor extends Reactor {
  constructor(reconciler: Reconciler) {
    super(reconciler, SelfLightActor);
  }

  filter(item: Item): boolean {
    const config = parseLightConfig(item.metadata);
    if (!config) {
      return false;
    }

    return (
      config.outerAngle !== undefined &&
      config.outerAngle !== 360 &&
      (config.lightType === "PRIMARY" || config.lightType === undefined)
    );
  }
}
