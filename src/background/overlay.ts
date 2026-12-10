// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import OBR from "@owlbear-rodeo/sdk";
import { Reconciler } from "./reconcile/Reconciler";
import { LightOverlayReactor } from "./reconcile/reactors/LightOverlayReactor";
import { OpeningOverlayReactor } from "./reconcile/reactors/OpeningOverlayReactor";

export function initOverlay(reconciler: Reconciler): () => void {
  OBR.tool.getActiveTool().then((id) => {
    void handleToolChange(id, reconciler);
  });
  return OBR.tool.onToolChange((id) => {
    void handleToolChange(id, reconciler);
  });
}

async function handleToolChange(
  id: string,
  reconciler: Reconciler
): Promise<void> {
  if (id === "rodeo.owlbear.tool/fog") {
    const role = await OBR.player.getRole();
    if (role === "GM") {
      showOverlay(reconciler);
      return;
    }
  }
  removeOverlay(reconciler);
}

function showOverlay(reconciler: Reconciler): void {
  if (!reconciler.find(LightOverlayReactor)) {
    reconciler.register(new LightOverlayReactor(reconciler));
  }
  if (!reconciler.find(OpeningOverlayReactor)) {
    reconciler.register(new OpeningOverlayReactor(reconciler));
  }
}

function removeOverlay(reconciler: Reconciler): void {
  const lightOverlay = reconciler.find(LightOverlayReactor);
  if (lightOverlay) {
    reconciler.unregister(lightOverlay);
  }
  const openingOverlay = reconciler.find(OpeningOverlayReactor);
  if (openingOverlay) {
    reconciler.unregister(openingOverlay);
  }
}
