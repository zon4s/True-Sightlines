// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
import { buildLight, isLight, Item } from "@owlbear-rodeo/sdk";
import { Actor } from "../Actor";
import { Reconciler } from "../Reconciler";
import { computeTokenVisualCenter } from "../../util/playerTokens";

export class SelfLightActor extends Actor {
  private light: string;

  constructor(reconciler: Reconciler, parent: Item) {
    super(reconciler);
    const item = this.buildSelfLight(parent);
    this.light = item.id;
    this.reconciler.patcher.addItems(item);
  }

  delete(): void {
    this.reconciler.patcher.deleteItems(this.light);
  }

  update(parent: Item): void {
    const center = computeTokenVisualCenter(
      parent,
      this.reconciler.getGridDpi()
    );
    this.reconciler.patcher.updateItems([
      this.light,
      (item) => {
        if (
          isLight(item) &&
          (item.position.x !== center.x || item.position.y !== center.y)
        ) {
          item.position = center;
        }
      },
    ]);
  }

  private buildSelfLight(parent: Item) {
    const center = computeTokenVisualCenter(
      parent,
      this.reconciler.getGridDpi()
    );
    return buildLight()
      .attachedTo(parent.id)
      .position(center)
      .rotation(parent.rotation)
      .visible(parent.visible)
      .disableAttachmentBehavior(["SCALE", "COPY"])
      .attenuationRadius(75)
      .falloff(2)
      .sourceRadius(0)
      .build();
  }
}
