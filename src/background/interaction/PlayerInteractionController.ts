// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
import OBR, { Player, Vector2 } from "@owlbear-rodeo/sdk";
import { t } from "../../i18n/translations";
import { OPENING_POPOVER_ID } from "../../types/Broadcast";
import { applyOpeningAction, Opening } from "../../types/Opening";
import {
  Language,
  PlayerControlsSettings,
  RoomSettings,
} from "../../types/Settings";
import { getPluginId } from "../../util/getPluginId";
import {
  PlayerOpeningHandle,
  PlayerOpeningOverlay,
} from "../reconcile/PlayerOpeningOverlay";
import { Reconciler } from "../reconcile/Reconciler";
import { isWithinInteractionDistance } from "../util/Geometry";
import {
  convertDistanceFtToPixels,
  isTokenLayer,
  resolvePlayerTokens,
} from "../util/playerTokens";
import { sendOpeningAction } from "./BroadcastController";
import { playLockedSound } from "./SoundEffects";

const QUICK_INTERACT_ACTION_ID = getPluginId("player-quick-interact");
const DOUBLE_CLICK_WINDOW_MS = 400;
const NOTIFICATION_COOLDOWN_MS = 600;
const IN_FLIGHT_ACTION_COOLDOWN_MS = 350;

export async function openOpeningPopover(
  wallId: string,
  opening: Opening,
  worldCenter: Vector2,
  role: "GM" | "PLAYER",
  lang: Language
): Promise<void> {
  const screenPos = await OBR.viewport.transformPoint(worldCenter);
  const params = new URLSearchParams({
    wallId,
    openingId: opening.id,
    role,
    kind: opening.kind,
    open: opening.open ? "1" : "0",
    passable: opening.passable ? "1" : "0",
    dir: opening.direction,
    lang,
  });
  if (role === "GM") {
    params.set("locked", opening.locked ? "1" : "0");
    params.set("secret", opening.secret ? "1" : "0");
  }

  const height =
    role === "PLAYER" ? 116 : opening.kind === "door" ? 216 : 254;

  await OBR.popover.open({
    id: OPENING_POPOVER_ID,
    url: `${import.meta.env.BASE_URL}opening-menu.html?${params.toString()}`,
    width: 268,
    height,
    anchorPosition: {
      left: Math.round(screenPos.x),
      top: Math.round(screenPos.y),
    },
    anchorReference: "POSITION",
    anchorOrigin: { horizontal: "CENTER", vertical: "BOTTOM" },
    transformOrigin: { horizontal: "CENTER", vertical: "TOP" },
  });
}

export interface PlayerInteractionOptions {
  reconciler: Reconciler;
  overlay: PlayerOpeningOverlay;
  getRoomSettings: () => RoomSettings;
  getPlayerControls: () => PlayerControlsSettings;
  getLanguage: () => Language;
}

export class PlayerInteractionController {
  private reconciler: Reconciler;
  private overlay: PlayerOpeningOverlay;
  private getRoomSettings: () => RoomSettings;
  private getPlayerControls: () => PlayerControlsSettings;
  private getLanguage: () => Language;

  private unsubscribePlayer: (() => void) | null = null;
  private unsubscribeGrid: (() => void) | null = null;
  private unsubscribeSceneReady: (() => void) | null = null;

  private active = false;
  private gridDpi = 150;
  private gridScaleMultiplier = 5;
  private gridUnit = "ft";
  private currentTokenSelection: string[] = [];
  private lastKnownTokenIds: string[] = [];
  private inFlightActions: Map<string, number> = new Map();
  private lastClick: { key: string; timestamp: number } | null = null;
  private lastNotificationId: string | null = null;
  private lastNotificationAt = 0;

  constructor(options: PlayerInteractionOptions) {
    this.reconciler = options.reconciler;
    this.overlay = options.overlay;
    this.getRoomSettings = options.getRoomSettings;
    this.getPlayerControls = options.getPlayerControls;
    this.getLanguage = options.getLanguage;
  }

  start(): void {
    if (this.active) {
      return;
    }
    this.active = true;
    void this.refreshGridMetrics();
    void this.syncQuickInteractAction();

    this.unsubscribeGrid = OBR.scene.grid.onChange(() => {
      void this.refreshGridMetrics();
    });
    this.unsubscribeSceneReady = OBR.scene.onReadyChange((ready) => {
      if (ready) {
        this.currentTokenSelection = [];
        this.lastKnownTokenIds = [];
        void this.refreshGridMetrics();
      }
    });
    this.unsubscribePlayer = OBR.player.onChange((player) => {
      void this.handlePlayerChange(player);
    });
  }

  stop(): void {
    if (!this.active) {
      return;
    }
    this.active = false;
    this.lastClick = null;
    this.currentTokenSelection = [];
    this.lastKnownTokenIds = [];
    this.inFlightActions.clear();
    this.lastNotificationId = null;
    this.lastNotificationAt = 0;
    this.unsubscribePlayer?.();
    this.unsubscribeGrid?.();
    this.unsubscribeSceneReady?.();
    this.unsubscribePlayer = null;
    this.unsubscribeGrid = null;
    this.unsubscribeSceneReady = null;
  }

  async syncQuickInteractAction(): Promise<void> {
    const lang = this.getLanguage();
    const controls = this.getPlayerControls();
    await OBR.tool.createAction({
      id: QUICK_INTERACT_ACTION_ID,
      icons: [
        {
          icon: `${import.meta.env.BASE_URL}icon.svg`,
          label: t(lang, "quickInteract"),
          filter: {
            activeTools: ["rodeo.owlbear.tool/move"],
            roles: ["PLAYER"],
          },
        },
      ],
      shortcut: controls.quickInteractShortcut || undefined,
      onClick: () => {
        void this.triggerQuickInteract();
      },
    });
  }

  private async refreshGridMetrics(): Promise<void> {
    const ready = await OBR.scene.isReady();
    if (!ready || !this.active) {
      return;
    }
    const [dpi, scale] = await Promise.all([
      OBR.scene.grid.getDpi(),
      OBR.scene.grid.getScale(),
    ]);
    if (this.active) {
      this.gridDpi = dpi;
      this.gridScaleMultiplier = scale.parsed.multiplier || 5;
      this.gridUnit = scale.parsed.unit || "ft";
    }
  }

  private getMaxDistancePx(room: RoomSettings): number {
    return convertDistanceFtToPixels(
      room.interactionDistanceFt,
      this.gridDpi,
      this.gridScaleMultiplier,
      this.gridUnit
    );
  }

  private getPlayerTokens(selectedIds?: readonly string[]) {
    const ids =
      selectedIds && selectedIds.length > 0
        ? selectedIds
        : this.currentTokenSelection.length > 0
          ? this.currentTokenSelection
          : this.lastKnownTokenIds;
    return resolvePlayerTokens(
      this.reconciler.getItems(),
      OBR.player.id || null,
      ids,
      this.gridDpi
    );
  }

  private isOnAllowedSide(
    tokens: { position: Vector2 }[],
    handle: PlayerOpeningHandle
  ): boolean {
    if (!handle.allowedDir) {
      return true;
    }
    if (tokens.length === 0) {
      return false;
    }
    const dir = handle.allowedDir;
    for (const tok of tokens) {
      const side =
        (handle.worldCenter.x - tok.position.x) * dir.x +
        (handle.worldCenter.y - tok.position.y) * dir.y;
      if (side > -2) {
        return true;
      }
    }
    return false;
  }

  private async showFeedbackNotification(
    message: string,
    variant: "INFO" | "WARNING"
  ): Promise<void> {
    const now = Date.now();
    if (now - this.lastNotificationAt < NOTIFICATION_COOLDOWN_MS) {
      return;
    }
    this.lastNotificationAt = now;
    if (this.lastNotificationId) {
      await OBR.notification.close(this.lastNotificationId);
      this.lastNotificationId = null;
    }
    this.lastNotificationId = await OBR.notification.show(message, variant);
  }

  private async triggerQuickInteract(): Promise<void> {
    if (!this.active) {
      return;
    }
    const room = this.getRoomSettings();
    const selectedIds = await OBR.player.getSelection();
    const tokens = this.getPlayerTokens(selectedIds);
    const maxDistancePx = room.interactionDistanceEnabled
      ? this.getMaxDistancePx(room)
      : 0;

    const visibleHandles = this.overlay
      .getVisibleHandles()
      .filter((h) => !h.opening.secret && this.isOnAllowedSide(tokens, h));

    if (visibleHandles.length === 0) {
      return;
    }

    let candidates = visibleHandles;
    if (room.interactionDistanceEnabled) {
      if (tokens.length === 0) {
        return;
      }
      candidates = visibleHandles.filter((handle) =>
        isWithinInteractionDistance(
          tokens,
          handle.worldCenter,
          maxDistancePx,
          handle.worldEndpoints
        )
      );
      if (candidates.length === 0) {
        return;
      }
    }

    let bestHandle: PlayerOpeningHandle | null = null;
    if (tokens.length > 0) {
      let bestDistSq = Infinity;
      for (const handle of candidates) {
        for (const tok of tokens) {
          const dx = tok.position.x - handle.worldCenter.x;
          const dy = tok.position.y - handle.worldCenter.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < bestDistSq) {
            bestDistSq = distSq;
            bestHandle = handle;
          }
        }
      }
    } else {
      bestHandle = candidates[0] ?? null;
    }

    if (!bestHandle) {
      return;
    }

    await this.interactWithHandle(bestHandle, "quick");
  }

  // Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
  // Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
  private async handlePlayerChange(player: Player): Promise<void> {
    if (!this.active) {
      return;
    }
    if (!player.selection || player.selection.length === 0) {
      this.currentTokenSelection = [];
      return;
    }

    const matched: PlayerOpeningHandle[] = [];
    const sceneTokenIds: string[] = [];

    for (const id of player.selection) {
      const handle = this.overlay.getHandleByBillboardId(id);
      if (handle) {
        matched.push(handle);
      } else {
        const item = this.reconciler.getItem(id);
        if (item && isTokenLayer(item.layer)) {
          sceneTokenIds.push(id);
        }
      }
    }

    if (matched.length === 0) {
      this.currentTokenSelection = sceneTokenIds;
      if (sceneTokenIds.length > 0) {
        this.lastKnownTokenIds = sceneTokenIds;
      }
      return;
    }

    // Never call OBR.player.select on a token when clicking an opening billboard; only deselect the billboard.
    await OBR.player.deselect(matched.map((m) => m.billboardId));

    const target = matched[0];
    const controls = this.getPlayerControls();
    if (controls.clickMode === "double") {
      const key = `${target.wallId}:${target.openingId}`;
      const now = Date.now();
      if (
        !this.lastClick ||
        this.lastClick.key !== key ||
        now - this.lastClick.timestamp > DOUBLE_CLICK_WINDOW_MS
      ) {
        this.lastClick = { key, timestamp: now };
        return;
      }
      this.lastClick = null;
    }

    await this.interactWithHandle(target, "click");
  }

  // Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
  // Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
  private async interactWithHandle(
    target: PlayerOpeningHandle,
    mode: "click" | "quick"
  ): Promise<void> {
    if (target.opening.secret) {
      return;
    }

    const room = this.getRoomSettings();
    const lang = this.getLanguage();
    const tokens = this.getPlayerTokens();

    if (!this.isOnAllowedSide(tokens, target)) {
      return;
    }

    if (room.interactionDistanceEnabled) {
      const maxDistancePx = this.getMaxDistancePx(room);
      if (
        !isWithinInteractionDistance(
          tokens,
          target.worldCenter,
          maxDistancePx,
          target.worldEndpoints
        )
      ) {
        await this.showFeedbackNotification(t(lang, "tooFar"), "INFO");
        return;
      }
    }

    if (target.opening.locked) {
      playLockedSound();
      await this.showFeedbackNotification(t(lang, "locked"), "WARNING");
      return;
    }

    const key = `${target.wallId}:${target.openingId}`;
    if (target.opening.kind === "door" || mode === "quick") {
      const action =
        target.opening.kind === "door" ? "toggle-open" : "toggle-sight";
      const now = Date.now();
      const cooldownUntil = this.inFlightActions.get(key);
      if (cooldownUntil !== undefined && now < cooldownUntil) {
        return;
      }
      this.inFlightActions.set(key, now + IN_FLIGHT_ACTION_COOLDOWN_MS);
      const optimistic = applyOpeningAction(target.opening, action, "PLAYER");
      if (optimistic.changed) {
        this.overlay.applyOptimisticOpening(
          target.wallId,
          target.openingId,
          optimistic.opening
        );
      }
      await sendOpeningAction({
        wallId: target.wallId,
        openingId: target.openingId,
        action,
      });
    } else {
      await openOpeningPopover(
        target.wallId,
        target.opening,
        target.worldCenter,
        "PLAYER",
        lang
      );
    }
  }
}
