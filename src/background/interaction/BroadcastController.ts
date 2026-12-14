// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
import OBR, { GridScale, Player } from "@owlbear-rodeo/sdk";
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

const BROADCAST_COOLDOWN_MS = 250;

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
// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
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

  const rateLimits = new Map<string, number>();
  const wallQueues = new Map<string, Promise<void>>();
  let cachedPlayers: Player[] | null = null;
  let cachedScale: GridScale | null = null;
  let cachedDpi: number | null = null;

  const cleanups: VoidFunction[] = [];
  if (OBR.party?.onChange) {
    cleanups.push(
      OBR.party.onChange((players) => {
        cachedPlayers = players;
      })
    );
  }
  if (OBR.scene.grid?.onChange) {
    cleanups.push(
      OBR.scene.grid.onChange((grid) => {
        if (
          typeof grid?.dpi === "number" &&
          Number.isFinite(grid.dpi) &&
          grid.dpi > 0
        ) {
          cachedDpi = grid.dpi;
        }
        cachedScale = null;
      })
    );
  }

  const unsubMessage = OBR.broadcast.onMessage(
    OPENING_ACTION_CHANNEL,
    (event) => {
      if (getRole() !== "GM" || !isOpeningActionMessage(event.data)) {
        return;
      }
      const msg = event.data;
      const rateKey = `${event.connectionId}:${msg.wallId}:${msg.openingId}`;
      const now = Date.now();
      const until = rateLimits.get(rateKey);
      if (until !== undefined && now < until) {
        return;
      }
      rateLimits.set(rateKey, now + BROADCAST_COOLDOWN_MS);
      if (rateLimits.size > 512) {
        for (const [k, exp] of rateLimits.entries()) {
          if (now >= exp) {
            rateLimits.delete(k);
          }
        }
      }

      const prev = wallQueues.get(msg.wallId) ?? Promise.resolve();
      const next = prev
        .then(() => handleAuthorizedPlayerAction(event.connectionId, msg))
        .catch((err) => {
          console.error(
            "[True Sightlines] Broadcast player action failed:",
            err
          );
        })
        .finally(() => {
          if (wallQueues.get(msg.wallId) === next) {
            wallQueues.delete(msg.wallId);
          }
        });
      wallQueues.set(msg.wallId, next);
    }
  );
  cleanups.push(unsubMessage);

  async function resolvePlayers(): Promise<Player[]> {
    if (cachedPlayers) {
      return cachedPlayers;
    }
    const players = await OBR.party.getPlayers();
    cachedPlayers = players;
    return players;
  }

  async function resolveGridMetrics(): Promise<{ dpi: number; scale: GridScale }> {
    const [dpi, scale] = await Promise.all([
      cachedDpi !== null ? Promise.resolve(cachedDpi) : OBR.scene.grid.getDpi(),
      cachedScale !== null
        ? Promise.resolve(cachedScale)
        : OBR.scene.grid.getScale(),
    ]);
    cachedDpi = dpi;
    cachedScale = scale;
    return { dpi, scale };
  }

  async function handleAuthorizedPlayerAction(
    connectionId: string,
    message: OpeningActionMessage
  ): Promise<void> {
    const wallItem = reconciler.getItem(message.wallId);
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

    const items = reconciler.getItems();
    const gridDpi = cachedDpi ?? reconciler.getGridDpi();
    const visionSegments = wallReactor.getVisionSegments();
    const visionIndex = wallReactor.getVisionIndex();
    const activeLights = getVisibleLights(
      extractSceneLights(items, gridDpi),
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
    if (room.interactionDistanceEnabled || allowedDir) {
      const [partyPlayers, metrics] = await Promise.all([
        resolvePlayers(),
        resolveGridMetrics(),
      ]);
      const sender = partyPlayers.find((p) => p.connectionId === connectionId);
      if (!sender) {
        return;
      }
      const tokens = resolvePlayerTokens(
        items,
        sender.id,
        sender.selection ?? [],
        metrics.dpi
      );
      if (tokens.length === 0) {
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

      if (room.interactionDistanceEnabled) {
        const maxDistPx = convertDistanceFtToPixels(
          room.interactionDistanceFt,
          metrics.dpi,
          metrics.scale.parsed.multiplier || 5,
          metrics.scale.parsed.unit || "ft"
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
      }
    }

    await updateWallOpeningMetadata(
      message.wallId,
      message.openingId,
      message.action,
      "PLAYER"
    );
  }

  return () => {
    for (const cleanup of cleanups) {
      cleanup();
    }
    cleanups.length = 0;
  };
}
