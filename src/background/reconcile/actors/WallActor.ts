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
  getAllowedDirectionVector,
  polylinesToSegments,
  segmentBounds,
  Segment2D,
} from "../../util/Geometry";
import { OpeningReactor } from "../reactors/OpeningReactor";

const isVisionOpeningOpen = (opening: Opening) => opening.open;
const isMovementOpeningPassable = (opening: Opening) =>
  isOpeningPassable(opening);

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
      const { doubleSided, oneWay } = this.buildWallsAndSegments(parent);
      this.walls = doubleSided.map((item) => item.id);
      this.oneWayWalls = oneWay.map((item) => item.id);
      const allWalls = [...doubleSided, ...oneWay];
      if (allWalls.length > 0) {
        this.reconciler.patcher.addItems(...allWalls);
      }
    }
  }

  delete(): void {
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
      localPolylines,
      oneWayLocalPolylines,
      visionSegments,
      movementSegments,
    } = this.computeGeometry(parent);

    this.visionSegments = visionSegments;
    this.movementSegments = movementSegments;

    this.syncWallGroup(parent, this.walls, localPolylines, true);
    this.syncWallGroup(parent, this.oneWayWalls, oneWayLocalPolylines, false);
  }

  private syncWallGroup(
    parent: Drawing,
    idList: string[],
    localPolylines: Vector2[][],
    doubleSided: boolean
  ): void {
    if (idList.length < localPolylines.length) {
      for (let i = idList.length; i < localPolylines.length; i++) {
        const wall = this.polylineToWall(parent, localPolylines[i], doubleSided);
        idList.push(wall.id);
        this.reconciler.patcher.addItems(wall);
      }
    } else if (idList.length > localPolylines.length) {
      const numRemoved = idList.length - localPolylines.length;
      const toDelete = idList.splice(idList.length - numRemoved, numRemoved);
      this.reconciler.patcher.deleteItems(...toDelete);
    }

    for (let i = 0; i < idList.length; i++) {
      const wallId = idList[i];
      const polyline = localPolylines[i];
      this.reconciler.patcher.updateItems([
        wallId,
        (item) => {
          if (isWall(item)) {
            item.points = polyline;
            item.position = parent.position;
            item.rotation = parent.rotation;
            item.scale = parent.scale;
            item.doubleSided = doubleSided;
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
    localPolylines: Vector2[][];
    oneWayLocalPolylines: Vector2[][];
    visionSegments: Segment2D[];
    movementSegments: Segment2D[];
  } {
    const allOpenings = this.openingReactor.getOpenings();
    const vision = WallHelpers.drawingToPolylines(
      drawing,
      this.reconciler.CanvasKit,
      allOpenings,
      isVisionOpeningOpen
    );

    const visionSegments = polylinesToSegments(vision.worldPolylines, true);

    const hasDivergentOpening = allOpenings.some((op) => {
      if (op.base.open === isOpeningPassable(op.base)) {
        return false;
      }
      if (!this.worldBounds || !op.worldBounds) {
        return true;
      }
      return boundsOverlap(this.worldBounds, op.worldBounds, 2);
    });

    const movementSegments = hasDivergentOpening
      ? polylinesToSegments(
          WallHelpers.drawingToPolylines(
            drawing,
            this.reconciler.CanvasKit,
            allOpenings,
            isMovementOpeningPassable
          ).worldPolylines,
          true
        )
      : [...visionSegments];

    const oneWayLocalPolylines: Vector2[][] = [];
    const matching = this.collectMatchingOpenings(drawing, allOpenings);
    const drawingTransform = MathM.fromItem(drawing);

    for (const op of matching) {
      if (
        op.base.direction === "both" ||
        !op.worldEndpoints ||
        !op.worldNormal
      ) {
        continue;
      }
      const allowedDir = getAllowedDirectionVector(
        op.worldNormal,
        op.base.direction
      );
      if (!allowedDir) {
        continue;
      }

      const [a, b] = orientOneWayEndpoints(op.worldEndpoints, allowedDir);
      const oneWaySeg: Segment2D = {
        a,
        b,
        bounds: segmentBounds(a, b),
        allowedDir,
      };

      if (op.base.open) {
        visionSegments.push(oneWaySeg);
        // Only own drawing emits the one-way wall item to prevent duplicates across intersecting walls
        if (op.wallId === drawing.id) {
          oneWayLocalPolylines.push([
            inverseTransformPoint(drawingTransform, a),
            inverseTransformPoint(drawingTransform, b),
          ]);
        }
      }

      if (isOpeningPassable(op.base)) {
        movementSegments.push(oneWaySeg);
      }
    }

    return {
      localPolylines: vision.localPolylines,
      oneWayLocalPolylines,
      visionSegments,
      movementSegments,
    };
  }

  private buildWallsAndSegments(drawing: Drawing): {
    doubleSided: Wall[];
    oneWay: Wall[];
  } {
    const {
      localPolylines,
      oneWayLocalPolylines,
      visionSegments,
      movementSegments,
    } = this.computeGeometry(drawing);

    this.visionSegments = visionSegments;
    this.movementSegments = movementSegments;

    return {
      doubleSided: localPolylines.map((polyline) =>
        this.polylineToWall(drawing, polyline, true)
      ),
      oneWay: oneWayLocalPolylines.map((polyline) =>
        this.polylineToWall(drawing, polyline, false)
      ),
    };
  }

  private polylineToWall(
    drawing: Drawing,
    polyline: Vector2[],
    doubleSided: boolean
  ): Wall {
    return buildWall()
      .points(polyline)
      .doubleSided(doubleSided)
      .attachedTo(drawing.id)
      .position(drawing.position)
      .rotation(drawing.rotation)
      .scale(drawing.scale)
      .disableAttachmentBehavior(["VISIBLE", "COPY"])
      .build();
  }
}
