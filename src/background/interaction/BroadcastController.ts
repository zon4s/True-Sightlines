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
    destination: "REMOTE",
  });
}

// Relays player-triggered opening toggles through the GM client in a single IPC call
export function initBroadcastController(
  getRole: () => "GM" | "PLAYER"
): () => void {
  return OBR.broadcast.onMessage(OPENING_ACTION_CHANNEL, (event) => {
    if (getRole() !== "GM" || !isOpeningActionMessage(event.data)) {
      return;
    }

    const { wallId, openingId, action } = event.data;
    void OBR.scene.items.updateItems([wallId], (drafts) => {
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
