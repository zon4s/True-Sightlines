// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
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
import { Contour2D } from "../../util/ContourGeometry";
import { transformPoint, transformPointArray } from "../../util/math";
import { OpeningComponent, WallHelpers } from "../../util/WallHelpers";
import {
  AABB,
  extendPolyline,
  extractWallCornerWaypoints,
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
  baseNormal?: Vector2;
  localPoints: Vector2[];
  passable: boolean;
  blocking: boolean;
  dynamicTwoWaySightBarrier?: boolean;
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
  baseNormal?: Vector2;
  passable: boolean;
  dynamicTwoWaySightBarrier?: boolean;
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

// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
export function orientOneWayPolyline(
  points: readonly Vector2[],
  allowedDir: Vector2
): Vector2[] {
  if (points.length < 2) {
    return [...points];
  }
  const a = points[0];
  const b = points[points.length - 1];
  const ex = b.x - a.x;
  const ey = b.y - a.y;
  const passX = -ey;
  const passY = ex;
  if (passX * allowedDir.x + passY * allowedDir.y < 0) {
    return [...points].reverse();
  }
  return [...points];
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
    const passMode =
      op.base.direction === "both" && op.base.open && isOpeningPassable(op.base)
        ? 1
        : 0;
    parts.push(
      `${op.base.id}:${op.base.start.index}:${op.base.start.distance}:${op.base.end.index}:${op.base.end.distance}:${passMode}`
    );
  }
  return parts.join("|");
}

function getTransformKey(drawing: Drawing): string {
  return `${drawing.position.x},${drawing.position.y},${drawing.rotation},${drawing.scale.x},${drawing.scale.y}`;
}

function hashPointsKey(points: readonly Vector2[]): string {
  return points.map((p) => `${p.x},${p.y}`).join(";");
}

function pushPolylineSegments(
  out: Segment2D[],
  points: readonly Vector2[],
  allowedDir?: Vector2
): void {
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6) {
      continue;
    }
    out.push({
      a,
      b,
      bounds: segmentBounds(a, b),
      allowedDir,
    });
  }
}

function filterOpeningJambWaypoints(
  candidates: readonly Vector2[],
  subtractedOpenings: readonly OpeningComponent[]
): Vector2[] {
  if (subtractedOpenings.length === 0) {
    return [...candidates];
  }
  return candidates.filter((pt) => {
    for (const op of subtractedOpenings) {
      if (!op.worldEndpoints) {
        continue;
      }
      const radiusSq = (op.wallStrokeWidth + 24) ** 2;
      for (const ep of op.worldEndpoints) {
        const dx = pt.x - ep.x;
        const dy = pt.y - ep.y;
        if (dx * dx + dy * dy <= radiusSq) {
          return false;
        }
      }
    }
    return true;
  });
}

export class WallActor extends Actor {
  private walls: string[] = [];
  private portalWalls: Map<string, PortalWallRecord> = new Map();
  private openingReactor: OpeningReactor;
  private cachedBaseSignature = "";
  private cachedBaseContours: Contour2D[] = [];
  private cachedSubtractionSignature = "";
  private cachedDoubleSidedSpecs: WallSpec[] = [];
  private cachedSolidWallSegments: Segment2D[] = [];
  private cachedSolidWallPolylines: Vector2[][] = [];
  private cachedCornerWaypoints: Vector2[] = [];
  private cachedOpenLineEndpoints: Vector2[] = [];
  private cachedMaxStrokeWidth = 10;

  worldBounds: AABB | null = null;
  visionSegments: Segment2D[] = [];
  movementSegments: Segment2D[] = [];
  solidWallSegments: Segment2D[] = [];
  solidWallPolylines: Vector2[][] = [];
  cornerWaypoints: Vector2[] = [];
  openLineEndpoints: Vector2[] = [];
  maxStrokeWidth = 10;
  oneWayHandles: OneWayWallHandle[] = [];

  constructor(reconciler: Reconciler, parent: Item) {
    super(reconciler);
    const openingReactor = reconciler.find(OpeningReactor);
    if (!openingReactor) {
      throw Error("Unable to create WallActor: OpeningReactor must exist");
    }
    this.openingReactor = openingReactor;
    if (isDrawing(parent)) {
      this.worldBounds = WallHelpers.computeDrawingWorldBounds(parent);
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
    this.cornerWaypoints = [];
    this.openLineEndpoints = [];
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
      this.worldBounds = WallHelpers.computeDrawingWorldBounds(parent);
    }

    const {
      doubleSidedSpecs,
      portalSpecs,
      visionSegments,
      movementSegments,
      solidWallSegments,
      solidWallPolylines,
      cornerWaypoints,
      openLineEndpoints,
      maxStrokeWidth,
      solidWallsDirty,
    } = this.computeGeometry(parent, nextBaseSig);

    this.visionSegments = visionSegments;
    this.movementSegments = movementSegments;
    this.solidWallSegments = solidWallSegments;
    this.solidWallPolylines = solidWallPolylines;
    this.cornerWaypoints = cornerWaypoints;
    this.openLineEndpoints = openLineEndpoints;
    this.maxStrokeWidth = maxStrokeWidth;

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
        baseNormal: spec.baseNormal,
        localPoints: spec.points,
        passable: spec.passable,
        blocking: record.blocking,
        dynamicTwoWaySightBarrier: spec.dynamicTwoWaySightBarrier,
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
  // Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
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
    cornerWaypoints: Vector2[];
    openLineEndpoints: Vector2[];
    maxStrokeWidth: number;
    solidWallsDirty: boolean;
  } {
    const ownOpenings = this.openingReactor
      .getOpenings()
      .filter((op) => op.wallId === drawing.id);

    const drawingTransform = MathM.fromItem(drawing);
    if (baseSig !== this.cachedBaseSignature) {
      this.cachedBaseSignature = baseSig;
      this.cachedBaseContours = WallHelpers.computeBaseLocalContours(drawing);
      const openEnds: Vector2[] = [];
      for (const contour of this.cachedBaseContours) {
        if (!contour.closed && contour.points.length >= 2) {
          openEnds.push(
            transformPoint(drawingTransform, contour.points[0]),
            transformPoint(
              drawingTransform,
              contour.points[contour.points.length - 1]
            )
          );
        }
      }
      this.cachedOpenLineEndpoints = openEnds;
      const sx = Math.hypot(drawingTransform[0], drawingTransform[3]);
      const sy = Math.hypot(drawingTransform[1], drawingTransform[4]);
      this.cachedMaxStrokeWidth =
        drawing.style.strokeWidth * Math.max(0.25, sx, sy);
    }

    const subSig = getSubtractionSignature(baseSig, ownOpenings);
    const solidWallsDirty = subSig !== this.cachedSubtractionSignature;
    if (solidWallsDirty) {
      this.cachedSubtractionSignature = subSig;
      const vision = WallHelpers.subtractOpeningsFromContours(
        drawing,
        this.cachedBaseContours,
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
      const subtractedOpenings = ownOpenings.filter((op) =>
        shouldSubtractOpening(op.base)
      );
      this.cachedCornerWaypoints = filterOpeningJambWaypoints(
        extractWallCornerWaypoints(vision.worldPolylines),
        subtractedOpenings
      );
    }

    const solidWallSegments = this.cachedSolidWallSegments;
    const visionSegments = [...solidWallSegments];
    const movementSegments: Segment2D[] = [];
    const portalSpecs: OneWayWallSpec[] = [];
    const invDrawingTransform = MathM.inverse(drawingTransform);

    for (const op of ownOpenings) {
      if (op.worldPolyline.length < 2 || !op.worldEndpoints) {
        continue;
      }

      if (op.base.direction === "both") {
        // Two-way open windows with blocked passage need both fallback movement segments
        // and a dynamic transparent local Wall (doubleSided: false, blocking: true) oriented away from player tokens.
        if (op.base.open && !isOpeningPassable(op.base)) {
          const seamPad = Math.max(12, op.wallStrokeWidth * 0.5 + 10);
          const extendedWorld = extendPolyline(op.worldPolyline, seamPad);
          pushPolylineSegments(movementSegments, extendedWorld);

          // Generate dynamic one-way physical wall only on PLAYER clients; GM has no MovementController
          // to re-orient it dynamically and must retain unobstructed bidirectional light/vision.
          if (
            this.reconciler.getRole() === "PLAYER" &&
            op.worldNormal &&
            op.worldCenter
          ) {
            const orientedWorld = orientOneWayPolyline(
              extendedWorld,
              op.worldNormal
            );
            const localPoints = transformPointArray(
              invDrawingTransform,
              orientedWorld
            );
            portalSpecs.push({
              openingId: op.base.id,
              points: localPoints,
              pointsKey: hashPointsKey(localPoints),
              doubleSided: false,
              blocking: true,
              center: op.worldCenter,
              allowedDir: op.worldNormal,
              baseNormal: op.worldNormal,
              passable: false,
              dynamicTwoWaySightBarrier: true,
            });
          }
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

      const seamPad = Math.max(12, op.wallStrokeWidth * 0.5 + 10);
      const extendedWorld = extendPolyline(op.worldPolyline, seamPad);
      const orientedWorld = orientOneWayPolyline(extendedWorld, allowedDir);
      const localPoints = transformPointArray(
        invDrawingTransform,
        orientedWorld
      );
      const passable = isOpeningPassable(op.base);
      const isClosed = !op.base.open;

      if (isClosed) {
        // Keep the portal wall item mounted and flip doubleSided to true so closing never flashes open.
        pushPolylineSegments(visionSegments, orientedWorld);
        pushPolylineSegments(movementSegments, orientedWorld);
      } else {
        pushPolylineSegments(visionSegments, orientedWorld, allowedDir);
        pushPolylineSegments(
          movementSegments,
          orientedWorld,
          passable ? allowedDir : undefined
        );
      }

      portalSpecs.push({
        openingId: op.base.id,
        points: localPoints,
        pointsKey: hashPointsKey(localPoints),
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
      cornerWaypoints: this.cachedCornerWaypoints,
      openLineEndpoints: this.cachedOpenLineEndpoints,
      maxStrokeWidth: this.cachedMaxStrokeWidth,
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
      cornerWaypoints,
      openLineEndpoints,
      maxStrokeWidth,
    } = this.computeGeometry(drawing, baseSig);

    this.visionSegments = visionSegments;
    this.movementSegments = movementSegments;
    this.solidWallSegments = solidWallSegments;
    this.solidWallPolylines = solidWallPolylines;
    this.cornerWaypoints = cornerWaypoints;
    this.openLineEndpoints = openLineEndpoints;
    this.maxStrokeWidth = maxStrokeWidth;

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
