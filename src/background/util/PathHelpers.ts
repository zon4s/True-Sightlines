// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
import { PathCommand, Vector2 } from "@owlbear-rodeo/sdk";
import { Drawing } from "../../types/Drawing";
import { ContourMarker } from "../../types/Opening";
import {
  commandsToContours,
  Contour2D,
  drawingToContours,
  extractPolylineBetween,
  getContoursIntersection,
  getPolylineCenterAndTangent,
  getPolylineEndpoints,
  PathIntersection,
  polylineToPathCommands,
  sampleCommandSequence,
} from "./ContourGeometry";

export type { Contour2D, ContourMarker, PathIntersection };

export class PathHelpers {
  static samplePathCommands(
    commands: readonly PathCommand[],
    distance: number
  ): Vector2[] {
    return sampleCommandSequence(commands, distance);
  }

  static commandsToPolylines(
    commands: readonly PathCommand[],
    sampleDistance: number
  ): Vector2[][] {
    return commandsToContours(commands, sampleDistance).map((c) => c.points);
  }

  static drawingToContours(drawing: Drawing, worldScale = 1): Contour2D[] {
    return drawingToContours(drawing, worldScale);
  }

  static getContoursIntersection(
    contours: readonly Contour2D[],
    point: Vector2
  ): PathIntersection {
    return getContoursIntersection(contours, point);
  }

  static getPolylineBetween(
    contours: readonly Contour2D[],
    start: ContourMarker,
    end: ContourMarker
  ): Vector2[] | null {
    if (start.index !== end.index) {
      return null;
    }
    const contour = contours[start.index];
    if (!contour) {
      return null;
    }
    return extractPolylineBetween(contour, start, end);
  }

  static getCommandsBetween(
    contours: readonly Contour2D[],
    start: ContourMarker,
    end: ContourMarker
  ): PathCommand[] | null {
    const poly = PathHelpers.getPolylineBetween(contours, start, end);
    if (!poly) {
      return null;
    }
    return polylineToPathCommands(poly);
  }

  static getPolylineCenterAndTangent(
    points: readonly Vector2[],
    percentDistance = 0.5
  ): { center: Vector2; tangent: Vector2 } | null {
    return getPolylineCenterAndTangent(points, percentDistance);
  }

  static getPolylineEndpoints(
    points: readonly Vector2[]
  ): [Vector2, Vector2] | null {
    return getPolylineEndpoints(points);
  }
}
