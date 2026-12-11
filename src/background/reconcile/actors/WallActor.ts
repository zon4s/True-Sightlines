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
import { inverseTransformPoint } from "../../util/math";
import { OpeningComponent, WallHelpers } from "../../util/WallHelpers";
import {
  AABB,
  boundsOverlap,
  extendSegment,
  getAllowedDirectionVector,
  polylinesToSegments,
  segmentBounds,
  Segment2D,
} from "../../util/Geometry";
import { OpeningReactor } from "../reactors/OpeningReactor";

const isVisionOpeningOpen = (opening: Opening) => opening.open;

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

interface OneWayWallSpec extends WallSpec {
  center: Vector2;
  allowedDir: Vector2;
  passable: boolean;
}

function orientOneWayEndpoints(
  endpoints: [Vector2, Vector2],
  allowedDir: Vector2
): [Vector2, Vector2] {
  const [a, b] = endpoints;
  const ex = b.x - a.x;
  const ey = b.y - a.y;
  // Right-hand normal (ey, -ex) points from the blocked side toward allowedDir
  const nx = ey;
  const ny = -ex;
  if (nx * allowedDir.x + ny * allowedDir.y < 0) {
    return [b, a];
  }
  return [a, b];
}

export class WallActor extends Actor {
  private walls: string[] = [];
  private oneWayWalls: string[] = [];
  private openingReactor: OpeningReactor;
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
      const { doubleSided, oneWay, oneWaySpecs } =
        this.buildWallsAndSegments(parent);
      this.walls = doubleSided.map((item) => item.id);
      this.oneWayWalls = oneWay.map((item) => item.id);
      this.oneWayHandles = this.buildOneWayHandles(oneWaySpecs);
      const allWalls = [...doubleSided, ...oneWay];
      if (allWalls.length > 0) {
        this.reconciler.patcher.addItems(...allWalls);
      }
    }
  }

  delete(): void {
    this.oneWayHandles = [];
    const allIds = [...this.walls, ...this.oneWayWalls];
    if (allIds.length > 0) {
      this.reconciler.patcher.deleteItems(...allIds);
    }
  }

  update(parent: Item): void {
    if (!isDrawing(parent)) {
      return;
    }

    this.worldBounds = WallHelpers.computeDrawingWorldBounds(
      parent,
      this.reconciler.CanvasKit
    );

    const {
      doubleSidedSpecs,
      oneWaySpecs,
      visionSegments,
      movementSegments,
      solidWallSegments,
      solidWallPolylines,
    } = this.computeGeometry(parent);

    this.visionSegments = visionSegments;
    this.movementSegments = movementSegments;
    this.solidWallSegments = solidWallSegments;
    this.solidWallPolylines = solidWallPolylines;

    this.syncWallGroup(parent, this.walls, doubleSidedSpecs, true);
    this.syncWallGroup(parent, this.oneWayWalls, oneWaySpecs, false);
    this.oneWayHandles = this.buildOneWayHandles(oneWaySpecs);
  }

  private buildOneWayHandles(specs: OneWayWallSpec[]): OneWayWallHandle[] {
    const handles: OneWayWallHandle[] = [];
    for (let i = 0; i < this.oneWayWalls.length && i < specs.length; i++) {
      handles.push({
        wallId: this.oneWayWalls[i],
        center: specs[i].center,
        allowedDir: specs[i].allowedDir,
        passable: specs[i].passable,
        blocking: specs[i].blocking,
      });
    }
    return handles;
  }

  private syncWallGroup(
    parent: Drawing,
    idList: string[],
    specs: WallSpec[],
    doubleSided: boolean
  ): void {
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

    for (let i = 0; i < idList.length; i++) {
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

  private collectMatchingOpenings(
    drawing: Drawing,
    allOpenings: OpeningComponent[]
  ): OpeningComponent[] {
    return allOpenings.filter((op) => {
      if (op.wallId === drawing.id) {
        return true;
      }
      if (!this.worldBounds || !op.worldBounds) {
        return false;
      }
      return boundsOverlap(this.worldBounds, op.worldBounds, 2);
    });
  }

  private computeGeometry(drawing: Drawing): {
    doubleSidedSpecs: WallSpec[];
    oneWaySpecs: OneWayWallSpec[];
    visionSegments: Segment2D[];
    movementSegments: Segment2D[];
    solidWallSegments: Segment2D[];
    solidWallPolylines: Vector2[][];
  } {
    const allOpenings = this.openingReactor.getOpenings();
    const vision = WallHelpers.drawingToPolylines(
      drawing,
      this.reconciler.CanvasKit,
      allOpenings,
      isVisionOpeningOpen
    );

    const solidWallSegments = polylinesToSegments(vision.worldPolylines, true);
    const visionSegments = [...solidWallSegments];
    const movementSegments: Segment2D[] = [];
    const oneWaySpecs: OneWayWallSpec[] = [];
    const matching = this.collectMatchingOpenings(drawing, allOpenings);
    const drawingTransform = MathM.fromItem(drawing);

    for (const op of matching) {
      if (!op.base.open || !op.worldEndpoints) {
        continue;
      }

      if (op.base.direction === "both") {
        // Two-way walls and closed openings rely on native OBR corner-safe collision
        if (op.wallId === drawing.id && !isOpeningPassable(op.base)) {
          const [ea, eb] = extendSegment(
            op.worldEndpoints[0],
            op.worldEndpoints[1],
            12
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

      // Keep orientOneWayEndpoints unchanged so OBR doubleSided(false) visual sight stays accurate,
      // while matching programmatic LoS and dynamic blocking checks to the actual visible side.
      const [a, b] = orientOneWayEndpoints(op.worldEndpoints, allowedDir);
      const effectiveAllowedDir: Vector2 = {
        x: -allowedDir.x || 0,
        y: -allowedDir.y || 0,
      };
      const passable = isOpeningPassable(op.base);

      visionSegments.push({
        a,
        b,
        bounds: segmentBounds(a, b),
        allowedDir: effectiveAllowedDir,
      });

      if (op.wallId === drawing.id) {
        oneWaySpecs.push({
          points: [
            inverseTransformPoint(drawingTransform, a),
            inverseTransformPoint(drawingTransform, b),
          ],
          blocking: this.reconciler.getRole() === "PLAYER",
          center: op.worldCenter,
          allowedDir: effectiveAllowedDir,
          passable,
        });
      }
    }

    return {
      doubleSidedSpecs: vision.localPolylines.map((points) => ({
        points,
        blocking: true,
      })),
      oneWaySpecs,
      visionSegments,
      movementSegments,
      solidWallSegments,
      solidWallPolylines: vision.worldPolylines,
    };
  }

  private buildWallsAndSegments(drawing: Drawing): {
    doubleSided: Wall[];
    oneWay: Wall[];
    oneWaySpecs: OneWayWallSpec[];
  } {
    const {
      doubleSidedSpecs,
      oneWaySpecs,
      visionSegments,
      movementSegments,
      solidWallSegments,
      solidWallPolylines,
    } = this.computeGeometry(drawing);

    this.visionSegments = visionSegments;
    this.movementSegments = movementSegments;
    this.solidWallSegments = solidWallSegments;
    this.solidWallPolylines = solidWallPolylines;

    return {
      doubleSided: doubleSidedSpecs.map((spec) =>
        this.polylineToWall(drawing, spec.points, true, spec.blocking)
      ),
      oneWay: oneWaySpecs.map((spec) =>
        this.polylineToWall(drawing, spec.points, false, spec.blocking)
      ),
      oneWaySpecs,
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
