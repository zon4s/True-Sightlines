// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import OBR from "@owlbear-rodeo/sdk";
import CanvasKitInit, { CanvasKit } from "canvaskit-wasm/bin/full/canvaskit";
import wasm from "canvaskit-wasm/bin/full/canvaskit.wasm?url";
import { t } from "../i18n/translations";
import {
  DEFAULT_ROOM_SETTINGS,
  loadGmControls,
  loadPlayerControls,
  loadUserLanguagePref,
  readRoomSettings,
  resolveEffectiveLanguage,
  SETTINGS_CHANGED_CHANNEL,
} from "../types/Settings";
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

let roomSettings = { ...DEFAULT_ROOM_SETTINGS };
let gmControls = loadGmControls();
let playerControls = loadPlayerControls();
let userLangPref = loadUserLanguagePref();
let effectiveLanguage = resolveEffectiveLanguage(roomSettings, userLangPref);

function applyRoleControllers(role: "GM" | "PLAYER"): void {
  reconciler?.setRole(role);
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

async function registerToolsAndMenus(ck: CanvasKit): Promise<void> {
  await createLightMenu(effectiveLanguage);
  await createLineMode({
    label: t(effectiveLanguage, "line"),
    shortcut: gmControls.lineShortcut,
  });
  await createOpeningModes(ck, {
    getGmControls: () => gmControls,
    getLanguage: () => effectiveLanguage,
  });
  await playerInteraction?.syncQuickInteractAction();
}

async function init(): Promise<void> {
  const CanvasKitInstance = await CanvasKitInit({ locateFile: () => wasm });
  await waitUntilOBRReady();

  const [initialRoomMeta, initialRole] = await Promise.all([
    OBR.room.getMetadata(),
    OBR.player.getRole(),
  ]);
  roomSettings = readRoomSettings(initialRoomMeta);
  effectiveLanguage = resolveEffectiveLanguage(roomSettings, userLangPref);
  let currentRole: "GM" | "PLAYER" = initialRole;

  reconciler = new Reconciler(CanvasKitInstance);
  reconciler.setRole(currentRole);
  reconciler.register(new LightReactor(reconciler));
  reconciler.register(new SelfLightReactor(reconciler));
  reconciler.register(new OpeningReactor(reconciler));
  reconciler.register(new WallReactor(reconciler));

  playerOverlay = new PlayerOpeningOverlay(reconciler);
  playerInteraction = new PlayerInteractionController({
    reconciler,
    overlay: playerOverlay,
    getRoomSettings: () => roomSettings,
    getPlayerControls: () => playerControls,
    getLanguage: () => effectiveLanguage,
  });
  movementController = new MovementController(reconciler);

  await registerToolsAndMenus(CanvasKitInstance);

  cleanups.push(initOverlay(reconciler));
  cleanups.push(initBroadcastController(() => currentRole));

  applyRoleControllers(currentRole);

  cleanups.push(
    OBR.player.onChange((player) => {
      if (player.role !== currentRole) {
        currentRole = player.role;
        applyRoleControllers(currentRole);
      }
    })
  );

  cleanups.push(
    OBR.room.onMetadataChange((metadata) => {
      const prevLang = effectiveLanguage;
      roomSettings = readRoomSettings(metadata);
      effectiveLanguage = resolveEffectiveLanguage(roomSettings, userLangPref);
      if (effectiveLanguage !== prevLang) {
        void registerToolsAndMenus(CanvasKitInstance);
      }
    })
  );

  cleanups.push(
    OBR.broadcast.onMessage(SETTINGS_CHANGED_CHANNEL, () => {
      gmControls = loadGmControls();
      playerControls = loadPlayerControls();
      userLangPref = loadUserLanguagePref();
      effectiveLanguage = resolveEffectiveLanguage(roomSettings, userLangPref);
      void registerToolsAndMenus(CanvasKitInstance);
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
