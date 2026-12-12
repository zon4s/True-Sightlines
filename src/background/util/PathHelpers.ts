// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { CanvasKit, Path as SkPath } from "canvaskit-wasm";
import simplify from "simplify-js";
import { RegularPolygon } from "./RegularPolygon";
import { CardinalSpline } from "./CardinalSpline";
import {
  Command,
  Math2,
  PathCommand,
  Shape,
  Vector2,
  Curve,
  Line,
  Path,
  isShape,
  isCurve,
  isPath,
  isLine,
} from "@owlbear-rodeo/sdk";
import { Drawing } from "../../types/Drawing";
import { ContourMarker } from "../../types/Opening";

export type { ContourMarker };

export interface PathIntersection {
  point: Vector2;
  distance: number;
  contour: ContourMarker;
}

export class PathHelpers {
  static skPathToPathCommands(skPath: SkPath): PathCommand[] {
    const out: PathCommand[] = [];
    const cmds = skPath.toCmds();

    let current: PathCommand | null = null;
    for (const c of cmds) {
      if (!current) {
        current = [c];
      } else {
        current.push(c);
      }

      const maxLen = PathHelpers.getCommandLength(current[0]);
      if (current.length >= maxLen) {
        out.push(current);
        current = null;
      }
    }

    return out;
  }

  static getCommandLength(command: Command): number {
    if (command === Command.CLOSE) {
      return 1;
    } else if (command === Command.MOVE) {
      return 3;
    } else if (command === Command.LINE) {
      return 3;
    } else if (command === Command.QUAD) {
      return 5;
    } else if (command === Command.CUBIC) {
      return 7;
    } else if (command === Command.CONIC) {
      return 6;
    }
    return 0;
  }

  static getCommandPoint(command: PathCommand): Vector2 {
    const verb = command[0];
    switch (verb) {
      case Command.MOVE:
      case Command.LINE:
        return { x: command[1], y: command[2] };
      case Command.QUAD:
      case Command.CONIC:
        return { x: command[3], y: command[4] };
      case Command.CUBIC:
        return { x: command[5], y: command[6] };
      default:
        return { x: 0, y: 0 };
    }
  }

  static samplePathCommands(
    CanvasKit: CanvasKit,
    commands: PathCommand[],
    distance: number
  ): Vector2[] {
    const skPath = CanvasKit.Path.MakeFromCmds(commands.flat());
    if (!skPath) {
      return [];
    }
    const points: Vector2[] = [];
    const iter = new CanvasKit.ContourMeasureIter(skPath, false, 1);
    try {
      let measure = iter.next();
      while (measure !== null) {
        try {
          const pathLength = measure.length();
          if (pathLength <= 0) {
            continue;
          }
          const numSamples = Math.max(1, Math.ceil(pathLength / distance));
          for (let sample = 0; sample <= numSamples; sample++) {
            const sampleDistance = Math.min(sample * distance, pathLength);
            const [x, y] = measure.getPosTan(sampleDistance);
            points.push({ x, y });
          }
        } finally {
          measure.delete();
        }
        measure = iter.next();
      }
    } finally {
      iter.delete();
      skPath.delete();
    }
    return simplify(points);
  }

  static commandsToPolylines(
    CanvasKit: CanvasKit,
    commands: PathCommand[],
    sampleDistance: number
  ): Vector2[][] {
    const contours: Vector2[][] = [];
    let points: Vector2[] = [];
    let contourStartIndex = 0;
    for (let index = 0; index < commands.length; index++) {
      const command = commands[index];
      const verb = command[0];

      const prevIndex = Math.max(index - 1, contourStartIndex);
      const prevCommand = commands[prevIndex];
      const startCommand = commands[contourStartIndex];

      switch (verb) {
        case Command.MOVE:
        case Command.LINE:
          points.push(PathHelpers.getCommandPoint(command));
          break;
        case Command.QUAD:
        case Command.CONIC:
        case Command.CUBIC:
          if (prevCommand) {
            const prevAnchorPoint = PathHelpers.getCommandPoint(prevCommand);
            const subCommands: PathCommand[] = [
              [Command.MOVE, prevAnchorPoint.x, prevAnchorPoint.y],
              [...command],
            ];
            const samples = PathHelpers.samplePathCommands(
              CanvasKit,
              subCommands,
              sampleDistance
            );
            points.push(...samples);
          }
          break;
        case Command.CLOSE:
          if (startCommand) {
            points.push(PathHelpers.getCommandPoint(startCommand));
          }
          contours.push(points);
          points = [];
          contourStartIndex = index + 1;
          break;
      }
    }

    if (points.length > 0) {
      contours.push(points);
    }

    return contours.map((contour) => simplify(contour));
  }

  // Finds the closest point and contour distance on a CanvasKit path
  static getSkPathIntersection(
    CanvasKit: CanvasKit,
    skPath: SkPath,
    point: Vector2
  ): PathIntersection {
    const iter = new CanvasKit.ContourMeasureIter(skPath, false, 1);
    let bestDistance = Infinity;
    let best: Float32Array = new Float32Array([0, 0, 0, 0]);
    let bestLength = 0;
    let bestContour = 0;

    try {
      let measure = iter.next();
      let i = 0;
      while (measure !== null) {
        try {
          const pathLength = measure.length();
          let precision = 8;
          let bestContourLength = 0;
          let isClose = false;

          for (
            let scanLength = 0;
            scanLength <= pathLength;
            scanLength += precision
          ) {
            const scan = measure.getPosTan(scanLength);
            const scanDistance = Math2.distance(
              { x: scan[0], y: scan[1] },
              point
            );
            if (scanDistance < bestDistance) {
              best = scan;
              bestContourLength = scanLength;
              bestDistance = scanDistance;
              bestLength = scanLength;
              bestContour = i;
              isClose = true;
            }
          }
          if (pathLength > 0) {
            const tail = measure.getPosTan(pathLength);
            const tailDistance = Math2.distance(
              { x: tail[0], y: tail[1] },
              point
            );
            if (tailDistance < bestDistance) {
              best = tail;
              bestContourLength = pathLength;
              bestDistance = tailDistance;
              bestLength = pathLength;
              bestContour = i;
              isClose = true;
            }
          }

          if (isClose) {
            precision /= 2;
            while (precision > 0.5) {
              const beforeLength = bestContourLength - precision;
              const afterLength = bestContourLength + precision;
              let improved = false;
              if (beforeLength >= 0) {
                const before = measure.getPosTan(beforeLength);
                const beforeDistance = Math2.distance(
                  { x: before[0], y: before[1] },
                  point
                );
                if (beforeDistance < bestDistance) {
                  best = before;
                  bestContourLength = beforeLength;
                  bestDistance = beforeDistance;
                  bestLength = beforeLength;
                  bestContour = i;
                  improved = true;
                }
              }
              if (!improved && afterLength <= pathLength) {
                const after = measure.getPosTan(afterLength);
                const afterDistance = Math2.distance(
                  { x: after[0], y: after[1] },
                  point
                );
                if (afterDistance < bestDistance) {
                  best = after;
                  bestContourLength = afterLength;
                  bestDistance = afterDistance;
                  bestLength = afterLength;
                  bestContour = i;
                  improved = true;
                }
              }
              if (!improved) {
                precision /= 2;
              }
            }
          }
        } finally {
          measure.delete();
        }

        i++;
        measure = iter.next();
      }
    } finally {
      iter.delete();
    }

    return {
      point: { x: best[0], y: best[1] },
      distance: bestDistance,
      contour: {
        distance: bestLength,
        index: bestContour,
      },
    };
  }

  static getSkPathBetween(
    CanvasKit: CanvasKit,
    skPath: SkPath,
    start: ContourMarker,
    end: ContourMarker
  ): SkPath | null {
    if (start.index !== end.index) {
      return null;
    }
    const iter = new CanvasKit.ContourMeasureIter(skPath, false, 1);
    try {
      let measure = iter.next();
      let i = 0;
      while (measure !== null) {
        if (i !== start.index) {
          measure.delete();
          measure = iter.next();
          i++;
        } else {
          try {
            return measure.getSegment(
              Math.min(start.distance, end.distance),
              Math.max(start.distance, end.distance),
              true
            );
          } finally {
            measure.delete();
          }
        }
      }
    } finally {
      iter.delete();
    }
    return null;
  }

  static getCommandsBetween(
    CanvasKit: CanvasKit,
    skPath: SkPath,
    start: ContourMarker,
    end: ContourMarker
  ): PathCommand[] | null {
    const segment = PathHelpers.getSkPathBetween(CanvasKit, skPath, start, end);
    if (!segment) {
      return null;
    }
    try {
      return PathHelpers.skPathToPathCommands(segment);
    } finally {
      segment.delete();
    }
  }

  static getSkPathCenterAndTangent(
    CanvasKit: CanvasKit,
    skPath: SkPath,
    percentDistance = 0.5,
    contour = 0
  ): { center: Vector2; tangent: Vector2 } | null {
    const iter = new CanvasKit.ContourMeasureIter(skPath, false, 1);
    try {
      let measure = iter.next();
      let i = 0;
      while (measure !== null) {
        if (i !== contour) {
          measure.delete();
          measure = iter.next();
          i++;
        } else {
          try {
            const mid = measure.length() * percentDistance;
            const [x, y, tx, ty] = measure.getPosTan(mid);
            return {
              center: { x, y },
              tangent: { x: tx, y: ty },
            };
          } finally {
            measure.delete();
          }
        }
      }
    } finally {
      iter.delete();
    }
    return null;
  }

  static getSkPathEndpoints(
    CanvasKit: CanvasKit,
    skPath: SkPath,
    contour = 0
  ): [Vector2, Vector2] | null {
    const iter = new CanvasKit.ContourMeasureIter(skPath, false, 1);
    try {
      let measure = iter.next();
      let i = 0;
      while (measure !== null) {
        if (i !== contour) {
          measure.delete();
          measure = iter.next();
          i++;
        } else {
          try {
            const len = measure.length();
            if (len < 1e-4) {
              return null;
            }
            const start = measure.getPosTan(0);
            const end = measure.getPosTan(len);
            return [
              { x: start[0], y: start[1] },
              { x: end[0], y: end[1] },
            ];
          } finally {
            measure.delete();
          }
        }
      }
    } finally {
      iter.delete();
    }
    return null;
  }

  static shapeToSkPath(
    CanvasKit: CanvasKit,
    shape: Shape,
    out?: SkPath
  ): SkPath | null {
    const skPath = out ?? new CanvasKit.Path();
    if (shape.shapeType === "RECTANGLE") {
      skPath.addRect(CanvasKit.XYWHRect(0, 0, shape.width, shape.height));
    } else if (shape.shapeType === "CIRCLE") {
      skPath.addOval(
        CanvasKit.XYWHRect(
          -shape.width / 2,
          -shape.height / 2,
          shape.width,
          shape.height
        )
      );
    } else if (shape.shapeType === "TRIANGLE") {
      skPath.moveTo(0, 0);
      skPath.lineTo(shape.width / 2, shape.height);
      skPath.lineTo(-shape.width / 2, shape.height);
      skPath.close();
    } else if (shape.shapeType === "HEXAGON") {
      const radius = Math.min(shape.width, shape.height) / 2;
      RegularPolygon.addToSkPath(skPath, radius, 6);
    } else {
      if (!out) {
        skPath.delete();
      }
      return null;
    }
    return skPath;
  }

  static pathToSkPath(CanvasKit: CanvasKit, path: Path) {
    const skPath = CanvasKit.Path.MakeFromCmds(path.commands.flat());
    const fillType =
      path.fillRule === "nonzero"
        ? CanvasKit.FillType.Winding
        : CanvasKit.FillType.EvenOdd;
    skPath?.setFillType(fillType);
    return skPath;
  }

  static curveToSkPath(CanvasKit: CanvasKit, curveData: Curve, out?: SkPath) {
    const skPath = out ?? new CanvasKit.Path();
    const tension = curveData.style.tension;
    const closed =
      curveData.style.fillOpacity > 0 || Boolean(curveData.style.closed);
    CardinalSpline.addToSkPath(skPath, curveData.points, tension, closed);
    return skPath;
  }

  static lineToSkPath(CanvasKit: CanvasKit, line: Line, out?: SkPath) {
    const path = out ?? new CanvasKit.Path();
    path.moveTo(line.startPosition.x, line.startPosition.y);
    path.lineTo(line.endPosition.x, line.endPosition.y);
    return path;
  }

  static drawingToSkPath(
    drawing: Drawing,
    CanvasKit: CanvasKit
  ): SkPath | null {
    if (isShape(drawing)) {
      return PathHelpers.shapeToSkPath(CanvasKit, drawing);
    } else if (isCurve(drawing)) {
      return PathHelpers.curveToSkPath(CanvasKit, drawing);
    } else if (isPath(drawing)) {
      return PathHelpers.pathToSkPath(CanvasKit, drawing);
    } else if (isLine(drawing)) {
      return PathHelpers.lineToSkPath(CanvasKit, drawing);
    }
    return null;
  }
}
