// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import {
  Curve,
  isCurve,
  isLine,
  isPath,
  isShape,
  Item,
  Line,
  Path,
  Shape,
} from "@owlbear-rodeo/sdk";

export type Drawing = Shape | Path | Curve | Line;

export function isDrawing(item: Item): item is Drawing {
  return isShape(item) || isPath(item) || isCurve(item) || isLine(item);
}
