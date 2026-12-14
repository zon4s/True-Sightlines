// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
import { MathM, Matrix, Vector2 } from "@owlbear-rodeo/sdk";

// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
export function transformPoint(matrix: Matrix, point: Vector2): Vector2 {
  return {
    x: matrix[0] * point.x + matrix[1] * point.y + matrix[2],
    y: matrix[3] * point.x + matrix[4] * point.y + matrix[5],
  };
}

// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
export function transformPointArray(
  matrix: Matrix,
  points: Vector2[]
): Vector2[] {
  return points.map((point) => transformPoint(matrix, point));
}

// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
export function inverseTransformPoint(matrix: Matrix, point: Vector2): Vector2 {
  return transformPoint(MathM.inverse(matrix), point);
}

// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
export function computeWorldStrokeWidth(
  matrix: Matrix,
  baseStrokeWidth: number,
  localNormal?: Vector2
): number {
  if (localNormal) {
    const len = Math.hypot(localNormal.x, localNormal.y);
    if (len > 1e-6) {
      const nx = localNormal.x / len;
      const ny = localNormal.y / len;
      // Tangent perpendicular to localNormal; world thickness = |det(M)| / |M * tangent|
      const tx = ny;
      const ty = -nx;
      const wtx = matrix[0] * tx + matrix[1] * ty;
      const wty = matrix[3] * tx + matrix[4] * ty;
      const wtLen = Math.hypot(wtx, wty);
      const det = Math.abs(matrix[0] * matrix[4] - matrix[1] * matrix[3]);
      if (wtLen > 1e-6 && det > 1e-6) {
        return baseStrokeWidth * Math.max(0.25, det / wtLen);
      }
      const wx = matrix[0] * nx + matrix[1] * ny;
      const wy = matrix[3] * nx + matrix[4] * ny;
      return baseStrokeWidth * Math.max(0.25, Math.hypot(wx, wy));
    }
  }
  const sx = Math.hypot(matrix[0], matrix[3]);
  const sy = Math.hypot(matrix[1], matrix[4]);
  return baseStrokeWidth * Math.max(0.25, sx, sy);
}
