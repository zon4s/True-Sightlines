// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { describe, expect, it } from "vitest";
import { applyOpeningAction, createOpening } from "../src/types/Opening";
import { isOpeningActionMessage } from "../src/types/Broadcast";

describe("Opening state machine", () => {
  const start = { distance: 10, index: 0 };
  const end = { distance: 60, index: 0 };

  it("synchronizes sight and passage for doors", () => {
    const door = createOpening("door", start, end, "d1");
    expect(door.open).toBe(false);
    expect(door.passable).toBe(false);

    const opened = applyOpeningAction(door, "toggle-open", "GM");
    expect(opened.changed).toBe(true);
    expect(opened.opening.open).toBe(true);
    expect(opened.opening.passable).toBe(true);

    // Players cannot toggle non-interactive doors
    const playerTry = applyOpeningAction(door, "toggle-open", "PLAYER");
    expect(playerTry.changed).toBe(false);
    expect(playerTry.reason).toBe("forbidden");
  });

  it("toggles sight and passage independently on windows", () => {
    const win = createOpening("window", start, end, "w1");
    // Windows default to sight open, passage blocked
    expect(win.open).toBe(true);
    expect(win.passable).toBe(false);

    const passableOnly = applyOpeningAction(win, "toggle-passage", "GM");
    expect(passableOnly.changed).toBe(true);
    expect(passableOnly.opening.open).toBe(true);
    expect(passableOnly.opening.passable).toBe(true);

    const curtained = applyOpeningAction(
      passableOnly.opening,
      "toggle-sight",
      "GM"
    );
    expect(curtained.changed).toBe(true);
    expect(curtained.opening.open).toBe(false);
    expect(curtained.opening.passable).toBe(true);
  });

  it("enforces locked and secret restrictions for interactive openings", () => {
    let iDoor = createOpening("interactive-door", start, end, "id1");

    // Unlocked & visible: player can toggle
    const playerOpen = applyOpeningAction(iDoor, "toggle-open", "PLAYER");
    expect(playerOpen.changed).toBe(true);
    expect(playerOpen.opening.open).toBe(true);

    // GM locks door
    iDoor = applyOpeningAction(iDoor, "toggle-locked", "GM").opening;
    const lockedAttempt = applyOpeningAction(iDoor, "toggle-open", "PLAYER");
    expect(lockedAttempt.changed).toBe(false);
    expect(lockedAttempt.reason).toBe("locked");

    // GM marks secret
    iDoor = applyOpeningAction(iDoor, "toggle-locked", "GM").opening;
    iDoor = applyOpeningAction(iDoor, "toggle-secret", "GM").opening;
    const secretAttempt = applyOpeningAction(iDoor, "toggle-open", "PLAYER");
    expect(secretAttempt.changed).toBe(false);
    expect(secretAttempt.reason).toBe("secret");

    // Player cannot change lock/secret flags
    expect(applyOpeningAction(iDoor, "toggle-locked", "PLAYER").changed).toBe(
      false
    );
    expect(applyOpeningAction(iDoor, "toggle-secret", "PLAYER").changed).toBe(
      false
    );
  });

  it("allows players to toggle unlocked interactive windows independently", () => {
    const iWin = createOpening("interactive-window", start, end, "iw1");
    const step1 = applyOpeningAction(iWin, "toggle-passage", "PLAYER");
    expect(step1.changed).toBe(true);
    expect(step1.opening.open).toBe(true);
    expect(step1.opening.passable).toBe(true);

    const step2 = applyOpeningAction(step1.opening, "toggle-sight", "PLAYER");
    expect(step2.changed).toBe(true);
    expect(step2.opening.open).toBe(false);
    expect(step2.opening.passable).toBe(true);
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
