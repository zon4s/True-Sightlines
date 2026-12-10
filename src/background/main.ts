// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import OBR from "@owlbear-rodeo/sdk";
import CanvasKitInit from "canvaskit-wasm/bin/full/canvaskit";
import wasm from "canvaskit-wasm/bin/full/canvaskit.wasm?url";
import { createLightMenu } from "./createLightMenu";
import { createLineMode } from "./createLineMode";
import { createOpeningModes } from "./createOpeningModes";
import { initBroadcastController } from "./interaction/BroadcastController";
import { MovementController } from "./interaction/MovementController";
import { PlayerInteractionController } from "./interaction/PlayerInteractionController";
import { initOverlay } from "./overlay";
import { PlayerOpeningOverlay } from "./reconcile/PlayerOpeningOverlay";
import { Reconciler } from "./reconcile/Reconciler";
import { LightReactor } from "./reconcile/reactors/LightReactor";
import { OpeningReactor } from "./reconcile/reactors/OpeningReactor";
import { SelfLightReactor } from "./reconcile/reactors/SelfLightReactor";
import { WallReactor } from "./reconcile/reactors/WallReactor";

async function waitUntilOBRReady(): Promise<void> {
  return new Promise<void>((resolve) => {
    OBR.onReady(() => {
      resolve();
    });
  });
}

let reconciler: Reconciler | null = null;
let playerOverlay: PlayerOpeningOverlay | null = null;
let playerInteraction: PlayerInteractionController | null = null;
let movementController: MovementController | null = null;
const cleanups: VoidFunction[] = [];

function applyRoleControllers(role: "GM" | "PLAYER"): void {
  if (role === "PLAYER") {
    playerOverlay?.start();
    playerInteraction?.start();
    movementController?.start();
  } else {
    playerOverlay?.stop();
    playerInteraction?.stop();
    movementController?.stop();
  }
}

async function init(): Promise<void> {
  const CanvasKit = await CanvasKitInit({ locateFile: () => wasm });
  await waitUntilOBRReady();

  createLightMenu();
  await createLineMode();
  await createOpeningModes(CanvasKit);

  reconciler = new Reconciler(CanvasKit);
  reconciler.register(new LightReactor(reconciler));
  reconciler.register(new SelfLightReactor(reconciler));
  reconciler.register(new OpeningReactor(reconciler));
  reconciler.register(new WallReactor(reconciler));

  cleanups.push(initOverlay(reconciler));
  cleanups.push(initBroadcastController());

  playerOverlay = new PlayerOpeningOverlay(reconciler);
  playerInteraction = new PlayerInteractionController(playerOverlay);
  movementController = new MovementController(reconciler);

  let currentRole = await OBR.player.getRole();
  applyRoleControllers(currentRole);

  cleanups.push(
    OBR.player.onChange((player) => {
      if (player.role !== currentRole) {
        currentRole = player.role;
        applyRoleControllers(currentRole);
      }
    })
  );
}

void init();

if (import.meta.hot) {
  import.meta.hot.accept();
  import.meta.hot.dispose(() => {
    for (const cleanup of cleanups) {
      cleanup();
    }
    cleanups.length = 0;
    playerInteraction?.stop();
    playerOverlay?.stop();
    movementController?.stop();
    reconciler?.delete();
  });
}
