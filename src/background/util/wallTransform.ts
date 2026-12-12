// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { Matrix, Vector2 } from "@owlbear-rodeo/sdk";
import { AABB, computePointsBounds, mergeBounds } from "./Geometry";
import { transformPoint } from "./math";

export type { AABB };
export { computePointsBounds, mergeBounds };

// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
export function transformPointArray(
  matrix: Matrix,
  points: Vector2[]
): Vector2[] {
  return points.map((point) => transformPoint(matrix, point));
}
