// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { Item, Math2, MathM, Vector2 } from "@owlbear-rodeo/sdk";
import { Path as SkPath } from "canvaskit-wasm";
import { Actor } from "../Actor";
import { Reconciler } from "../Reconciler";
import { Drawing, isDrawing } from "../../../types/Drawing";
import {
  isOpeningPassable,
  Opening,
  readOpenings,
} from "../../../types/Opening";
import { PathHelpers } from "../../util/PathHelpers";
import { computeWorldStrokeWidth, transformPoint } from "../../util/math";
import { AABB, canonicalizeUpNormal } from "../../util/Geometry";
import { OpeningComponent } from "../../util/WallHelpers";

// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
export function getGeometrySignature(drawing: Drawing): string {
  const base = `${drawing.position.x},${drawing.position.y},${drawing.rotation},${drawing.scale.x},${drawing.scale.y},${drawing.style.strokeWidth}`;
  if ("width" in drawing && "height" in drawing) {
    return `${base}|${drawing.shapeType},${drawing.width},${drawing.height}`;
  }
  if ("commands" in drawing) {
    return `${base}|cmds:${drawing.commands.length}:${JSON.stringify(drawing.commands)}`;
  }
  if ("points" in drawing) {
    const closedFlag =
      drawing.style.fillOpacity > 0 || Boolean(drawing.style.closed) ? 1 : 0;
    const pts = drawing.points.map((p) => `${p.x},${p.y}`).join(";");
    return `${base}|pts:${drawing.points.length}:${drawing.style.tension}:${closedFlag}:${pts}`;
  }
  if ("startPosition" in drawing && "endPosition" in drawing) {
    return `${base}|line:${drawing.startPosition.x},${drawing.startPosition.y},${drawing.endPosition.x},${drawing.endPosition.y}`;
  }
  return base;
}

function sameContourMarkers(a: Opening, b: Opening): boolean {
  return (
    a.start.index === b.start.index &&
    a.start.distance === b.start.distance &&
    a.end.index === b.end.index &&
    a.end.distance === b.end.distance
  );
}

export class OpeningActor extends Actor {
  openings: OpeningComponent[] = [];
  private geometrySignature = "";
  private dirtyBounds: AABB[] = [];
  private allDirty = false;

  constructor(reconciler: Reconciler, parent: Item) {
    super(reconciler);
    if (isDrawing(parent)) {
      this.geometrySignature = getGeometrySignature(parent);
      this.openings = this.buildOpenings(parent);
      for (const op of this.openings) {
        if (op.worldBounds) {
          this.dirtyBounds.push(op.worldBounds);
        } else {
          this.allDirty = true;
        }
      }
    }
  }

  consumeDirty(): { bounds: AABB[]; all: boolean } {
    const result = { bounds: this.dirtyBounds, all: this.allDirty };
    this.dirtyBounds = [];
    this.allDirty = false;
    return result;
  }

  delete(): void {
    for (const op of this.openings) {
      if (op.worldBounds) {
        this.dirtyBounds.push(op.worldBounds);
      } else {
        this.allDirty = true;
      }
      op.skPath.delete();
    }
  }

  update(parent: Item): void {
    if (!isDrawing(parent)) {
      return;
    }

    const nextSignature = getGeometrySignature(parent);
    const geometryChanged = nextSignature !== this.geometrySignature;
    this.geometrySignature = nextSignature;

    const nextOpenings = readOpenings(parent.metadata);
    const prevById = new Map<string, OpeningComponent>();
    for (const comp of this.openings) {
      prevById.set(comp.base.id, comp);
    }

    let drawingSkPath: SkPath | null = null;
    const ensureDrawingSkPath = () => {
      if (!drawingSkPath) {
        drawingSkPath = PathHelpers.drawingToSkPath(
          parent,
          this.reconciler.CanvasKit
        );
      }
      return drawingSkPath;
    };

    const nextComponents: OpeningComponent[] = [];
    try {
      for (const nextOpening of nextOpenings) {
        const existing = prevById.get(nextOpening.id);
        if (
          existing &&
          !geometryChanged &&
          sameContourMarkers(existing.base, nextOpening)
        ) {
          prevById.delete(nextOpening.id);
          const blockingChanged =
            existing.base.open !== nextOpening.open ||
            existing.base.direction !== nextOpening.direction ||
            isOpeningPassable(existing.base) !== isOpeningPassable(nextOpening);
          existing.base = nextOpening;
          nextComponents.push(existing);
          if (blockingChanged) {
            if (existing.worldBounds) {
              this.dirtyBounds.push(existing.worldBounds);
            } else {
              this.allDirty = true;
            }
          }
          continue;
        }

        const baseSkPath = ensureDrawingSkPath();
        const built = baseSkPath
          ? this.buildOpeningComponent(parent, baseSkPath, nextOpening)
          : null;

        if (existing) {
          prevById.delete(nextOpening.id);
          if (existing.worldBounds) {
            this.dirtyBounds.push(existing.worldBounds);
          } else {
            this.allDirty = true;
          }
          existing.skPath.delete();
        }

        if (built) {
          nextComponents.push(built);
          if (built.worldBounds) {
            this.dirtyBounds.push(built.worldBounds);
          } else {
            this.allDirty = true;
          }
        }
      }

      // Clean up removed openings and mark their old bounds dirty
      for (const removed of prevById.values()) {
        if (removed.worldBounds) {
          this.dirtyBounds.push(removed.worldBounds);
        } else {
          this.allDirty = true;
        }
        removed.skPath.delete();
      }

      this.openings = nextComponents;
    } finally {
      if (drawingSkPath) {
        (drawingSkPath as SkPath).delete();
      }
    }
  }

  private buildOpenings(drawing: Drawing): OpeningComponent[] {
    const openings = readOpenings(drawing.metadata);
    if (openings.length === 0) {
      return [];
    }
    const baseSkPath = PathHelpers.drawingToSkPath(
      drawing,
      this.reconciler.CanvasKit
    );
    if (!baseSkPath) {
      return [];
    }

    const components: OpeningComponent[] = [];
    try {
      for (const opening of openings) {
        const comp = this.buildOpeningComponent(drawing, baseSkPath, opening);
        if (comp) {
          components.push(comp);
        }
      }
    } finally {
      baseSkPath.delete();
    }
    return components;
  }

  private buildOpeningComponent(
    drawing: Drawing,
    drawingSkPath: SkPath,
    opening: Opening
  ): OpeningComponent | null {
    const segment = PathHelpers.getSkPathBetween(
      this.reconciler.CanvasKit,
      drawingSkPath,
      opening.start,
      opening.end
    );
    if (!segment) {
      return null;
    }

    const transform = MathM.fromItem(drawing);
    const centerInfo = PathHelpers.getSkPathCenterAndTangent(
      this.reconciler.CanvasKit,
      segment
    );
    const localEndpoints = PathHelpers.getSkPathEndpoints(
      this.reconciler.CanvasKit,
      segment
    );
    const worldEndpoints: [Vector2, Vector2] | null = localEndpoints
      ? [
          transformPoint(transform, localEndpoints[0]),
          transformPoint(transform, localEndpoints[1]),
        ]
      : null;

    let worldCenter: Vector2 | null = null;
    let worldNormal: Vector2 | null = null;
    let localNormal: Vector2 | undefined;
    if (centerInfo) {
      localNormal = { x: -centerInfo.tangent.y, y: centerInfo.tangent.x };
      worldCenter = transformPoint(transform, centerInfo.center);
      const localPlusTangent = Math2.add(centerInfo.center, centerInfo.tangent);
      const worldPlusTangent = transformPoint(transform, localPlusTangent);
      const tx = worldPlusTangent.x - worldCenter.x;
      const ty = worldPlusTangent.y - worldCenter.y;
      const len = Math.hypot(tx, ty);
      if (len > 1e-6) {
        worldNormal = canonicalizeUpNormal({ x: -ty / len, y: tx / len });
      } else {
        worldNormal = { x: 0, y: -1 };
      }
    }

    const worldStrokeWidth = computeWorldStrokeWidth(
      transform,
      drawing.style.strokeWidth,
      localNormal
    );

    segment.stroke({
      width: drawing.style.strokeWidth + 20,
    });
    segment.transform(...transform);
    const rawBounds = segment.getBounds();
    const worldBounds: AABB = {
      minX: rawBounds[0],
      minY: rawBounds[1],
      maxX: rawBounds[2],
      maxY: rawBounds[3],
    };

    return {
      base: opening,
      wallId: drawing.id,
      skPath: segment,
      worldBounds,
      worldCenter,
      worldNormal,
      worldEndpoints,
      wallStrokeWidth: worldStrokeWidth,
    };
  }
}
