// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { LightType, Metadata } from "@owlbear-rodeo/sdk";
import { getPluginId } from "../util/getPluginId";
import { isPlainObject } from "../util/isPlainObject";

export const DEFAULT_ATTENUATION_RADIUS = 12 * 150;
export const MAX_ATTENUATION_RADIUS = 5000 * 150;
export const DEFAULT_SOURCE_RADIUS = 25;
export const DEFAULT_FALLOFF = 1;

export interface LightConfig {
  attenuationRadius?: number;
  sourceRadius?: number;
  falloff?: number;
  innerAngle?: number;
  outerAngle?: number;
  lightType?: LightType;
  rotation?: number;
}

function isLightType(value: unknown): value is LightType {
  return (
    value === "PRIMARY" || value === "SECONDARY" || value === "AUXILIARY"
  );
}

// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
export function parseLightConfig(metadata: Metadata): LightConfig | null {
  const raw = metadata[getPluginId("light")];
  if (!isPlainObject(raw)) {
    return null;
  }

  const parsed: LightConfig = {};

  if (
    typeof raw.attenuationRadius === "number" &&
    Number.isFinite(raw.attenuationRadius)
  ) {
    parsed.attenuationRadius = Math.max(
      0,
      Math.min(MAX_ATTENUATION_RADIUS, raw.attenuationRadius)
    );
  }

  if (
    typeof raw.sourceRadius === "number" &&
    Number.isFinite(raw.sourceRadius)
  ) {
    parsed.sourceRadius = Math.max(0, raw.sourceRadius);
  }

  if (typeof raw.falloff === "number" && Number.isFinite(raw.falloff)) {
    parsed.falloff = Math.max(0.05, Math.min(10, raw.falloff));
  }

  if (typeof raw.innerAngle === "number" && Number.isFinite(raw.innerAngle)) {
    parsed.innerAngle = Math.max(0, Math.min(360, raw.innerAngle));
  }

  if (typeof raw.outerAngle === "number" && Number.isFinite(raw.outerAngle)) {
    parsed.outerAngle = Math.max(1, Math.min(360, raw.outerAngle));
  }

  if (isLightType(raw.lightType)) {
    parsed.lightType = raw.lightType;
  }

  if (typeof raw.rotation === "number" && Number.isFinite(raw.rotation)) {
    parsed.rotation = ((raw.rotation % 360) + 360) % 360;
  }

  return parsed;
}
