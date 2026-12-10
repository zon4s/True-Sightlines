// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { getPluginId } from "../util/getPluginId";

export const OPENING_ACTION_CHANNEL = getPluginId("opening-action");
export const OPENING_POPOVER_ID = getPluginId("opening-menu");

export type PlayerOpeningAction =
  | "toggle-open"
  | "toggle-sight"
  | "toggle-passage";

export interface OpeningActionMessage {
  wallId: string;
  openingId: string;
  action: PlayerOpeningAction;
}

export function isOpeningActionMessage(
  data: unknown
): data is OpeningActionMessage {
  if (typeof data !== "object" || data === null) {
    return false;
  }
  const msg = data as Record<string, unknown>;
  return (
    typeof msg.wallId === "string" &&
    msg.wallId.length > 0 &&
    typeof msg.openingId === "string" &&
    msg.openingId.length > 0 &&
    (msg.action === "toggle-open" ||
      msg.action === "toggle-sight" ||
      msg.action === "toggle-passage")
  );
}
