// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { buildBillboard, ImageContent, Item } from "@owlbear-rodeo/sdk";
import { Actor } from "../Actor";
import { Reconciler } from "../Reconciler";
import { getPluginId } from "../../../util/getPluginId";

import lightBillboard from "../../../assets/light-billboard.svg";

const lightImage: ImageContent = {
  url: `${window.location.origin}${lightBillboard}`,
  width: 80,
  height: 80,
  mime: "image/svg+xml",
};

export class LightOverlayActor extends Actor {
  private billboard: string;

  constructor(reconciler: Reconciler, parent: Item) {
    super(reconciler);
    const item = this.parentToBillboard(parent);
    this.billboard = item.id;
    this.reconciler.patcher.addItems(item);
  }

  delete(): void {
    this.reconciler.patcher.deleteItems(this.billboard);
  }

  update(): void {}

  private parentToBillboard(parent: Item) {
    return buildBillboard(lightImage, {
      dpi: 300,
      offset: { x: 40, y: 40 },
    })
      .attachedTo(parent.id)
      .position(parent.position)
      .disableAttachmentBehavior(["SCALE", "COPY"])
      .maxViewScale(2)
      .locked(true)
      .visible(parent.visible)
      .metadata({ [getPluginId("light-overlay")]: true })
      .build();
  }
}
