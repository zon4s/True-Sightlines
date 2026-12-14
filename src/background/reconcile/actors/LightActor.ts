// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
import { buildLight, isLight, Item, Light } from "@owlbear-rodeo/sdk";
import { Actor } from "../Actor";
import { Reconciler } from "../Reconciler";
import {
  DEFAULT_SOURCE_RADIUS,
  LightConfig,
  parseLightConfig,
} from "../../../types/LightConfig";
import { computeTokenVisualCenter } from "../../util/playerTokens";

export class LightActor extends Actor {
  private light: string;

  constructor(reconciler: Reconciler, parent: Item) {
    super(reconciler);
    const item = this.parentToLight(parent);
    this.light = item.id;
    this.reconciler.patcher.addItems(item);
  }

  delete(): void {
    this.reconciler.patcher.deleteItems(this.light);
  }

  update(parent: Item): void {
    const config = parseLightConfig(parent.metadata) ?? {};
    const center = computeTokenVisualCenter(
      parent,
      this.reconciler.getGridDpi()
    );
    this.reconciler.patcher.updateItems([
      this.light,
      (item) => {
        if (isLight(item)) {
          if (item.position.x !== center.x || item.position.y !== center.y) {
            item.position = center;
          }
          this.applyLightConfig(parent, item, config);
        }
      },
    ]);
  }

  private parentToLight(parent: Item): Light {
    const config = parseLightConfig(parent.metadata) ?? {};
    const center = computeTokenVisualCenter(
      parent,
      this.reconciler.getGridDpi()
    );
    const light = buildLight()
      .attachedTo(parent.id)
      .position(center)
      .rotation(parent.rotation)
      .visible(parent.visible)
      .sourceRadius(DEFAULT_SOURCE_RADIUS)
      .disableAttachmentBehavior(["SCALE", "COPY"])
      .build();

    this.applyLightConfig(parent, light, config);
    return light;
  }

  private applyLightConfig(parent: Item, light: Light, config: LightConfig) {
    if (
      config.attenuationRadius !== undefined &&
      config.attenuationRadius !== light.attenuationRadius
    ) {
      light.attenuationRadius = config.attenuationRadius;
    }
    if (
      config.sourceRadius !== undefined &&
      config.sourceRadius !== light.sourceRadius
    ) {
      light.sourceRadius = config.sourceRadius;
    }
    if (config.falloff !== undefined && config.falloff !== light.falloff) {
      light.falloff = config.falloff;
    }
    if (
      config.innerAngle !== undefined &&
      config.innerAngle !== light.innerAngle
    ) {
      light.innerAngle = config.innerAngle;
    }
    if (
      config.outerAngle !== undefined &&
      config.outerAngle !== light.outerAngle
    ) {
      light.outerAngle = config.outerAngle;
    }
    if (
      config.lightType !== undefined &&
      config.lightType !== light.lightType
    ) {
      light.lightType = config.lightType;
    }
    if (config.rotation !== undefined) {
      light.rotation = parent.rotation + config.rotation;
    }
    return light;
  }
}
