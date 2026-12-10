// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)

export const LEGACY_DYNAMIC_FOG_DOORS_KEY = "rodeo.owlbear.dynamic-fog/doors";

export function getPluginId(path: string): string {
  return `com.true-sightlines.extension/${path}`;
}
