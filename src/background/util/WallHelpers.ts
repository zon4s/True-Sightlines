// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { CanvasKit, Path as SkPath } from "canvaskit-wasm";
import { isShape, MathM, Vector2 } from "@owlbear-rodeo/sdk";
import { Drawing } from "../../types/Drawing";
import { Opening } from "../../types/Opening";
import { PathHelpers } from "./PathHelpers";
import { boundsOverlap } from "./Geometry";
import { AABB, mergeBounds, transformPointArray } from "./wallTransform";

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
  // Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
  static computeBaseLocalPolylines(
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

    return PathHelpers.commandsToPolylines(CanvasKit, commands, sampleDistance);
  }

  // Subtracts matching openings belonging to this drawing and returns local and world polylines
  // Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
  static subtractOpeningsFromPolylines(
    drawing: Drawing,
    baseLocalPolylines: Vector2[][],
    drawingWorldBounds: AABB | null,
    CanvasKit: CanvasKit,
    wallOpenings: OpeningComponent[],
    shouldSubtract: (opening: Opening) => boolean,
    sampleDistance = 10
  ): { localPolylines: Vector2[][]; worldPolylines: Vector2[][] } {
    if (baseLocalPolylines.length === 0) {
      return { localPolylines: [], worldPolylines: [] };
    }

    const transform = MathM.fromItem(drawing);
    const matchingToSubtract = wallOpenings.filter(
      (op) => op.wallId === drawing.id && shouldSubtract(op.base)
    );

    if (matchingToSubtract.length === 0) {
      const worldPolylines = baseLocalPolylines.map((poly) =>
        transformPointArray(transform, poly)
      );
      return { localPolylines: baseLocalPolylines, worldPolylines };
    }

    const skLines = new CanvasKit.Path();
    try {
      for (const polyline of baseLocalPolylines) {
        skLines.addPoly(
          polyline.flatMap((p) => [p.x, p.y]),
          true
        );
      }

      skLines.transform(...transform);

      for (const opening of matchingToSubtract) {
        if (
          drawingWorldBounds &&
          opening.worldBounds &&
          !boundsOverlap(drawingWorldBounds, opening.worldBounds, 2)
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

      const invTransform = MathM.inverse(transform);
      const localPolylines = worldPolylines.map((poly) =>
        transformPointArray(invTransform, poly)
      );

      return { localPolylines, worldPolylines };
    } finally {
      skLines.delete();
    }
  }

  // Convenience wrapper kept for callers/tests without pre-cached base polylines
  static drawingToPolylines(
    drawing: Drawing,
    CanvasKit: CanvasKit,
    openings: OpeningComponent[],
    shouldSubtract: (opening: Opening) => boolean,
    sampleDistance = 10
  ): { localPolylines: Vector2[][]; worldPolylines: Vector2[][] } {
    const baseLocal = WallHelpers.computeBaseLocalPolylines(
      drawing,
      CanvasKit,
      sampleDistance
    );
    const bounds = WallHelpers.computeDrawingWorldBounds(drawing, CanvasKit);
    return WallHelpers.subtractOpeningsFromPolylines(
      drawing,
      baseLocal,
      bounds,
      CanvasKit,
      openings,
      shouldSubtract,
      sampleDistance
    );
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
