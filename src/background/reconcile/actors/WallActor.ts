// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import {
  buildWall,
  isWall,
  Item,
  MathM,
  Vector2,
  Wall,
} from "@owlbear-rodeo/sdk";
import { Actor } from "../Actor";
import { Reconciler } from "../Reconciler";
import { Drawing, isDrawing } from "../../../types/Drawing";
import { isOpeningPassable, Opening } from "../../../types/Opening";
import { transformPoint } from "../../util/math";
import { OpeningComponent, WallHelpers } from "../../util/WallHelpers";
import {
  AABB,
  extendSegment,
  getAllowedDirectionVector,
  polylinesToSegments,
  segmentBounds,
  Segment2D,
} from "../../util/Geometry";
import { OpeningReactor } from "../reactors/OpeningReactor";
import { getGeometrySignature } from "./OpeningActor";

// Subtract open portals and all persistent one-way portals so open/close flips doubleSided atomically without flash.
const shouldSubtractOpening = (opening: Opening) =>
  opening.open || opening.direction !== "both";

export interface OneWayWallHandle {
  wallId: string;
  center: Vector2;
  allowedDir: Vector2;
  passable: boolean;
  blocking: boolean;
}

interface WallSpec {
  points: Vector2[];
  blocking: boolean;
}

interface PortalWallRecord {
  wallId: string;
  pointsKey: string;
  doubleSided: boolean;
  blocking: boolean;
  transformKey: string;
}

interface OneWayWallSpec {
  openingId: string;
  points: Vector2[];
  pointsKey: string;
  doubleSided: boolean;
  blocking: boolean;
  center: Vector2;
  allowedDir: Vector2;
  passable: boolean;
}

// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
export function orientOneWayEndpoints(
  endpoints: [Vector2, Vector2],
  allowedDir: Vector2
): [Vector2, Vector2] {
  const [a, b] = endpoints;
  const ex = b.x - a.x;
  const ey = b.y - a.y;
  // In OBR doubleSided(false), left-hand normal (-ey, ex) aligns with the visible/passable direction.
  const passX = -ey;
  const passY = ex;
  if (passX * allowedDir.x + passY * allowedDir.y < 0) {
    return [b, a];
  }
  return [a, b];
}

function getSubtractionSignature(
  baseSignature: string,
  ownOpenings: OpeningComponent[]
): string {
  const parts: string[] = [baseSignature];
  for (const op of ownOpenings) {
    if (!shouldSubtractOpening(op.base)) {
      continue;
    }
    parts.push(
      `${op.base.id}:${op.base.start.index}:${op.base.start.distance}:${op.base.end.index}:${op.base.end.distance}`
    );
  }
  return parts.join("|");
}

function getTransformKey(drawing: Drawing): string {
  return `${drawing.position.x},${drawing.position.y},${drawing.rotation},${drawing.scale.x},${drawing.scale.y}`;
}

export class WallActor extends Actor {
  private walls: string[] = [];
  private portalWalls: Map<string, PortalWallRecord> = new Map();
  private openingReactor: OpeningReactor;
  private cachedBaseSignature = "";
  private cachedBaseLocalPolylines: Vector2[][] = [];
  private cachedSubtractionSignature = "";
  private cachedDoubleSidedSpecs: WallSpec[] = [];
  private cachedSolidWallSegments: Segment2D[] = [];
  private cachedSolidWallPolylines: Vector2[][] = [];

  worldBounds: AABB | null = null;
  visionSegments: Segment2D[] = [];
  movementSegments: Segment2D[] = [];
  solidWallSegments: Segment2D[] = [];
  solidWallPolylines: Vector2[][] = [];
  oneWayHandles: OneWayWallHandle[] = [];

  constructor(reconciler: Reconciler, parent: Item) {
    super(reconciler);
    const openingReactor = reconciler.find(OpeningReactor);
    if (!openingReactor) {
      throw Error("Unable to create WallActor: OpeningReactor must exist");
    }
    this.openingReactor = openingReactor;
    if (isDrawing(parent)) {
      this.worldBounds = WallHelpers.computeDrawingWorldBounds(
        parent,
        this.reconciler.CanvasKit
      );
      const { doubleSided, portalItems, portalSpecs } =
        this.buildWallsAndSegments(parent);
      this.walls = doubleSided.map((item) => item.id);
      this.oneWayHandles = this.buildOneWayHandles(portalSpecs);
      const allWalls = [...doubleSided, ...portalItems];
      if (allWalls.length > 0) {
        this.reconciler.patcher.addItems(...allWalls);
      }
    }
  }

  delete(): void {
    this.oneWayHandles = [];
    const portalIds = [...this.portalWalls.values()].map((rec) => rec.wallId);
    this.portalWalls.clear();
    const allIds = [...this.walls, ...portalIds];
    if (allIds.length > 0) {
      this.reconciler.patcher.deleteItems(...allIds);
    }
  }

  update(parent: Item): void {
    if (!isDrawing(parent)) {
      return;
    }

    const nextBaseSig = getGeometrySignature(parent);
    if (nextBaseSig !== this.cachedBaseSignature || !this.worldBounds) {
      this.worldBounds = WallHelpers.computeDrawingWorldBounds(
        parent,
        this.reconciler.CanvasKit
      );
    }

    const {
      doubleSidedSpecs,
      portalSpecs,
      visionSegments,
      movementSegments,
      solidWallSegments,
      solidWallPolylines,
      solidWallsDirty,
    } = this.computeGeometry(parent, nextBaseSig);

    this.visionSegments = visionSegments;
    this.movementSegments = movementSegments;
    this.solidWallSegments = solidWallSegments;
    this.solidWallPolylines = solidWallPolylines;

    if (solidWallsDirty) {
      this.syncWallGroup(parent, this.walls, doubleSidedSpecs, true);
    }
    this.syncPortalWalls(parent, portalSpecs);
    this.oneWayHandles = this.buildOneWayHandles(portalSpecs);
  }

  private buildOneWayHandles(specs: OneWayWallSpec[]): OneWayWallHandle[] {
    const handles: OneWayWallHandle[] = [];
    for (const spec of specs) {
      if (spec.doubleSided) {
        continue;
      }
      const record = this.portalWalls.get(spec.openingId);
      if (!record) {
        continue;
      }
      handles.push({
        wallId: record.wallId,
        center: spec.center,
        allowedDir: spec.allowedDir,
        passable: spec.passable,
        blocking: record.blocking,
      });
    }
    return handles;
  }

  // Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
  private syncPortalWalls(parent: Drawing, specs: OneWayWallSpec[]): void {
    const nextIds = new Set(specs.map((s) => s.openingId));
    const toDelete: string[] = [];
    for (const [openingId, rec] of this.portalWalls.entries()) {
      if (!nextIds.has(openingId)) {
        toDelete.push(rec.wallId);
        this.portalWalls.delete(openingId);
      }
    }
    if (toDelete.length > 0) {
      this.reconciler.patcher.deleteItems(...toDelete);
    }

    const transformKey = getTransformKey(parent);
    for (const spec of specs) {
      const existing = this.portalWalls.get(spec.openingId);
      if (!existing) {
        const wall = this.polylineToWall(
          parent,
          spec.points,
          spec.doubleSided,
          spec.blocking
        );
        this.portalWalls.set(spec.openingId, {
          wallId: wall.id,
          pointsKey: spec.pointsKey,
          doubleSided: spec.doubleSided,
          blocking: spec.blocking,
          transformKey,
        });
        this.reconciler.patcher.addItems(wall);
        continue;
      }

      const changed =
        existing.pointsKey !== spec.pointsKey ||
        existing.doubleSided !== spec.doubleSided ||
        existing.blocking !== spec.blocking ||
        existing.transformKey !== transformKey;
      if (!changed) {
        continue;
      }

      existing.pointsKey = spec.pointsKey;
      existing.doubleSided = spec.doubleSided;
      existing.blocking = spec.blocking;
      existing.transformKey = transformKey;

      this.reconciler.patcher.updateItems([
        existing.wallId,
        (item) => {
          if (isWall(item)) {
            item.points = spec.points;
            item.position = parent.position;
            item.rotation = parent.rotation;
            item.scale = parent.scale;
            item.doubleSided = spec.doubleSided;
            item.blocking = spec.blocking;
          }
        },
      ]);
    }
  }

  private syncWallGroup(
    parent: Drawing,
    idList: string[],
    specs: WallSpec[],
    doubleSided: boolean
  ): void {
    const existingCount = Math.min(idList.length, specs.length);

    if (idList.length < specs.length) {
      for (let i = idList.length; i < specs.length; i++) {
        const wall = this.polylineToWall(
          parent,
          specs[i].points,
          doubleSided,
          specs[i].blocking
        );
        idList.push(wall.id);
        this.reconciler.patcher.addItems(wall);
      }
    } else if (idList.length > specs.length) {
      const numRemoved = idList.length - specs.length;
      const toDelete = idList.splice(idList.length - numRemoved, numRemoved);
      this.reconciler.patcher.deleteItems(...toDelete);
    }

    for (let i = 0; i < existingCount; i++) {
      const wallId = idList[i];
      const spec = specs[i];
      this.reconciler.patcher.updateItems([
        wallId,
        (item) => {
          if (isWall(item)) {
            item.points = spec.points;
            item.position = parent.position;
            item.rotation = parent.rotation;
            item.scale = parent.scale;
            item.doubleSided = doubleSided;
            item.blocking = spec.blocking;
          }
        },
      ]);
    }
  }

  // Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
  private computeGeometry(
    drawing: Drawing,
    baseSig: string
  ): {
    doubleSidedSpecs: WallSpec[];
    portalSpecs: OneWayWallSpec[];
    visionSegments: Segment2D[];
    movementSegments: Segment2D[];
    solidWallSegments: Segment2D[];
    solidWallPolylines: Vector2[][];
    solidWallsDirty: boolean;
  } {
    const ownOpenings = this.openingReactor
      .getOpenings()
      .filter((op) => op.wallId === drawing.id);

    if (baseSig !== this.cachedBaseSignature) {
      this.cachedBaseSignature = baseSig;
      this.cachedBaseLocalPolylines = WallHelpers.computeBaseLocalPolylines(
        drawing,
        this.reconciler.CanvasKit
      );
    }

    const subSig = getSubtractionSignature(baseSig, ownOpenings);
    const solidWallsDirty = subSig !== this.cachedSubtractionSignature;
    if (solidWallsDirty) {
      this.cachedSubtractionSignature = subSig;
      const vision = WallHelpers.subtractOpeningsFromPolylines(
        drawing,
        this.cachedBaseLocalPolylines,
        this.worldBounds,
        this.reconciler.CanvasKit,
        ownOpenings,
        shouldSubtractOpening
      );
      this.cachedDoubleSidedSpecs = vision.localPolylines.map((points) => ({
        points,
        blocking: true,
      }));
      this.cachedSolidWallPolylines = vision.worldPolylines;
      this.cachedSolidWallSegments = polylinesToSegments(
        vision.worldPolylines,
        true
      );
    }

    const solidWallSegments = this.cachedSolidWallSegments;
    const visionSegments = [...solidWallSegments];
    const movementSegments: Segment2D[] = [];
    const portalSpecs: OneWayWallSpec[] = [];
    const drawingTransform = MathM.fromItem(drawing);
    const invDrawingTransform = MathM.inverse(drawingTransform);

    for (const op of ownOpenings) {
      if (!op.worldEndpoints) {
        continue;
      }

      if (op.base.direction === "both") {
        // Two-way open windows with blocked passage need explicit movement blocking.
        if (op.base.open && !isOpeningPassable(op.base)) {
          const seamPad = Math.max(12, op.wallStrokeWidth * 0.5 + 8);
          const [ea, eb] = extendSegment(
            op.worldEndpoints[0],
            op.worldEndpoints[1],
            seamPad
          );
          movementSegments.push({
            a: ea,
            b: eb,
            bounds: segmentBounds(ea, eb),
          });
        }
        continue;
      }

      if (!op.worldNormal || !op.worldCenter) {
        continue;
      }
      const allowedDir = getAllowedDirectionVector(
        op.worldNormal,
        op.base.direction
      );
      if (!allowedDir) {
        continue;
      }

      const [rawA, rawB] = orientOneWayEndpoints(op.worldEndpoints, allowedDir);
      const seamPad = Math.max(12, op.wallStrokeWidth * 0.5 + 10);
      const [ea, eb] = extendSegment(rawA, rawB, seamPad);
      const localA = transformPoint(invDrawingTransform, ea);
      const localB = transformPoint(invDrawingTransform, eb);
      const passable = isOpeningPassable(op.base);
      const isClosed = !op.base.open;

      if (isClosed) {
        // Keep the portal wall item mounted and flip doubleSided to true so closing never flashes open.
        const closedSeg: Segment2D = {
          a: ea,
          b: eb,
          bounds: segmentBounds(ea, eb),
        };
        visionSegments.push(closedSeg);
        movementSegments.push(closedSeg);
      } else {
        visionSegments.push({
          a: ea,
          b: eb,
          bounds: segmentBounds(ea, eb),
          allowedDir,
        });
        movementSegments.push({
          a: ea,
          b: eb,
          bounds: segmentBounds(ea, eb),
          allowedDir: passable ? allowedDir : undefined,
        });
      }

      portalSpecs.push({
        openingId: op.base.id,
        points: [localA, localB],
        pointsKey: `${localA.x},${localA.y},${localB.x},${localB.y}`,
        doubleSided: isClosed,
        blocking:
          isClosed || !passable || this.reconciler.getRole() === "PLAYER",
        center: op.worldCenter,
        allowedDir,
        passable,
      });
    }

    return {
      doubleSidedSpecs: this.cachedDoubleSidedSpecs,
      portalSpecs,
      visionSegments,
      movementSegments,
      solidWallSegments,
      solidWallPolylines: this.cachedSolidWallPolylines,
      solidWallsDirty,
    };
  }

  private buildWallsAndSegments(drawing: Drawing): {
    doubleSided: Wall[];
    portalItems: Wall[];
    portalSpecs: OneWayWallSpec[];
  } {
    const baseSig = getGeometrySignature(drawing);
    const {
      doubleSidedSpecs,
      portalSpecs,
      visionSegments,
      movementSegments,
      solidWallSegments,
      solidWallPolylines,
    } = this.computeGeometry(drawing, baseSig);

    this.visionSegments = visionSegments;
    this.movementSegments = movementSegments;
    this.solidWallSegments = solidWallSegments;
    this.solidWallPolylines = solidWallPolylines;

    const transformKey = getTransformKey(drawing);
    const portalItems: Wall[] = [];
    for (const spec of portalSpecs) {
      const wall = this.polylineToWall(
        drawing,
        spec.points,
        spec.doubleSided,
        spec.blocking
      );
      this.portalWalls.set(spec.openingId, {
        wallId: wall.id,
        pointsKey: spec.pointsKey,
        doubleSided: spec.doubleSided,
        blocking: spec.blocking,
        transformKey,
      });
      portalItems.push(wall);
    }

    return {
      doubleSided: doubleSidedSpecs.map((spec) =>
        this.polylineToWall(drawing, spec.points, true, spec.blocking)
      ),
      portalItems,
      portalSpecs,
    };
  }

  private polylineToWall(
    drawing: Drawing,
    polyline: Vector2[],
    doubleSided: boolean,
    blocking: boolean
  ): Wall {
    return buildWall()
      .points(polyline)
      .doubleSided(doubleSided)
      .blocking(blocking)
      .attachedTo(drawing.id)
      .position(drawing.position)
      .rotation(drawing.rotation)
      .scale(drawing.scale)
      .disableAttachmentBehavior(["VISIBLE", "COPY"])
      .build();
  }
}
