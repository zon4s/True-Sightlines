// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
import { Math2, Vector2 } from "@owlbear-rodeo/sdk";

export class RegularPolygon {
  static getPoints(radius: number, subdivisions: number): Vector2[] {
    const points: Vector2[] = [];
    for (let division = 0; division < subdivisions; division++) {
      points.push(
        Math2.rotate(
          { x: 0, y: -radius },
          { x: 0, y: 0 },
          (360 / subdivisions) * division
        )
      );
    }
    return points;
  }
}
