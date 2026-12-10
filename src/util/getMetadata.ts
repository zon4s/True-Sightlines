// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { Metadata } from "@owlbear-rodeo/sdk";

type ToPrimitive<T> = T extends string
  ? string
  : T extends number
  ? number
  : T extends boolean
  ? boolean
  : T;

export function getMetadata<T>(
  metadata: Metadata,
  key: string,
  defaultValue: ToPrimitive<T>
): ToPrimitive<T> {
  const value = metadata[key];
  if (typeof value === typeof defaultValue) {
    return value as ToPrimitive<T>;
  }
  return defaultValue;
}
