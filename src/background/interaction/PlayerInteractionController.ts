// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import OBR, { Player, Vector2 } from "@owlbear-rodeo/sdk";
import { getPluginId } from "../../util/getPluginId";
import {
  PlayerOpeningHandle,
  PlayerOpeningOverlay,
} from "../reconcile/PlayerOpeningOverlay";
import { sendOpeningAction } from "./BroadcastController";
import { playLockedSound } from "./SoundEffects";

export const OPENING_POPOVER_ID = getPluginId("opening-menu");

export async function openOpeningPopover(
  wallId: string,
  openingId: string,
  worldCenter: Vector2,
  role: "GM" | "PLAYER"
): Promise<void> {
  const screenPos = await OBR.viewport.transformPoint(worldCenter);
  const params = new URLSearchParams({
    wallId,
    openingId,
    role,
  });

  await OBR.popover.open({
    id: OPENING_POPOVER_ID,
    url: `/opening-menu.html?${params.toString()}`,
    width: 244,
    height: role === "GM" ? 240 : 144,
    anchorPosition: {
      left: Math.round(screenPos.x),
      top: Math.round(screenPos.y),
    },
    anchorReference: "POSITION",
    anchorOrigin: { horizontal: "CENTER", vertical: "BOTTOM" },
    transformOrigin: { horizontal: "CENTER", vertical: "TOP" },
  });
}

export class PlayerInteractionController {
  private overlay: PlayerOpeningOverlay;
  private unsubscribePlayer: (() => void) | null = null;
  private active = false;

  constructor(overlay: PlayerOpeningOverlay) {
    this.overlay = overlay;
  }

  start(): void {
    if (this.active) {
      return;
    }
    this.active = true;
    this.unsubscribePlayer = OBR.player.onChange((player) => {
      void this.handlePlayerChange(player);
    });
  }

  stop(): void {
    if (!this.active) {
      return;
    }
    this.active = false;
    this.unsubscribePlayer?.();
    this.unsubscribePlayer = null;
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
    if (target.opening.secret) {
      return;
    }
    if (target.opening.locked) {
      playLockedSound();
      return;
    }

    if (target.opening.kind === "interactive-door") {
      await sendOpeningAction({
        wallId: target.wallId,
        openingId: target.openingId,
        action: "toggle-open",
      });
    } else if (target.opening.kind === "interactive-window") {
      await openOpeningPopover(
        target.wallId,
        target.openingId,
        target.worldCenter,
        "PLAYER"
      );
    }
  }
}
