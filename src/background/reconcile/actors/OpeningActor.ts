// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
import { Item, Math2, MathM, Vector2 } from "@owlbear-rodeo/sdk";
import { Actor } from "../Actor";
import { Reconciler } from "../Reconciler";
import { Drawing, isDrawing } from "../../../types/Drawing";
import {
  isOpeningPassable,
  Opening,
  sameContourMarkers,
} from "../../../types/Opening";
import { readOpenings } from "../../../types/Opening";
import { Contour2D, polylineToPathCommands } from "../../util/ContourGeometry";
import { PathHelpers } from "../../util/PathHelpers";
import {
  computeWorldStrokeWidth,
  transformPoint,
  transformPointArray,
} from "../../util/math";
import {
  AABB,
  canonicalizeUpNormal,
  computePointsBounds,
} from "../../util/Geometry";
import { OpeningComponent, WallHelpers } from "../../util/WallHelpers";

function fnv1aStep(hash: number, value: number): number {
  const scaled = Math.round(value * 1000) | 0;
  hash ^= scaled & 0xff;
  hash = Math.imul(hash, 16777619);
  hash ^= (scaled >> 8) & 0xff;
  hash = Math.imul(hash, 16777619);
  hash ^= (scaled >> 16) & 0xff;
  hash = Math.imul(hash, 16777619);
  hash ^= (scaled >> 24) & 0xff;
  return Math.imul(hash, 16777619);
}

const geometrySigCache = new WeakMap<Drawing, string>();

// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
export function getGeometrySignature(drawing: Drawing): string {
  const cached = geometrySigCache.get(drawing);
  if (cached !== undefined) {
    return cached;
  }

  const base = `${drawing.position.x},${drawing.position.y},${drawing.rotation},${drawing.scale.x},${drawing.scale.y},${drawing.style.strokeWidth}`;
  let sig = base;
  if ("width" in drawing && "height" in drawing) {
    sig = `${base}|${drawing.shapeType},${drawing.width},${drawing.height}`;
  } else if ("commands" in drawing) {
    let h = 2166136261;
    for (const cmd of drawing.commands) {
      for (const n of cmd) {
        h = fnv1aStep(h, n);
      }
      h = fnv1aStep(h, 0x7f7f);
    }
    sig = `${base}|cmds:${drawing.commands.length}:${(h >>> 0).toString(16)}`;
  } else if ("points" in drawing) {
    const closedFlag =
      drawing.style.fillOpacity > 0 || Boolean(drawing.style.closed) ? 1 : 0;
    let h = 2166136261;
    for (const p of drawing.points) {
      h = fnv1aStep(h, p.x);
      h = fnv1aStep(h, p.y);
    }
    sig = `${base}|pts:${drawing.points.length}:${drawing.style.tension}:${closedFlag}:${(h >>> 0).toString(16)}`;
  } else if ("startPosition" in drawing && "endPosition" in drawing) {
    sig = `${base}|line:${drawing.startPosition.x},${drawing.startPosition.y},${drawing.endPosition.x},${drawing.endPosition.y}`;
  }

  geometrySigCache.set(drawing, sig);
  return sig;
}

export function hashCommands(
  cmds: ReturnType<typeof polylineToPathCommands>
): string {
  let h = 2166136261;
  for (const cmd of cmds) {
    for (const n of cmd) {
      h = fnv1aStep(h, n);
    }
  }
  return `${cmds.length}:${(h >>> 0).toString(16)}`;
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

    let baseContours: Contour2D[] | null = null;
    const ensureContours = () => {
      if (!baseContours) {
        baseContours = WallHelpers.computeBaseLocalContours(parent);
      }
      return baseContours;
    };

    const nextComponents: OpeningComponent[] = [];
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

      const contours = ensureContours();
      const built =
        contours.length > 0
          ? this.buildOpeningComponent(parent, contours, nextOpening)
          : null;

      if (existing) {
        prevById.delete(nextOpening.id);
        if (existing.worldBounds) {
          this.dirtyBounds.push(existing.worldBounds);
        } else {
          this.allDirty = true;
        }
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

    for (const removed of prevById.values()) {
      if (removed.worldBounds) {
        this.dirtyBounds.push(removed.worldBounds);
      } else {
        this.allDirty = true;
      }
    }

    this.openings = nextComponents;
  }

  private buildOpenings(drawing: Drawing): OpeningComponent[] {
    const openings = readOpenings(drawing.metadata);
    if (openings.length === 0) {
      return [];
    }
    const contours = WallHelpers.computeBaseLocalContours(drawing);
    if (contours.length === 0) {
      return [];
    }
    const components: OpeningComponent[] = [];
    for (const opening of openings) {
      const comp = this.buildOpeningComponent(drawing, contours, opening);
      if (comp) {
        components.push(comp);
      }
    }
    return components;
  }

  private buildOpeningComponent(
    drawing: Drawing,
    contours: readonly Contour2D[],
    opening: Opening
  ): OpeningComponent | null {
    const localPolyline = PathHelpers.getPolylineBetween(
      contours,
      opening.start,
      opening.end
    );
    if (!localPolyline || localPolyline.length < 2) {
      return null;
    }

    const transform = MathM.fromItem(drawing);
    const worldPolyline = transformPointArray(transform, localPolyline);
    const centerInfo = PathHelpers.getPolylineCenterAndTangent(localPolyline);
    const localEndpoints = PathHelpers.getPolylineEndpoints(localPolyline);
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

    const rawBounds = computePointsBounds(worldPolyline);
    const pad = worldStrokeWidth * 0.5 + 20;
    const worldBounds: AABB | null = rawBounds
      ? {
          minX: rawBounds.minX - pad,
          minY: rawBounds.minY - pad,
          maxX: rawBounds.maxX + pad,
          maxY: rawBounds.maxY + pad,
        }
      : null;

    return {
      base: opening,
      wallId: drawing.id,
      localPolyline,
      worldPolyline,
      worldBounds,
      worldCenter,
      worldNormal,
      worldEndpoints,
      wallStrokeWidth: worldStrokeWidth,
    };
  }
}
