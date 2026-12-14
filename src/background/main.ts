// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
import OBR from "@owlbear-rodeo/sdk";
import { t } from "../i18n/translations";
import {
  DEFAULT_GM_CONTROLS,
  DEFAULT_PLAYER_CONTROLS,
  DEFAULT_ROOM_SETTINGS,
  loadGmControls,
  loadPlayerControls,
  loadUserLanguagePref,
  readRoomSettings,
  resolveEffectiveLanguage,
  SETTINGS_CHANGED_CHANNEL,
  UserLanguagePref,
} from "../types/Settings";
import { createLightMenu } from "./createLightMenu";
import { createLineMode, ToolModeController } from "./createLineMode";
import {
  createOpeningModes,
  OpeningModesController,
} from "./createOpeningModes";
import { initBroadcastController } from "./interaction/BroadcastController";
import { MovementController } from "./interaction/MovementController";
import { PlayerInteractionController } from "./interaction/PlayerInteractionController";
import { createOverlayController, OverlayController } from "./overlay";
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
let overlayController: OverlayController | null = null;
let lineModeController: ToolModeController | null = null;
let openingModesController: OpeningModesController | null = null;
let reregisterTimer: number | null = null;
let registerChain: Promise<void> = Promise.resolve();
let registerPending = false;
const cleanups: VoidFunction[] = [];

let roomSettings = { ...DEFAULT_ROOM_SETTINGS };
let gmControls = { ...DEFAULT_GM_CONTROLS };
let playerControls = { ...DEFAULT_PLAYER_CONTROLS };
let userLangPref: UserLanguagePref = "room";
let effectiveLanguage = resolveEffectiveLanguage(roomSettings, userLangPref);

function applyRoleControllers(role: "GM" | "PLAYER"): void {
  reconciler?.setRole(role);
  overlayController?.syncRole();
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

// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
async function performRegisterToolsAndMenus(): Promise<void> {
  if (!reconciler) {
    return;
  }
  await Promise.all([
    lineModeController?.dispose(),
    openingModesController?.dispose(),
  ]);
  await createLightMenu(effectiveLanguage);
  lineModeController = await createLineMode({
    label: t(effectiveLanguage, "line"),
    shortcut: gmControls.lineShortcut,
  });
  openingModesController = await createOpeningModes({
    reconciler,
    getGmControls: () => gmControls,
    getLanguage: () => effectiveLanguage,
  });
  await playerInteraction?.syncQuickInteractAction();
}

function registerToolsAndMenus(): Promise<void> {
  registerPending = true;
  const run = registerChain.then(async () => {
    while (registerPending) {
      registerPending = false;
      await performRegisterToolsAndMenus();
    }
  });
  registerChain = run.catch((err) => {
    console.error("[True Sightlines] registerToolsAndMenus failed:", err);
  });
  return run;
}

function scheduleRegisterToolsAndMenus(): void {
  if (reregisterTimer !== null) {
    window.clearTimeout(reregisterTimer);
  }
  reregisterTimer = window.setTimeout(() => {
    reregisterTimer = null;
    void registerToolsAndMenus();
  }, 150);
}

// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
async function init(): Promise<void> {
  gmControls = loadGmControls();
  playerControls = loadPlayerControls();
  userLangPref = loadUserLanguagePref();
  effectiveLanguage = resolveEffectiveLanguage(roomSettings, userLangPref);

  await waitUntilOBRReady();

  const [initialRoomMeta, initialRole] = await Promise.all([
    OBR.room.getMetadata(),
    OBR.player.getRole(),
  ]);
  roomSettings = readRoomSettings(initialRoomMeta);
  effectiveLanguage = resolveEffectiveLanguage(roomSettings, userLangPref);
  let currentRole: "GM" | "PLAYER" = initialRole;

  reconciler = new Reconciler();
  reconciler.setRole(currentRole);
  const openingReactor = new OpeningReactor(reconciler);
  reconciler.register(
    new LightReactor(reconciler),
    new SelfLightReactor(reconciler),
    openingReactor
  );
  const wallReactor = new WallReactor(reconciler);
  reconciler.register(wallReactor);

  playerOverlay = new PlayerOpeningOverlay(reconciler);
  playerInteraction = new PlayerInteractionController({
    reconciler,
    overlay: playerOverlay,
    getRoomSettings: () => roomSettings,
    getPlayerControls: () => playerControls,
    getLanguage: () => effectiveLanguage,
  });
  movementController = new MovementController(reconciler);
  overlayController = createOverlayController(reconciler, () => currentRole);

  await registerToolsAndMenus();

  cleanups.push(() => overlayController?.dispose());
  cleanups.push(
    initBroadcastController({
      reconciler,
      openingReactor,
      wallReactor,
      getRole: () => currentRole,
      getRoomSettings: () => roomSettings,
    })
  );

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
        scheduleRegisterToolsAndMenus();
      }
    })
  );

  cleanups.push(
    OBR.broadcast.onMessage(SETTINGS_CHANGED_CHANNEL, () => {
      gmControls = loadGmControls();
      playerControls = loadPlayerControls();
      userLangPref = loadUserLanguagePref();
      effectiveLanguage = resolveEffectiveLanguage(roomSettings, userLangPref);
      scheduleRegisterToolsAndMenus();
    })
  );
}

void init();

if (import.meta.hot) {
  import.meta.hot.accept();
  import.meta.hot.dispose(() => {
    if (reregisterTimer !== null) {
      window.clearTimeout(reregisterTimer);
      reregisterTimer = null;
    }
    for (const cleanup of cleanups) {
      cleanup();
    }
    cleanups.length = 0;
    void lineModeController?.dispose();
    void openingModesController?.dispose();
    playerInteraction?.stop();
    playerOverlay?.stop();
    movementController?.stop();
    reconciler?.delete();
  });
}
