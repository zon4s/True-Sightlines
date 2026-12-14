// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
import { isShape, MathM, Vector2 } from "@owlbear-rodeo/sdk";
import { Drawing } from "../../types/Drawing";
import { isOpeningPassable, Opening } from "../../types/Opening";
import {
  buildContour,
  Contour2D,
  drawingToContours,
  extractLinearSubPolyline,
  mapContourDistance,
  resolveContourIntervals,
  strokeClosedRingToPolygons,
  strokeOpenPolylineToRibbon,
} from "./ContourGeometry";
import { AABB, computePointsBounds, mergeBounds } from "./Geometry";
import { computeWorldStrokeWidth, transformPointArray } from "./math";

export interface OpeningComponent {
  base: Opening;
  wallId: string;
  localPolyline: Vector2[];
  worldPolyline: Vector2[];
  worldBounds: AABB | null;
  worldCenter: Vector2 | null;
  worldNormal: Vector2 | null;
  worldEndpoints: [Vector2, Vector2] | null;
  wallStrokeWidth: number;
}

interface Interval {
  start: number;
  end: number;
}

function addWrappedInterval(
  out: Interval[],
  start: number,
  end: number,
  total: number,
  closed: boolean
): void {
  if (end <= start + 1e-6) {
    return;
  }
  if (!closed) {
    const a = Math.max(0, start);
    const b = Math.min(total, end);
    if (b - a > 1e-6) {
      out.push({ start: a, end: b });
    }
    return;
  }
  if (end - start >= total - 1e-4) {
    out.push({ start: 0, end: total });
    return;
  }
  let a = start;
  let b = end;
  if (a < 0) {
    out.push({ start: total + a, end: total });
    a = 0;
  }
  if (b > total) {
    out.push({ start: 0, end: b - total });
    b = total;
  }
  if (b - a > 1e-6) {
    out.push({ start: a, end: b });
  }
}

function mergeIntervals(intervals: Interval[]): Interval[] {
  if (intervals.length === 0) {
    return [];
  }
  const sorted = [...intervals].sort((a, b) => a.start - b.start);
  const merged: Interval[] = [{ ...sorted[0] }];
  for (let i = 1; i < sorted.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = sorted[i];
    if (curr.start <= prev.end + 1e-4) {
      prev.end = Math.max(prev.end, curr.end);
    } else {
      merged.push({ ...curr });
    }
  }
  return merged;
}

function complementIntervals(
  subtracted: Interval[],
  total: number
): Interval[] {
  const merged = mergeIntervals(subtracted);
  if (merged.length === 0) {
    return [{ start: 0, end: total }];
  }
  const solid: Interval[] = [];
  let cursor = 0;
  for (const hole of merged) {
    if (hole.start > cursor + 1e-4) {
      solid.push({ start: cursor, end: hole.start });
    }
    cursor = Math.max(cursor, hole.end);
  }
  if (total - cursor > 1e-4) {
    solid.push({ start: cursor, end: total });
  }
  return solid;
}

export class WallHelpers {
  static computeBaseLocalContours(drawing: Drawing): Contour2D[] {
    const m = MathM.fromItem(drawing);
    const worldScale = Math.max(
      0.25,
      Math.hypot(m[0], m[3]),
      Math.hypot(m[1], m[4])
    );
    return drawingToContours(drawing, worldScale);
  }

  // Subtracts matching openings belonging to this drawing and returns local and world wall polygons
  static subtractOpeningsFromContours(
    drawing: Drawing,
    baseLocalContours: readonly Contour2D[],
    wallOpenings: readonly OpeningComponent[],
    shouldSubtract: (opening: Opening) => boolean
  ): { localPolylines: Vector2[][]; worldPolylines: Vector2[][] } {
    if (baseLocalContours.length === 0) {
      return { localPolylines: [], worldPolylines: [] };
    }

    const transform = MathM.fromItem(drawing);
    const invTransform = MathM.inverse(transform);
    const shapeDrawing = isShape(drawing);
    const endCapStyle: "square" | "round" = shapeDrawing ? "square" : "round";
    const miterLimit = shapeDrawing ? 4 : 2;
    const matchingToSubtract = wallOpenings.filter(
      (op) => op.wallId === drawing.id && shouldSubtract(op.base)
    );

    const worldPolylines: Vector2[][] = [];

    for (let cIdx = 0; cIdx < baseLocalContours.length; cIdx++) {
      const localContour = baseLocalContours[cIdx];
      const worldPts = transformPointArray(transform, localContour.points);
      const worldContour = buildContour(worldPts, localContour.closed);
      if (!worldContour) {
        continue;
      }

      let contourNormal: Vector2 | undefined;
      if (localContour.points.length === 2) {
        const dx = localContour.points[1].x - localContour.points[0].x;
        const dy = localContour.points[1].y - localContour.points[0].y;
        const len = Math.hypot(dx, dy);
        if (len > 1e-6) {
          contourNormal = { x: -dy / len, y: dx / len };
        }
      }
      const strokeWidth = computeWorldStrokeWidth(
        transform,
        drawing.style.strokeWidth,
        contourNormal
      );

      const contourHoles: Interval[] = [];
      for (const op of matchingToSubtract) {
        if (op.base.start.index !== cIdx || op.base.end.index !== cIdx) {
          continue;
        }
        const wStart = mapContourDistance(
          localContour,
          worldContour,
          op.base.start.distance
        );
        const wEnd = mapContourDistance(
          localContour,
          worldContour,
          op.base.end.distance
        );
        const ranges = resolveContourIntervals(worldContour, wStart, wEnd);
        if (ranges.length === 0) {
          continue;
        }
        const needsLongitudinalClearance =
          op.base.direction === "both" &&
          op.base.open &&
          isOpeningPassable(op.base);
        const cutPad = needsLongitudinalClearance
          ? op.wallStrokeWidth * 0.5
          : 0;

        if (ranges.length === 2 && worldContour.closed) {
          // Wrapped opening [hi..total] + [0..lo]: expand outward at hi-cutPad and lo+cutPad
          const [tail, head] = ranges;
          addWrappedInterval(
            contourHoles,
            tail[0] - cutPad,
            tail[1],
            worldContour.totalLength,
            true
          );
          addWrappedInterval(
            contourHoles,
            head[0],
            head[1] + cutPad,
            worldContour.totalLength,
            true
          );
        } else {
          for (const [a, b] of ranges) {
            addWrappedInterval(
              contourHoles,
              a - cutPad,
              b + cutPad,
              worldContour.totalLength,
              worldContour.closed
            );
          }
        }
      }

      const mergedHoles = mergeIntervals(contourHoles);
      if (mergedHoles.length === 0) {
        if (worldContour.closed) {
          worldPolylines.push(
            ...strokeClosedRingToPolygons(
              worldContour.points,
              strokeWidth,
              miterLimit
            )
          );
        } else {
          const ribbon = strokeOpenPolylineToRibbon(
            worldContour.points,
            strokeWidth,
            endCapStyle,
            endCapStyle,
            miterLimit
          );
          if (ribbon.length >= 3) {
            worldPolylines.push(ribbon);
          }
        }
        continue;
      }

      const solidRanges = complementIntervals(
        mergedHoles,
        worldContour.totalLength
      );
      if (solidRanges.length === 0) {
        continue;
      }

      // Join closed-contour solid pieces across seam 0 when both start and end are solid
      if (
        worldContour.closed &&
        solidRanges.length >= 2 &&
        solidRanges[0].start <= 1e-4 &&
        solidRanges[solidRanges.length - 1].end >=
          worldContour.totalLength - 1e-4
      ) {
        const tail = solidRanges.pop()!;
        const head = solidRanges.shift()!;
        const tailPts = extractLinearSubPolyline(
          worldContour,
          tail.start,
          tail.end
        );
        const headPts = extractLinearSubPolyline(
          worldContour,
          head.start,
          head.end
        );
        const combined = [...tailPts];
        for (let i = 0; i < headPts.length; i++) {
          const pt = headPts[i];
          const prev = combined[combined.length - 1];
          if (
            !prev ||
            Math.abs(prev.x - pt.x) > 1e-5 ||
            Math.abs(prev.y - pt.y) > 1e-5
          ) {
            combined.push(pt);
          }
        }
        const ribbon = strokeOpenPolylineToRibbon(
          combined,
          strokeWidth,
          "butt",
          "butt",
          miterLimit
        );
        if (ribbon.length >= 3) {
          worldPolylines.push(ribbon);
        }
      }

      for (const range of solidRanges) {
        const subPts = extractLinearSubPolyline(
          worldContour,
          range.start,
          range.end
        );
        if (subPts.length < 2) {
          continue;
        }
        const startCap =
          !worldContour.closed && range.start <= 1e-4 ? endCapStyle : "butt";
        const endCap =
          !worldContour.closed && range.end >= worldContour.totalLength - 1e-4
            ? endCapStyle
            : "butt";
        const ribbon = strokeOpenPolylineToRibbon(
          subPts,
          strokeWidth,
          startCap,
          endCap,
          miterLimit
        );
        if (ribbon.length >= 3) {
          worldPolylines.push(ribbon);
        }
      }
    }

    const localPolylines = worldPolylines.map((poly) =>
      transformPointArray(invTransform, poly)
    );
    return { localPolylines, worldPolylines };
  }

  static drawingToPolylines(
    drawing: Drawing,
    openings: readonly OpeningComponent[],
    shouldSubtract: (opening: Opening) => boolean
  ): { localPolylines: Vector2[][]; worldPolylines: Vector2[][] } {
    const baseContours = WallHelpers.computeBaseLocalContours(drawing);
    return WallHelpers.subtractOpeningsFromContours(
      drawing,
      baseContours,
      openings,
      shouldSubtract
    );
  }

  static computeDrawingWorldBounds(drawing: Drawing): AABB | null {
    const contours = WallHelpers.computeBaseLocalContours(drawing);
    if (contours.length === 0) {
      return null;
    }
    const transform = MathM.fromItem(drawing);
    let bounds: AABB | null = null;
    for (const c of contours) {
      const worldPts = transformPointArray(transform, c.points);
      bounds = mergeBounds(bounds, computePointsBounds(worldPts));
    }
    if (!bounds) {
      return null;
    }
    const strokePad =
      computeWorldStrokeWidth(transform, drawing.style.strokeWidth) / 2 + 20;
    return {
      minX: bounds.minX - strokePad,
      minY: bounds.minY - strokePad,
      maxX: bounds.maxX + strokePad,
      maxY: bounds.maxY + strokePad,
    };
  }
}
