// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { describe, expect, it } from "vitest";
import {
  applyOpeningAction,
  createOpening,
  isOpeningPassable,
} from "../src/types/Opening";
import { isOpeningActionMessage } from "../src/types/Broadcast";

describe("Opening state machine", () => {
  const start = { distance: 10, index: 0 };
  const end = { distance: 60, index: 0 };

  it("synchronizes sight and passage for doors", () => {
    const door = createOpening("door", start, end, "d1");
    expect(door.open).toBe(false);
    expect(isOpeningPassable(door)).toBe(false);

    const playerOpen = applyOpeningAction(door, "toggle-open", "PLAYER");
    expect(playerOpen.changed).toBe(true);
    expect(playerOpen.opening.open).toBe(true);
    expect(isOpeningPassable(playerOpen.opening)).toBe(true);
  });

  it("preserves passage preference when closing a window and blocks toggling passage while closed", () => {
    let win = createOpening("window", start, end, "w1");
    expect(win.open).toBe(true);
    expect(win.passable).toBe(false);
    expect(isOpeningPassable(win)).toBe(false);

    // Enable passage while open
    win = applyOpeningAction(win, "toggle-passage", "PLAYER").opening;
    expect(win.passable).toBe(true);
    expect(isOpeningPassable(win)).toBe(true);

    // Closing the window blocks physical passage while preserving passable flag
    win = applyOpeningAction(win, "toggle-sight", "PLAYER").opening;
    expect(win.open).toBe(false);
    expect(win.passable).toBe(true);
    expect(isOpeningPassable(win)).toBe(false);

    // Passage toggle is rejected while window is closed
    const whileClosed = applyOpeningAction(win, "toggle-passage", "GM");
    expect(whileClosed.changed).toBe(false);
    expect(whileClosed.reason).toBe("closed");

    // Re-opening restores passable state immediately
    win = applyOpeningAction(win, "toggle-sight", "PLAYER").opening;
    expect(win.open).toBe(true);
    expect(win.passable).toBe(true);
    expect(isOpeningPassable(win)).toBe(true);
  });

  it("enforces locked and secret restrictions for players", () => {
    let door = createOpening("door", start, end, "d2");

    door = applyOpeningAction(door, "toggle-locked", "GM").opening;
    const lockedAttempt = applyOpeningAction(door, "toggle-open", "PLAYER");
    expect(lockedAttempt.changed).toBe(false);
    expect(lockedAttempt.reason).toBe("locked");

    door = applyOpeningAction(door, "toggle-locked", "GM").opening;
    door = applyOpeningAction(door, "toggle-secret", "GM").opening;
    const secretAttempt = applyOpeningAction(door, "toggle-open", "PLAYER");
    expect(secretAttempt.changed).toBe(false);
    expect(secretAttempt.reason).toBe("secret");

    // Player cannot change lock or secret flags
    expect(applyOpeningAction(door, "toggle-locked", "PLAYER").changed).toBe(
      false
    );
    expect(applyOpeningAction(door, "toggle-secret", "PLAYER").changed).toBe(
      false
    );
  });

  it("validates broadcast action messages", () => {
    expect(
      isOpeningActionMessage({
        wallId: "wall-1",
        openingId: "op-1",
        action: "toggle-open",
      })
    ).toBe(true);
    expect(
      isOpeningActionMessage({
        wallId: "wall-1",
        openingId: "op-1",
        action: "toggle-locked",
      })
    ).toBe(false);
    expect(isOpeningActionMessage(null)).toBe(false);
  });
});
