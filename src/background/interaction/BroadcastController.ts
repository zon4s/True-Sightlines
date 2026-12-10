// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import OBR from "@owlbear-rodeo/sdk";
import {
  isOpeningActionMessage,
  OPENING_ACTION_CHANNEL,
  OpeningActionMessage,
} from "../../types/Broadcast";
import { applyOpeningAction, readOpenings } from "../../types/Opening";
import { getPluginId } from "../../util/getPluginId";

export async function sendOpeningAction(
  message: OpeningActionMessage
): Promise<void> {
  await OBR.broadcast.sendMessage(OPENING_ACTION_CHANNEL, message, {
    destination: "ALL",
  });
}

// Relays player-triggered interactive opening toggles through the GM client
export function initBroadcastController(): () => void {
  return OBR.broadcast.onMessage(OPENING_ACTION_CHANNEL, async (event) => {
    const role = await OBR.player.getRole();
    if (role !== "GM") {
      return;
    }
    if (!isOpeningActionMessage(event.data)) {
      return;
    }

    const { wallId, openingId, action } = event.data;
    const items = await OBR.scene.items.getItems([wallId]);
    const wall = items[0];
    if (!wall) {
      return;
    }

    const openings = readOpenings(wall.metadata);
    const index = openings.findIndex((o) => o.id === openingId);
    if (index < 0) {
      return;
    }

    const result = applyOpeningAction(openings[index], action, "PLAYER");
    if (!result.changed) {
      return;
    }

    await OBR.scene.items.updateItems([wall], (drafts) => {
      const target = drafts[0];
      if (!target) {
        return;
      }
      const nextOpenings = readOpenings(target.metadata);
      const targetIndex = nextOpenings.findIndex((o) => o.id === openingId);
      if (targetIndex < 0) {
        return;
      }
      const validated = applyOpeningAction(
        nextOpenings[targetIndex],
        action,
        "PLAYER"
      );
      if (validated.changed) {
        nextOpenings[targetIndex] = validated.opening;
        target.metadata[getPluginId("openings")] = nextOpenings;
      }
    });
  });
}
