// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import OBR from "@owlbear-rodeo/sdk";
import {
  isOpeningActionMessage,
  OPENING_ACTION_CHANNEL,
  OpeningActionMessage,
} from "../../types/Broadcast";
import { updateWallOpeningMetadata } from "../../types/Opening";
import { RoomSettings } from "../../types/Settings";
import { Reconciler } from "../reconcile/Reconciler";
import { OpeningReactor } from "../reconcile/reactors/OpeningReactor";
import { WallReactor } from "../reconcile/reactors/WallReactor";
import {
  getAllowedDirectionVector,
  getVisibleLights,
  isOpeningVisibleToLights,
  isWithinInteractionDistance,
} from "../util/Geometry";
import {
  convertDistanceFtToPixels,
  extractSceneLights,
  resolvePlayerTokens,
} from "../util/playerTokens";

export interface BroadcastControllerOptions {
  reconciler: Reconciler;
  openingReactor: OpeningReactor;
  wallReactor: WallReactor;
  getRole: () => "GM" | "PLAYER";
  getRoomSettings: () => RoomSettings;
}

export async function sendOpeningAction(
  message: OpeningActionMessage
): Promise<void> {
  await OBR.broadcast.sendMessage(OPENING_ACTION_CHANNEL, message, {
    destination: "REMOTE",
  });
}

// Relays and authoritatively validates player-triggered opening toggles on the GM client.
// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
export function initBroadcastController(
  options: BroadcastControllerOptions
): () => void {
  const {
    reconciler,
    openingReactor,
    wallReactor,
    getRole,
    getRoomSettings,
  } = options;

  return OBR.broadcast.onMessage(OPENING_ACTION_CHANNEL, (event) => {
    if (getRole() !== "GM" || !isOpeningActionMessage(event.data)) {
      return;
    }
    void handleAuthorizedPlayerAction(event.connectionId, event.data);
  });

  async function handleAuthorizedPlayerAction(
    connectionId: string,
    message: OpeningActionMessage
  ): Promise<void> {
    const items = reconciler.getItems();
    const wallItem = items.find((item) => item.id === message.wallId);
    if (!wallItem || wallItem.layer !== "FOG") {
      return;
    }

    const comp = openingReactor
      .getOpenings()
      .find(
        (op) => op.wallId === message.wallId && op.base.id === message.openingId
      );
    if (!comp || comp.base.secret || comp.base.locked) {
      return;
    }
    if (!comp.worldCenter || !comp.worldNormal) {
      return;
    }

    const visionSegments = wallReactor.getVisionSegments();
    const visionIndex = wallReactor.getVisionIndex();
    const activeLights = getVisibleLights(
      extractSceneLights(items),
      visionSegments,
      visionIndex
    );
    const allowedDir = getAllowedDirectionVector(
      comp.worldNormal,
      comp.base.direction
    );
    if (
      !isOpeningVisibleToLights(
        comp.worldCenter,
        comp.worldNormal,
        comp.wallStrokeWidth,
        activeLights,
        visionSegments,
        allowedDir,
        visionIndex
      )
    ) {
      return;
    }

    const room = getRoomSettings();
    if (room.interactionDistanceEnabled) {
      const [partyPlayers, dpi, scale] = await Promise.all([
        OBR.party.getPlayers(),
        OBR.scene.grid.getDpi(),
        OBR.scene.grid.getScale(),
      ]);
      const sender = partyPlayers.find((p) => p.connectionId === connectionId);
      if (!sender) {
        return;
      }
      const tokens = resolvePlayerTokens(
        items,
        sender.id,
        sender.selection ?? [],
        dpi
      );
      if (tokens.length === 0) {
        return;
      }
      const maxDistPx = convertDistanceFtToPixels(
        room.interactionDistanceFt,
        dpi,
        scale.parsed.multiplier || 5,
        scale.parsed.unit || "ft"
      );
      if (
        !isWithinInteractionDistance(
          tokens,
          comp.worldCenter,
          maxDistPx,
          comp.worldEndpoints
        )
      ) {
        return;
      }
      if (allowedDir) {
        const hasAllowedSideToken = tokens.some((tok) => {
          const side =
            (comp.worldCenter!.x - tok.position.x) * allowedDir.x +
            (comp.worldCenter!.y - tok.position.y) * allowedDir.y;
          return side > -2;
        });
        if (!hasAllowedSideToken) {
          return;
        }
      }
    }

    await updateWallOpeningMetadata(
      message.wallId,
      message.openingId,
      message.action,
      "PLAYER"
    );
  }
}
