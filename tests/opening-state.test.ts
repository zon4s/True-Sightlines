// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { describe, expect, it } from "vitest";
import {
  applyBulkOpeningState,
  applyOpeningAction,
  createOpening,
  hasOverlappingOpening,
  intervalsOverlap,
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

  it("handles GM-only one-way direction changes and bulk open/close scopes", () => {
    const door = createOpening("door", start, end, "d3");
    expect(door.direction).toBe("both");

    expect(
      applyOpeningAction(door, "set-direction-up", "PLAYER").reason
    ).toBe("forbidden");

    const upDoor = applyOpeningAction(door, "set-direction-up", "GM");
    expect(upDoor.changed).toBe(true);
    expect(upDoor.opening.direction).toBe("up");

    const lockedDoor = { ...createOpening("door", start, end, "d4"), locked: true };
    const secretWin = {
      ...createOpening("window", start, end, "w2"),
      open: false,
      passable: true,
      secret: true,
    };

    const openLocked = applyBulkOpeningState(
      [upDoor.opening, lockedDoor, secretWin],
      true,
      "locked"
    );
    expect(openLocked.changed).toBe(true);
    expect(openLocked.openings[0].open).toBe(false);
    expect(openLocked.openings[1].open).toBe(true);
    expect(openLocked.openings[2].open).toBe(false);

    const openSecret = applyBulkOpeningState(
      [upDoor.opening, lockedDoor, secretWin],
      true,
      "secret"
    );
    expect(openSecret.changed).toBe(true);
    expect(openSecret.openings[2].open).toBe(true);
    expect(openSecret.openings[2].passable).toBe(true);

    const closeAll = applyBulkOpeningState(openSecret.openings, false, "all");
    expect(closeAll.changed).toBe(true);
    expect(closeAll.openings.every((o) => !o.open)).toBe(true);
    expect(closeAll.openings[2].passable).toBe(true);
  });

  // Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
  it("rejects overlapping openings on the same contour while allowing adjacent or separate contours", () => {
    const existing = [
      createOpening(
        "door",
        { distance: 20, index: 0 },
        { distance: 80, index: 0 },
        "d-existing"
      ),
    ];

    expect(intervalsOverlap(20, 80, 50, 110)).toBe(true);
    expect(intervalsOverlap(20, 80, 80, 120)).toBe(false);
    expect(hasOverlappingOpening(existing, 0, 40, 60)).toBe(true);
    expect(hasOverlappingOpening(existing, 0, 80, 120)).toBe(false);
    expect(hasOverlappingOpening(existing, 1, 20, 80)).toBe(false);

    // Closed-contour seam wrap-around (perimeter = 800)
    const seamExisting = [
      createOpening(
        "door",
        { distance: 780, index: 0 },
        { distance: 20, index: 0 },
        "d-seam"
      ),
    ];
    expect(
      hasOverlappingOpening(seamExisting, 0, 790, 10, {
        closed: true,
        totalLength: 800,
      })
    ).toBe(true);
    expect(
      hasOverlappingOpening(seamExisting, 0, 0, 30, {
        closed: true,
        totalLength: 800,
      })
    ).toBe(true);
    expect(
      hasOverlappingOpening(seamExisting, 0, 20, 100, {
        closed: true,
        totalLength: 800,
      })
    ).toBe(false);
  });
});
