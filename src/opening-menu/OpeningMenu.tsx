// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { useEffect, useMemo, useState } from "react";
import OBR from "@owlbear-rodeo/sdk";
import Button from "@mui/material/Button";
import Divider from "@mui/material/Divider";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import {
  applyOpeningAction,
  isInteractiveKind,
  isWindowKind,
  Opening,
  OpeningAction,
  readOpenings,
} from "../types/Opening";
import { getPluginId } from "../util/getPluginId";
import { sendOpeningAction } from "../background/interaction/BroadcastController";
import { OPENING_POPOVER_ID } from "../background/interaction/PlayerInteractionController";
import { PlayerOpeningAction } from "../types/Broadcast";

function getOpeningTitle(opening: Opening): string {
  switch (opening.kind) {
    case "door":
      return "Door";
    case "window":
      return "Window";
    case "interactive-door":
      return "Interactive Door";
    case "interactive-window":
      return "Interactive Window";
  }
}

export function OpeningMenu() {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const wallId = params.get("wallId") ?? "";
  const openingId = params.get("openingId") ?? "";
  const role: "GM" | "PLAYER" =
    params.get("role") === "GM" ? "GM" : "PLAYER";

  const [opening, setOpening] = useState<Opening | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!wallId || !openingId) {
      void OBR.popover.close(OPENING_POPOVER_ID);
      return;
    }

    let mounted = true;
    const syncFromItems = (found: Opening | null) => {
      if (!mounted) {
        return;
      }
      if (!found || (role === "PLAYER" && (found.secret || found.locked))) {
        void OBR.popover.close(OPENING_POPOVER_ID);
        return;
      }
      setOpening(found);
      setLoaded(true);
    };

    void OBR.scene.items.getItems([wallId]).then((items) => {
      const wall = items[0];
      const match = wall
        ? readOpenings(wall.metadata).find((o) => o.id === openingId) ?? null
        : null;
      syncFromItems(match);
    });

    const unsubscribe = OBR.scene.items.onChange((items) => {
      const wall = items.find((item) => item.id === wallId);
      const match = wall
        ? readOpenings(wall.metadata).find((o) => o.id === openingId) ?? null
        : null;
      syncFromItems(match);
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [wallId, openingId, role]);

  async function handleAction(action: OpeningAction) {
    if (!opening) {
      return;
    }

    if (role === "PLAYER") {
      if (
        action === "toggle-open" ||
        action === "toggle-sight" ||
        action === "toggle-passage"
      ) {
        const msgAction: PlayerOpeningAction = action;
        await sendOpeningAction({ wallId, openingId, action: msgAction });
      }
      return;
    }

    await OBR.scene.items.updateItems([wallId], (drafts) => {
      const wall = drafts[0];
      if (!wall) {
        return;
      }
      const openings = readOpenings(wall.metadata);
      const index = openings.findIndex((o) => o.id === openingId);
      if (index < 0) {
        return;
      }
      const result = applyOpeningAction(openings[index], action, "GM");
      if (result.changed) {
        openings[index] = result.opening;
        wall.metadata[getPluginId("openings")] = openings;
      }
    });
  }

  async function handleDelete() {
    if (role !== "GM") {
      return;
    }
    await OBR.scene.items.updateItems([wallId], (drafts) => {
      const wall = drafts[0];
      if (!wall) {
        return;
      }
      const openings = readOpenings(wall.metadata);
      const next = openings.filter((o) => o.id !== openingId);
      if (next.length !== openings.length) {
        wall.metadata[getPluginId("openings")] = next;
      }
    });
    await OBR.popover.close(OPENING_POPOVER_ID);
  }

  if (!loaded || !opening) {
    return (
      <Stack px={2} py={1.5} gap={1}>
        <Skeleton height={22} width="65%" />
        <Skeleton variant="rounded" height={34} />
        <Skeleton variant="rounded" height={34} />
      </Stack>
    );
  }

  const windowType = isWindowKind(opening.kind);
  const interactive = isInteractiveKind(opening.kind);

  return (
    <Stack px={2} py={1.5} gap={1.25}>
      <Typography variant="subtitle2" fontWeight={600}>
        {getOpeningTitle(opening)}
      </Typography>

      {windowType ? (
        <Stack gap={1}>
          <Button
            size="small"
            variant={opening.open ? "contained" : "outlined"}
            color={opening.open ? "primary" : "inherit"}
            onClick={() => void handleAction("toggle-sight")}
            fullWidth
          >
            Sight: {opening.open ? "Open" : "Closed"}
          </Button>
          <Button
            size="small"
            variant={opening.passable ? "contained" : "outlined"}
            color={opening.passable ? "success" : "inherit"}
            onClick={() => void handleAction("toggle-passage")}
            fullWidth
          >
            Passage: {opening.passable ? "Passable" : "Blocked"}
          </Button>
        </Stack>
      ) : (
        <Button
          size="small"
          variant={opening.open ? "contained" : "outlined"}
          color={opening.open ? "success" : "inherit"}
          onClick={() => void handleAction("toggle-open")}
          fullWidth
        >
          State: {opening.open ? "Open" : "Closed"}
        </Button>
      )}

      {role === "GM" && interactive && (
        <>
          <Divider />
          <Stack direction="row" gap={1}>
            <Button
              size="small"
              variant={opening.locked ? "contained" : "outlined"}
              color={opening.locked ? "warning" : "inherit"}
              onClick={() => void handleAction("toggle-locked")}
              fullWidth
            >
              {opening.locked ? "Locked" : "Unlocked"}
            </Button>
            <Button
              size="small"
              variant={opening.secret ? "contained" : "outlined"}
              color={opening.secret ? "secondary" : "inherit"}
              onClick={() => void handleAction("toggle-secret")}
              fullWidth
            >
              {opening.secret ? "Secret" : "Visible"}
            </Button>
          </Stack>
        </>
      )}

      {role === "GM" && (
        <Button
          size="small"
          color="error"
          onClick={() => void handleDelete()}
          fullWidth
        >
          Delete
        </Button>
      )}
    </Stack>
  );
}
