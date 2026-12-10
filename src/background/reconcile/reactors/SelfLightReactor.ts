// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { Reactor } from "../Reactor";
import { getPluginId } from "../../../util/getPluginId";
import { SelfLightActor } from "../actors/SelfLightActor";
import { Reconciler } from "../Reconciler";
import { Item } from "@owlbear-rodeo/sdk";
import { getMetadata } from "../../../util/getMetadata";
import { LightConfig } from "../../../types/LightConfig";

export class SelfLightReactor extends Reactor {
  constructor(reconciler: Reconciler) {
    super(reconciler, SelfLightActor);
  }

  filter(item: Item): boolean {
    if (!(getPluginId("light") in item.metadata)) {
      return false;
    }

    const config = getMetadata<LightConfig>(
      item.metadata,
      getPluginId("light"),
      {}
    );

    return (
      config.outerAngle !== undefined &&
      config.outerAngle !== 360 &&
      (config.lightType === "PRIMARY" || config.lightType === undefined)
    );
  }
}
