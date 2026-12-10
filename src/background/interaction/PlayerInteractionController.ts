// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import OBR, { Player, Vector2 } from "@owlbear-rodeo/sdk";
import { t } from "../../i18n/translations";
import { OPENING_POPOVER_ID } from "../../types/Broadcast";
import { Opening } from "../../types/Opening";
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
import { sendOpeningAction } from "./BroadcastController";
import { playLockedSound } from "./SoundEffects";

const QUICK_INTERACT_ACTION_ID = getPluginId("player-quick-interact");
const DOUBLE_CLICK_WINDOW_MS = 400;
const NOTIFICATION_COOLDOWN_MS = 600;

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
    locked: opening.locked ? "1" : "0",
    secret: opening.secret ? "1" : "0",
    dir: opening.direction,
    lang,
  });

  const height =
    role === "PLAYER" ? 116 : opening.kind === "door" ? 216 : 254;

  await OBR.popover.open({
    id: OPENING_POPOVER_ID,
    url: `${import.meta.env.BASE_URL}opening-menu.html?${params.toString()}`,
    width: 236,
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

    this.unsubscribeGrid = OBR.scene.grid.onChange((grid) => {
      this.gridDpi = grid.dpi;
      const parsedScale = parseFloat(grid.scale);
      this.gridScaleMultiplier =
        Number.isFinite(parsedScale) && parsedScale > 0 ? parsedScale : 5;
    });
    this.unsubscribeSceneReady = OBR.scene.onReadyChange((ready) => {
      if (ready) {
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
    }
  }

  private getMaxDistancePx(room: RoomSettings): number {
    return (
      (room.interactionDistanceFt / (this.gridScaleMultiplier || 5)) *
      this.gridDpi
    );
  }

  private getPlayerTokenCenters(selectedIds?: string[]): Vector2[] {
    const playerId = OBR.player.id;
    const items = this.reconciler.getItems();
    const selectedSet =
      selectedIds && selectedIds.length > 0 ? new Set(selectedIds) : null;
    const selected: Vector2[] = [];
    const owned: Vector2[] = [];
    const fallbackLit: Vector2[] = [];

    for (const item of items) {
      if (
        !item.visible ||
        (item.layer !== "CHARACTER" && item.layer !== "MOUNT")
      ) {
        continue;
      }
      if (selectedSet?.has(item.id)) {
        selected.push(item.position);
      }
      if (playerId && item.createdUserId === playerId) {
        owned.push(item.position);
      } else if (getPluginId("light") in item.metadata) {
        fallbackLit.push(item.position);
      }
    }

    if (selected.length > 0) {
      return selected;
    }
    return owned.length > 0 ? owned : fallbackLit;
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
    const tokenCenters = this.getPlayerTokenCenters(selectedIds);
    const maxDistancePx = room.interactionDistanceEnabled
      ? this.getMaxDistancePx(room)
      : 0;

    const visibleHandles = this.overlay
      .getVisibleHandles()
      .filter((h) => !h.opening.secret);

    if (visibleHandles.length === 0) {
      return;
    }

    let candidates = visibleHandles;
    if (room.interactionDistanceEnabled) {
      if (tokenCenters.length === 0) {
        return;
      }
      candidates = visibleHandles.filter((handle) =>
        isWithinInteractionDistance(
          tokenCenters,
          handle.worldCenter,
          maxDistancePx
        )
      );
      if (candidates.length === 0) {
        return;
      }
    }

    let bestHandle: PlayerOpeningHandle | null = null;
    if (tokenCenters.length > 0) {
      let bestDistSq = Infinity;
      for (const handle of candidates) {
        for (const pos of tokenCenters) {
          const dx = pos.x - handle.worldCenter.x;
          const dy = pos.y - handle.worldCenter.y;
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

  private async handlePlayerChange(player: Player): Promise<void> {
    if (!this.active || !player.selection || player.selection.length === 0) {
      return;
    }

    const matched: PlayerOpeningHandle[] = [];
    for (const id of player.selection) {
      const handle = this.overlay.getHandleByBillboardId(id);
      if (handle) {
        matched.push(handle);
      }
    }

    if (matched.length === 0) {
      return;
    }

    // Clear selection immediately so players never drag or keep focus on portal icons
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

  private async interactWithHandle(
    target: PlayerOpeningHandle,
    mode: "click" | "quick"
  ): Promise<void> {
    if (target.opening.secret) {
      return;
    }

    const room = this.getRoomSettings();
    const lang = this.getLanguage();

    if (room.interactionDistanceEnabled) {
      const maxDistancePx = this.getMaxDistancePx(room);
      const tokenCenters = this.getPlayerTokenCenters();
      if (
        !isWithinInteractionDistance(
          tokenCenters,
          target.worldCenter,
          maxDistancePx
        )
      ) {
        playLockedSound();
        await this.showFeedbackNotification(t(lang, "tooFar"), "INFO");
        return;
      }
    }

    if (target.opening.locked) {
      playLockedSound();
      await this.showFeedbackNotification(t(lang, "locked"), "WARNING");
      return;
    }

    if (target.opening.kind === "door") {
      await sendOpeningAction({
        wallId: target.wallId,
        openingId: target.openingId,
        action: "toggle-open",
      });
    } else if (mode === "quick") {
      await sendOpeningAction({
        wallId: target.wallId,
        openingId: target.openingId,
        action: "toggle-sight",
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
