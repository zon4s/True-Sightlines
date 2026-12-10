// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { CanvasKit, Path as SkPath } from "canvaskit-wasm";
import { isShape, MathM, Vector2 } from "@owlbear-rodeo/sdk";
import { Drawing } from "../../types/Drawing";
import { Opening } from "../../types/Opening";
import { PathHelpers } from "./PathHelpers";
import { boundsOverlap } from "./Geometry";
import { AABB, computePointsBounds, mergeBounds, transformPointArray } from "./wallTransform";

export interface OpeningComponent {
  base: Opening;
  wallId: string;
  skPath: SkPath;
  worldBounds: AABB | null;
  worldCenter: Vector2 | null;
  worldNormal: Vector2 | null;
  worldEndpoints: [Vector2, Vector2] | null;
  wallStrokeWidth: number;
}

export class WallHelpers {
  static drawingToBaseWorldPolylines(
    drawing: Drawing,
    CanvasKit: CanvasKit,
    sampleDistance = 10
  ): Vector2[][] {
    const skPath = PathHelpers.drawingToSkPath(drawing, CanvasKit);
    if (!skPath) {
      return [];
    }
    let commands;
    try {
      skPath.stroke({
        cap: isShape(drawing)
          ? CanvasKit.StrokeCap.Square
          : CanvasKit.StrokeCap.Round,
        join: isShape(drawing)
          ? CanvasKit.StrokeJoin.Miter
          : CanvasKit.StrokeJoin.Round,
        width: drawing.style.strokeWidth,
      });
      commands = PathHelpers.skPathToPathCommands(skPath);
    } finally {
      skPath.delete();
    }

    const lines = PathHelpers.commandsToPolylines(
      CanvasKit,
      commands,
      sampleDistance
    );
    const transform = MathM.fromItem(drawing);
    return lines.map((poly) => transformPointArray(transform, poly));
  }

  // Subtracts matching openings in world space and returns both local and world polylines
  static drawingToPolylines(
    drawing: Drawing,
    CanvasKit: CanvasKit,
    openings: OpeningComponent[],
    shouldSubtract: (opening: Opening) => boolean,
    sampleDistance = 10
  ): { localPolylines: Vector2[][]; worldPolylines: Vector2[][] } {
    const skPath = PathHelpers.drawingToSkPath(drawing, CanvasKit);
    if (!skPath) {
      return { localPolylines: [], worldPolylines: [] };
    }

    let commands;
    try {
      skPath.stroke({
        cap: isShape(drawing)
          ? CanvasKit.StrokeCap.Square
          : CanvasKit.StrokeCap.Round,
        join: isShape(drawing)
          ? CanvasKit.StrokeJoin.Miter
          : CanvasKit.StrokeJoin.Round,
        width: drawing.style.strokeWidth,
      });
      commands = PathHelpers.skPathToPathCommands(skPath);
    } finally {
      skPath.delete();
    }

    const lines = PathHelpers.commandsToPolylines(
      CanvasKit,
      commands,
      sampleDistance
    );

    const skLines = new CanvasKit.Path();
    try {
      for (const polyline of lines) {
        skLines.addPoly(
          polyline.flatMap((p) => [p.x, p.y]),
          true
        );
      }

      const transform = MathM.fromItem(drawing);
      skLines.transform(...transform);

      // Compute world bounds once for fast opening rejection
      let drawingBounds: AABB | null = null;
      const worldTemp = transformPointArray(transform, lines.flat());
      drawingBounds = computePointsBounds(worldTemp);

      for (const opening of openings) {
        if (!shouldSubtract(opening.base)) {
          continue;
        }
        if (
          drawingBounds &&
          opening.worldBounds &&
          !boundsOverlap(drawingBounds, opening.worldBounds, 2)
        ) {
          continue;
        }
        skLines.op(opening.skPath, CanvasKit.PathOp.Difference);
      }

      const worldCommands = PathHelpers.skPathToPathCommands(skLines);
      const worldPolylines = PathHelpers.commandsToPolylines(
        CanvasKit,
        worldCommands,
        sampleDistance
      );

      skLines.transform(...MathM.inverse(transform));
      const localCommands = PathHelpers.skPathToPathCommands(skLines);
      const localPolylines = PathHelpers.commandsToPolylines(
        CanvasKit,
        localCommands,
        sampleDistance
      );

      return { localPolylines, worldPolylines };
    } finally {
      skLines.delete();
    }
  }

  static computeDrawingWorldBounds(
    drawing: Drawing,
    CanvasKit: CanvasKit
  ): AABB | null {
    const skPath = PathHelpers.drawingToSkPath(drawing, CanvasKit);
    if (!skPath) {
      return null;
    }
    try {
      const transform = MathM.fromItem(drawing);
      skPath.transform(...transform);
      const bounds = skPath.getBounds();
      const pad = drawing.style.strokeWidth / 2 + 20;
      return mergeBounds(null, {
        minX: bounds[0] - pad,
        minY: bounds[1] - pad,
        maxX: bounds[2] + pad,
        maxY: bounds[3] + pad,
      });
    } finally {
      skPath.delete();
    }
  }
}
