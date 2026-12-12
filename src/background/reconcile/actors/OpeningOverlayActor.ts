// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import {
  Billboard,
  buildBillboard,
  buildPath,
  isBillboard,
  isPath,
  Item,
  MathM,
  Path,
  PathCommand,
  Vector2,
} from "@owlbear-rodeo/sdk";
import { Path as SkPath } from "canvaskit-wasm";
import { Actor } from "../Actor";
import { Reconciler } from "../Reconciler";
import { PathHelpers } from "../../util/PathHelpers";
import { Drawing, isDrawing } from "../../../types/Drawing";
import { Opening, readOpenings } from "../../../types/Opening";
import { getPluginId } from "../../../util/getPluginId";
import { transformPoint } from "../../util/math";
import {
  getOpeningBillboardImage,
  getOpeningStrokeColor,
} from "../../util/openingVisuals";
import { getGeometrySignature } from "./OpeningActor";

export interface OpeningOverlayComponent {
  id: string;
  base: Opening;
  billboard: string;
  path: string;
  lastImageUrl: string;
  lastStrokeColor: string;
  lastStrokeWidth: number;
  lastCenter: Vector2;
  lastCommandsKey: string;
}

function sameOverlayMarkers(a: Opening, b: Opening): boolean {
  return (
    a.start.index === b.start.index &&
    a.start.distance === b.start.distance &&
    a.end.index === b.end.index &&
    a.end.distance === b.end.distance
  );
}

// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
export class OpeningOverlayActor extends Actor {
  private openingsById: Map<string, OpeningOverlayComponent> = new Map();
  private geometrySignature = "";

  constructor(reconciler: Reconciler, parent: Item) {
    super(reconciler);
    if (isDrawing(parent)) {
      this.geometrySignature = getGeometrySignature(parent);
      const items = this.drawingToOpeningItems(parent);
      for (const item of items) {
        this.openingsById.set(item.base.id, {
          id: item.base.id,
          base: item.base,
          billboard: item.billboard.id,
          path: item.path.id,
          lastImageUrl: item.billboard.image.url,
          lastStrokeColor: item.path.style.strokeColor,
          lastStrokeWidth: parent.style.strokeWidth,
          lastCenter: item.billboard.position,
          lastCommandsKey: JSON.stringify(item.path.commands),
        });
      }
      if (items.length > 0) {
        this.reconciler.patcher.addItems(
          ...items.flatMap((entry) => [entry.billboard, entry.path])
        );
      }
    }
  }

  delete(): void {
    if (this.openingsById.size === 0) {
      return;
    }
    const ids = [...this.openingsById.values()].flatMap((entry) => [
      entry.billboard,
      entry.path,
    ]);
    this.openingsById.clear();
    this.reconciler.patcher.deleteItems(...ids);
  }

  update(parent: Item): void {
    if (!isDrawing(parent)) {
      return;
    }
    const nextSignature = getGeometrySignature(parent);
    const geometryChanged = nextSignature !== this.geometrySignature;
    this.geometrySignature = nextSignature;

    const nextOpenings = readOpenings(parent.metadata);
    const nextIds = new Set(nextOpenings.map((o) => o.id));
    const toDelete: string[] = [];
    for (const [id, entry] of this.openingsById.entries()) {
      if (!nextIds.has(id)) {
        toDelete.push(entry.billboard, entry.path);
        this.openingsById.delete(id);
      }
    }
    if (toDelete.length > 0) {
      this.reconciler.patcher.deleteItems(...toDelete);
    }

    let baseSkPath: SkPath | null = null;
    const ensureBaseSkPath = (): SkPath | null => {
      if (!baseSkPath) {
        baseSkPath = PathHelpers.drawingToSkPath(
          parent,
          this.reconciler.CanvasKit
        );
      }
      return baseSkPath;
    };

    try {
      for (const nextOpening of nextOpenings) {
        const existing = this.openingsById.get(nextOpening.id);
        if (!existing) {
          const skPath = ensureBaseSkPath();
          if (!skPath) {
            continue;
          }
          const built = this.openingToItemsWithPath(
            parent,
            skPath,
            nextOpening
          );
          if (!built) {
            continue;
          }
          this.openingsById.set(nextOpening.id, {
            id: nextOpening.id,
            base: nextOpening,
            billboard: built.billboard.id,
            path: built.path.id,
            lastImageUrl: built.billboard.image.url,
            lastStrokeColor: built.path.style.strokeColor,
            lastStrokeWidth: parent.style.strokeWidth,
            lastCenter: built.billboard.position,
            lastCommandsKey: JSON.stringify(built.path.commands),
          });
          this.reconciler.patcher.addItems(built.billboard, built.path);
          continue;
        }

        const markersChanged = !sameOverlayMarkers(existing.base, nextOpening);
        existing.base = nextOpening;

        let center = existing.lastCenter;
        let commands: PathCommand[] | null = null;
        let commandsKey = existing.lastCommandsKey;
        if (geometryChanged || markersChanged) {
          const skPath = ensureBaseSkPath();
          const values = skPath
            ? this.getOpeningCenterAndCommandsWithPath(
                parent,
                skPath,
                nextOpening
              )
            : null;
          if (values) {
            center = values[0];
            commands = values[1];
            commandsKey = JSON.stringify(commands);
          }
        }

        const image = getOpeningBillboardImage(nextOpening, "GM");
        const strokeColor = getOpeningStrokeColor(nextOpening);
        const centerChanged =
          existing.lastCenter.x !== center.x ||
          existing.lastCenter.y !== center.y;
        const imageChanged = existing.lastImageUrl !== image.url;
        const commandsChanged = existing.lastCommandsKey !== commandsKey;
        const pathStyleChanged =
          existing.lastStrokeColor !== strokeColor ||
          existing.lastStrokeWidth !== parent.style.strokeWidth;
        const pathChanged =
          geometryChanged || commandsChanged || pathStyleChanged;

        if (!centerChanged && !imageChanged && !pathChanged) {
          continue;
        }

        existing.lastCenter = center;
        existing.lastImageUrl = image.url;
        existing.lastStrokeColor = strokeColor;
        existing.lastStrokeWidth = parent.style.strokeWidth;
        existing.lastCommandsKey = commandsKey;

        if (centerChanged || imageChanged) {
          this.reconciler.patcher.updateItems([
            existing.billboard,
            (item) => {
              if (centerChanged) {
                item.position = center;
              }
              if (isBillboard(item) && item.image.url !== image.url) {
                item.image.url = image.url;
              }
            },
          ]);
        }

        if (pathChanged) {
          this.reconciler.patcher.updateItems([
            existing.path,
            (item) => {
              if (geometryChanged) {
                item.position = parent.position;
                item.rotation = parent.rotation;
                item.scale = parent.scale;
              }
              if (isPath(item)) {
                if (commands) {
                  item.commands = commands;
                }
                item.style.strokeColor = strokeColor;
                item.style.strokeWidth = parent.style.strokeWidth;
              }
            },
          ]);
        }
      }
    } finally {
      if (baseSkPath) {
        (baseSkPath as SkPath).delete();
      }
    }
  }

  private buildMetadata(wallId: string, opening: Opening) {
    return {
      [getPluginId("opening-wall-id")]: wallId,
      [getPluginId("opening-id")]: opening.id,
      [getPluginId("opening-kind")]: opening.kind,
    };
  }

  private drawingToOpeningItems(drawing: Drawing): {
    base: Opening;
    billboard: Billboard;
    path: Path;
  }[] {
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
    const items: { base: Opening; billboard: Billboard; path: Path }[] = [];
    try {
      for (const opening of openings) {
        const built = this.openingToItemsWithPath(drawing, baseSkPath, opening);
        if (built) {
          items.push(built);
        }
      }
    } finally {
      baseSkPath.delete();
    }
    return items;
  }

  private openingToItemsWithPath(
    drawing: Drawing,
    baseSkPath: SkPath,
    opening: Opening
  ): { base: Opening; billboard: Billboard; path: Path } | null {
    const values = this.getOpeningCenterAndCommandsWithPath(
      drawing,
      baseSkPath,
      opening
    );
    if (!values) {
      return null;
    }
    const [center, commands] = values;
    return {
      base: opening,
      billboard: this.createBillboard(drawing, opening, center),
      path: this.createPath(drawing, opening, commands),
    };
  }

  private getOpeningCenterAndCommandsWithPath(
    drawing: Drawing,
    baseSkPath: SkPath,
    opening: Opening
  ): [Vector2, PathCommand[]] | null {
    const segment = PathHelpers.getSkPathBetween(
      this.reconciler.CanvasKit,
      baseSkPath,
      opening.start,
      opening.end
    );
    if (!segment) {
      return null;
    }
    try {
      const info = PathHelpers.getSkPathCenterAndTangent(
        this.reconciler.CanvasKit,
        segment
      );
      if (!info) {
        return null;
      }
      const center = transformPoint(MathM.fromItem(drawing), info.center);
      const commands = PathHelpers.skPathToPathCommands(segment);
      return [center, commands];
    } finally {
      segment.delete();
    }
  }

  private createBillboard(
    parent: Item,
    opening: Opening,
    position: Vector2
  ): Billboard {
    const image = getOpeningBillboardImage(opening, "GM");
    return buildBillboard(image, { dpi: 300, offset: { x: 40, y: 40 } })
      .attachedTo(parent.id)
      .position(position)
      .disableAttachmentBehavior(["SCALE", "VISIBLE", "COPY"])
      .metadata(this.buildMetadata(parent.id, opening))
      .maxViewScale(2)
      .locked(true)
      .build();
  }

  private createPath(
    parent: Drawing,
    opening: Opening,
    commands: PathCommand[]
  ): Path {
    return buildPath()
      .attachedTo(parent.id)
      .position(parent.position)
      .rotation(parent.rotation)
      .disableAttachmentBehavior(["VISIBLE", "COPY"])
      .scale(parent.scale)
      .fillOpacity(0)
      .strokeWidth(parent.style.strokeWidth)
      .strokeColor(getOpeningStrokeColor(opening))
      .commands(commands)
      .layer("CONTROL")
      .metadata(this.buildMetadata(parent.id, opening))
      .locked(true)
      .build();
  }
}
