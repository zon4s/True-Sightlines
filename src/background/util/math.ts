// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { MathM, Matrix, Vector2 } from "@owlbear-rodeo/sdk";

export function transformPoint(matrix: Matrix, point: Vector2): Vector2 {
  const p = MathM.fromPosition(point);
  return MathM.decompose(MathM.multiply(matrix, p)).position;
}

export function inverseTransformPoint(matrix: Matrix, point: Vector2): Vector2 {
  const p = MathM.fromPosition(point);
  const inverse = MathM.inverse(matrix);
  return MathM.decompose(MathM.multiply(inverse, p)).position;
}
