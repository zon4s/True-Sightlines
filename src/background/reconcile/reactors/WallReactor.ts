// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { Reactor } from "../Reactor";
import { Reconciler } from "../Reconciler";
import { Item } from "@owlbear-rodeo/sdk";
import { isDrawing } from "../../../types/Drawing";
import {
  boundsOverlap,
  extractWallCornerWaypoints,
  Segment2D,
  SpatialSegmentIndex,
} from "../../util/Geometry";
import { Vector2 } from "@owlbear-rodeo/sdk";
import { OpeningReactor } from "./OpeningReactor";
import { OneWayWallHandle, WallActor } from "../actors/WallActor";

export class WallReactor extends Reactor {
  private openingReactor: OpeningReactor;
  private visionSegments: Segment2D[] = [];
  private movementSegments: Segment2D[] = [];
  private solidWallSegments: Segment2D[] = [];
  private fullBarrierSegments: Segment2D[] = [];
  private solidWallPolylines: Vector2[][] = [];
  private cornerWaypoints: Vector2[] = [];
  private visionIndex: SpatialSegmentIndex = new SpatialSegmentIndex([]);
  private fullBarrierIndex: SpatialSegmentIndex = new SpatialSegmentIndex([]);
  private oneWayHandles: OneWayWallHandle[] = [];

  constructor(reconciler: Reconciler) {
    super(reconciler, WallActor);
    const openingReactor = reconciler.find(OpeningReactor);
    if (!openingReactor) {
      throw Error("Unable to create WallReactor: OpeningReactor must exist");
    }
    this.openingReactor = openingReactor;
  }

  filter(item: Item): boolean {
    return item.layer === "FOG" && isDrawing(item);
  }

  // Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
  process(added: Item[], deleted: Item[], updated: Item[]): void {
    super.process(added, deleted, updated);
    this.visionSegments = [];
    this.movementSegments = [];
    this.solidWallSegments = [];
    this.solidWallPolylines = [];
    this.oneWayHandles = [];
    for (const actor of this.actors.values()) {
      if (actor instanceof WallActor) {
        this.visionSegments.push(...actor.visionSegments);
        this.movementSegments.push(...actor.movementSegments);
        this.solidWallSegments.push(...actor.solidWallSegments);
        this.solidWallPolylines.push(...actor.solidWallPolylines);
        this.oneWayHandles.push(...actor.oneWayHandles);
      }
    }
    this.fullBarrierSegments = [
      ...this.solidWallSegments,
      ...this.movementSegments,
    ];
    this.visionIndex = new SpatialSegmentIndex(this.visionSegments);
    this.fullBarrierIndex = new SpatialSegmentIndex(this.fullBarrierSegments);
    this.cornerWaypoints = extractWallCornerWaypoints(this.solidWallPolylines);
  }

  diff(a: Item, b: Item): boolean {
    if (super.diff(a, b)) {
      return true;
    }
    if (this.openingReactor.getAllChanged()) {
      return true;
    }
    const changedBounds = this.openingReactor.getChangedBounds();
    if (changedBounds.length === 0) {
      return false;
    }
    const actor = this.actors.get(a.id);
    if (!(actor instanceof WallActor) || !actor.worldBounds) {
      return true;
    }
    for (const cb of changedBounds) {
      if (boundsOverlap(actor.worldBounds, cb, 4)) {
        return true;
      }
    }
    return false;
  }

  getVisionSegments(): Segment2D[] {
    return this.visionSegments;
  }

  getVisionIndex(): SpatialSegmentIndex {
    return this.visionIndex;
  }

  getMovementSegments(): Segment2D[] {
    return this.movementSegments;
  }

  getSolidWallSegments(): Segment2D[] {
    return this.solidWallSegments;
  }

  getFullBarrierSegments(): Segment2D[] {
    return this.fullBarrierSegments;
  }

  getFullBarrierIndex(): SpatialSegmentIndex {
    return this.fullBarrierIndex;
  }

  getSolidWallPolylines(): Vector2[][] {
    return this.solidWallPolylines;
  }

  getCornerWaypoints(): Vector2[] {
    return this.cornerWaypoints;
  }

  getOneWayWallHandles(): OneWayWallHandle[] {
    return this.oneWayHandles;
  }
}
