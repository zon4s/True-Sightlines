// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { MathM, Matrix, Vector2 } from "@owlbear-rodeo/sdk";
import { AABB, computePointsBounds, mergeBounds } from "./Geometry";

export type { AABB };
export { computePointsBounds, mergeBounds };

export function transformPointArray(
  matrix: Matrix,
  points: Vector2[]
): Vector2[] {
  return points.map((point) => {
    const p = MathM.fromPosition(point);
    return MathM.decompose(MathM.multiply(matrix, p)).position;
  });
}
