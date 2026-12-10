// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { buildWall, isWall, Item, Vector2, Wall } from "@owlbear-rodeo/sdk";
import { Actor } from "../Actor";
import { Reconciler } from "../Reconciler";
import { Drawing, isDrawing } from "../../../types/Drawing";
import { isOpeningPassable, Opening } from "../../../types/Opening";
import { WallHelpers } from "../../util/WallHelpers";
import {
  AABB,
  boundsOverlap,
  polylinesToSegments,
  Segment2D,
} from "../../util/Geometry";
import { OpeningReactor } from "../reactors/OpeningReactor";

const isVisionOpeningOpen = (opening: Opening) => opening.open;
const isMovementOpeningPassable = (opening: Opening) =>
  isOpeningPassable(opening);

export class WallActor extends Actor {
  private walls: string[] = [];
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
      const items = this.buildWallsAndSegments(parent);
      this.walls = items.map((item) => item.id);
      this.reconciler.patcher.addItems(...items);
    }
  }

  delete(): void {
    this.reconciler.patcher.deleteItems(...this.walls);
  }

  update(parent: Item): void {
    if (!isDrawing(parent)) {
      return;
    }

    this.worldBounds = WallHelpers.computeDrawingWorldBounds(
      parent,
      this.reconciler.CanvasKit
    );

    const prev = this.walls;
    const { localPolylines, visionWorldPolylines, movementWorldPolylines } =
      this.computePolylines(parent);

    this.visionSegments = polylinesToSegments(visionWorldPolylines, true);
    this.movementSegments =
      movementWorldPolylines === visionWorldPolylines
        ? this.visionSegments
        : polylinesToSegments(movementWorldPolylines, true);

    if (prev.length < localPolylines.length) {
      for (let i = prev.length; i < localPolylines.length; i++) {
        const wall = this.polylineToWall(parent, localPolylines[i]);
        prev.push(wall.id);
        this.reconciler.patcher.addItems(wall);
      }
    } else if (prev.length > localPolylines.length) {
      const numRemoved = prev.length - localPolylines.length;
      const toDelete = prev.splice(prev.length - numRemoved, numRemoved);
      this.reconciler.patcher.deleteItems(...toDelete);
    }

    for (let i = 0; i < prev.length; i++) {
      const wallId = prev[i];
      const polyline = localPolylines[i];
      this.reconciler.patcher.updateItems([
        wallId,
        (item) => {
          if (isWall(item)) {
            item.points = polyline;
            item.position = parent.position;
            item.rotation = parent.rotation;
            item.scale = parent.scale;
          }
        },
      ]);
    }
  }

  private computePolylines(drawing: Drawing): {
    localPolylines: Vector2[][];
    visionWorldPolylines: Vector2[][];
    movementWorldPolylines: Vector2[][];
  } {
    const openings = this.openingReactor.getOpenings();
    const vision = WallHelpers.drawingToPolylines(
      drawing,
      this.reconciler.CanvasKit,
      openings,
      isVisionOpeningOpen
    );

    // Reuse vision polylines for movement barriers unless an overlapping opening differs
    const hasDivergentOpening = openings.some((op) => {
      if (op.base.open === isOpeningPassable(op.base)) {
        return false;
      }
      if (!this.worldBounds || !op.worldBounds) {
        return true;
      }
      return boundsOverlap(this.worldBounds, op.worldBounds, 2);
    });

    if (!hasDivergentOpening) {
      return {
        localPolylines: vision.localPolylines,
        visionWorldPolylines: vision.worldPolylines,
        movementWorldPolylines: vision.worldPolylines,
      };
    }

    const movement = WallHelpers.drawingToPolylines(
      drawing,
      this.reconciler.CanvasKit,
      openings,
      isMovementOpeningPassable
    );
    return {
      localPolylines: vision.localPolylines,
      visionWorldPolylines: vision.worldPolylines,
      movementWorldPolylines: movement.worldPolylines,
    };
  }

  private buildWallsAndSegments(drawing: Drawing): Wall[] {
    const { localPolylines, visionWorldPolylines, movementWorldPolylines } =
      this.computePolylines(drawing);

    this.visionSegments = polylinesToSegments(visionWorldPolylines, true);
    this.movementSegments =
      movementWorldPolylines === visionWorldPolylines
        ? this.visionSegments
        : polylinesToSegments(movementWorldPolylines, true);

    return localPolylines.map((polyline) =>
      this.polylineToWall(drawing, polyline)
    );
  }

  private polylineToWall(drawing: Drawing, polyline: Vector2[]): Wall {
    return buildWall()
      .points(polyline)
      .attachedTo(drawing.id)
      .position(drawing.position)
      .rotation(drawing.rotation)
      .scale(drawing.scale)
      .disableAttachmentBehavior(["VISIBLE", "COPY"])
      .build();
  }
}
