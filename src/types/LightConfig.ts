// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { LightType } from "@owlbear-rodeo/sdk";

export interface LightConfig {
  attenuationRadius?: number;
  sourceRadius?: number;
  falloff?: number;
  innerAngle?: number;
  outerAngle?: number;
  lightType?: LightType;
  rotation?: number;
}
