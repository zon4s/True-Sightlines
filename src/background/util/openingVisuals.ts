// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { ImageContent } from "@owlbear-rodeo/sdk";
import { isWindowKind, Opening } from "../../types/Opening";

import doorClosedBillboard from "../../assets/door-closed-billboard.svg";
import doorOpenBillboard from "../../assets/door-open-billboard.svg";
import doorLockedBillboard from "../../assets/door-locked-billboard.svg";
import doorSecretBillboard from "../../assets/door-secret-billboard.svg";
import windowClosedBlockedBillboard from "../../assets/window-closed-blocked-billboard.svg";
import windowOpenBlockedBillboard from "../../assets/window-open-blocked-billboard.svg";
import windowOpenPassableBillboard from "../../assets/window-open-passable-billboard.svg";
import windowClosedPassableBillboard from "../../assets/window-closed-passable-billboard.svg";
import windowLockedBillboard from "../../assets/window-locked-billboard.svg";
import windowSecretBillboard from "../../assets/window-secret-billboard.svg";

function makeBillboardImage(url: string): ImageContent {
  return {
    url: `${window.location.origin}${url}`,
    width: 80,
    height: 80,
    mime: "image/svg+xml",
  };
}

export const OPENING_IMAGES = {
  doorClosed: makeBillboardImage(doorClosedBillboard),
  doorOpen: makeBillboardImage(doorOpenBillboard),
  doorLocked: makeBillboardImage(doorLockedBillboard),
  doorSecret: makeBillboardImage(doorSecretBillboard),
  windowClosedBlocked: makeBillboardImage(windowClosedBlockedBillboard),
  windowOpenBlocked: makeBillboardImage(windowOpenBlockedBillboard),
  windowOpenPassable: makeBillboardImage(windowOpenPassableBillboard),
  windowClosedPassable: makeBillboardImage(windowClosedPassableBillboard),
  windowLocked: makeBillboardImage(windowLockedBillboard),
  windowSecret: makeBillboardImage(windowSecretBillboard),
};

const COLOR_OPEN_PASSABLE = "#85ff66";
const COLOR_CLOSED_BLOCKED = "#ff4d4d";
const COLOR_WINDOW_SIGHT_ONLY = "#38bdf8";
const COLOR_WINDOW_PASS_ONLY = "#fbbf24";
const COLOR_SECRET = "#c084fc";

export function getOpeningBillboardImage(
  opening: Opening,
  perspective: "GM" | "PLAYER"
): ImageContent {
  const windowType = isWindowKind(opening.kind);

  if (perspective === "GM" && opening.secret) {
    return windowType ? OPENING_IMAGES.windowSecret : OPENING_IMAGES.doorSecret;
  }

  if (opening.locked) {
    return windowType ? OPENING_IMAGES.windowLocked : OPENING_IMAGES.doorLocked;
  }

  if (!windowType) {
    return opening.open ? OPENING_IMAGES.doorOpen : OPENING_IMAGES.doorClosed;
  }

  if (opening.open && opening.passable) {
    return OPENING_IMAGES.windowOpenPassable;
  }
  if (opening.open && !opening.passable) {
    return OPENING_IMAGES.windowOpenBlocked;
  }
  if (!opening.open && opening.passable) {
    return OPENING_IMAGES.windowClosedPassable;
  }
  return OPENING_IMAGES.windowClosedBlocked;
}

export function getOpeningStrokeColor(opening: Opening): string {
  if (opening.secret) {
    return COLOR_SECRET;
  }
  if (!isWindowKind(opening.kind)) {
    return opening.open ? COLOR_OPEN_PASSABLE : COLOR_CLOSED_BLOCKED;
  }
  if (opening.open && opening.passable) {
    return COLOR_OPEN_PASSABLE;
  }
  if (opening.open && !opening.passable) {
    return COLOR_WINDOW_SIGHT_ONLY;
  }
  if (!opening.open && opening.passable) {
    return COLOR_WINDOW_PASS_ONLY;
  }
  return COLOR_CLOSED_BLOCKED;
}
