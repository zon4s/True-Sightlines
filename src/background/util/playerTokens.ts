// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
import { isImage, Item } from "@owlbear-rodeo/sdk";
import {
  DEFAULT_ATTENUATION_RADIUS,
  parseLightConfig,
} from "../../types/LightConfig";
import { LightSource, TokenReachProbe } from "./Geometry";

const FEET_PER_METER = 3.28084;

function isTokenLayer(layer: Item["layer"]): boolean {
  return layer === "CHARACTER" || layer === "MOUNT";
}

export function convertDistanceFtToPixels(
  distanceFt: number,
  gridDpi: number,
  scaleMultiplier: number,
  unit: string
): number {
  const safeDpi = Number.isFinite(gridDpi) && gridDpi > 0 ? gridDpi : 150;
  const u = unit.trim().toLowerCase();

  if (
    u === "m" ||
    u === "м" ||
    u === "meter" ||
    u === "meters" ||
    u === "metre" ||
    u === "metres" ||
    u === "метр" ||
    u === "метра" ||
    u === "метров"
  ) {
    const mult =
      Number.isFinite(scaleMultiplier) && scaleMultiplier > 0
        ? scaleMultiplier
        : 1.5;
    const distanceMeters = distanceFt / FEET_PER_METER;
    return (distanceMeters / mult) * safeDpi;
  }

  if (
    u === "sq" ||
    u === "cell" ||
    u === "cells" ||
    u === "hex" ||
    u === "кл" ||
    u === "клетка" ||
    u === "клеток"
  ) {
    const mult =
      Number.isFinite(scaleMultiplier) && scaleMultiplier > 0
        ? scaleMultiplier
        : 1;
    const cells = distanceFt / 5 / mult;
    return cells * safeDpi;
  }

  const mult =
    Number.isFinite(scaleMultiplier) && scaleMultiplier > 0
      ? scaleMultiplier
      : 5;
  return (distanceFt / mult) * safeDpi;
}

export function estimateTokenExcessRadiusPx(
  item: Item,
  gridDpi: number
): number {
  if (!isImage(item) || !item.grid?.dpi || item.grid.dpi <= 0) {
    return 0;
  }
  const safeGridDpi = Number.isFinite(gridDpi) && gridDpi > 0 ? gridDpi : 150;
  const widthCells =
    (item.image.width / item.grid.dpi) * Math.abs(item.scale?.x ?? 1);
  const heightCells =
    (item.image.height / item.grid.dpi) * Math.abs(item.scale?.y ?? 1);
  const maxCells = Math.max(widthCells, heightCells);
  return Math.max(0, (maxCells - 1) * 0.5 * safeGridDpi);
}

export function resolvePlayerTokens(
  items: Item[],
  playerId: string | null,
  preferredSelectedIds: readonly string[],
  gridDpi: number
): TokenReachProbe[] {
  const selectedSet =
    preferredSelectedIds.length > 0 ? new Set(preferredSelectedIds) : null;
  const selected: TokenReachProbe[] = [];
  const owned: TokenReachProbe[] = [];
  const fallbackPrimaryLit: TokenReachProbe[] = [];

  for (const item of items) {
    if (!item.visible || !isTokenLayer(item.layer)) {
      continue;
    }
    const probe: TokenReachProbe = {
      position: item.position,
      radiusPx: estimateTokenExcessRadiusPx(item, gridDpi),
    };
    if (selectedSet?.has(item.id)) {
      selected.push(probe);
    }
    if (playerId && item.createdUserId === playerId) {
      owned.push(probe);
    } else if (item.layer === "CHARACTER") {
      const cfg = parseLightConfig(item.metadata);
      if (cfg && (cfg.lightType === "PRIMARY" || cfg.lightType === undefined)) {
        fallbackPrimaryLit.push(probe);
      }
    }
  }

  if (selected.length > 0) {
    return selected;
  }
  if (owned.length > 0) {
    return owned;
  }
  return fallbackPrimaryLit;
}

export function extractSceneLights(items: Item[]): LightSource[] {
  const lights: LightSource[] = [];
  for (const item of items) {
    if (!item.visible) {
      continue;
    }
    const config = parseLightConfig(item.metadata);
    if (!config) {
      continue;
    }
    const lightType = config.lightType ?? "PRIMARY";
    const outerAngle = config.outerAngle ?? 360;
    lights.push({
      id: item.id,
      position: item.position,
      attenuationRadius: config.attenuationRadius ?? DEFAULT_ATTENUATION_RADIUS,
      outerAngle,
      rotation: item.rotation + (config.rotation ?? 0),
      lightType,
    });

    // Match SelfLightReactor: angled primary lights have a short 360-degree self-aura.
    if (lightType === "PRIMARY" && outerAngle !== 360) {
      lights.push({
        id: `${item.id}:self`,
        position: item.position,
        attenuationRadius: 75,
        outerAngle: 360,
        rotation: 0,
        lightType: "PRIMARY",
      });
    }
  }
  return lights;
}
