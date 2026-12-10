// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { Math2, Vector2 } from "@owlbear-rodeo/sdk";
import { Path as SkPath } from "canvaskit-wasm";

export class RegularPolygon {
  static addToSkPath(skPath: SkPath, radius: number, subdivisions: number) {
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
    if (points.length > 1) {
      skPath.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i++) {
        skPath.lineTo(points[i].x, points[i].y);
      }
      skPath.close();
    }
  }
}
