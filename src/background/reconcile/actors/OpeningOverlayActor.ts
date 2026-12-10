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

export class OpeningOverlayActor extends Actor {
  private openings: OpeningOverlayComponent[] = [];

  constructor(reconciler: Reconciler, parent: Item) {
    super(reconciler);
    if (isDrawing(parent)) {
      const items = this.drawingToOpeningItems(parent);
      this.openings.push(
        ...items.map((item) => ({
          id: item.base.id,
          base: item.base,
          billboard: item.billboard.id,
          path: item.path.id,
          lastImageUrl: item.billboard.image.url,
          lastStrokeColor: item.path.style.strokeColor,
          lastStrokeWidth: parent.style.strokeWidth,
          lastCenter: item.billboard.position,
          lastCommandsKey: JSON.stringify(item.path.commands),
        }))
      );
      this.reconciler.patcher.addItems(
        ...items.flatMap((entry) => [entry.billboard, entry.path])
      );
    }
  }

  delete(): void {
    this.reconciler.patcher.deleteItems(
      ...this.openings.flatMap((entry) => [entry.billboard, entry.path])
    );
  }

  update(parent: Item): void {
    if (!isDrawing(parent)) {
      return;
    }
    const prev = this.openings;
    const next = readOpenings(parent.metadata);
    const existingCount = Math.min(prev.length, next.length);

    if (prev.length < next.length) {
      for (let i = prev.length; i < next.length; i++) {
        const opening = next[i];
        const items = this.openingToItems(parent, opening);
        if (items) {
          prev.push({
            id: opening.id,
            base: opening,
            billboard: items.billboard.id,
            path: items.path.id,
            lastImageUrl: items.billboard.image.url,
            lastStrokeColor: items.path.style.strokeColor,
            lastStrokeWidth: parent.style.strokeWidth,
            lastCenter: items.billboard.position,
            lastCommandsKey: JSON.stringify(items.path.commands),
          });
          this.reconciler.patcher.addItems(items.billboard, items.path);
        }
      }
    } else if (prev.length > next.length) {
      const numRemoved = prev.length - next.length;
      const toDelete = prev.splice(prev.length - numRemoved, numRemoved);
      this.reconciler.patcher.deleteItems(
        ...toDelete.flatMap((entry) => [entry.billboard, entry.path])
      );
    }

    for (let i = 0; i < existingCount; i++) {
      const entry = prev[i];
      const nextOpening = next[i];
      const prevId = entry.id;
      entry.id = nextOpening.id;
      entry.base = nextOpening;

      const values = this.getOpeningCenterAndCommands(parent, nextOpening);
      if (!values) {
        continue;
      }

      const [center, commands] = values;
      const image = getOpeningBillboardImage(nextOpening, "GM");
      const strokeColor = getOpeningStrokeColor(nextOpening);
      const commandsKey = JSON.stringify(commands);
      const idChanged = prevId !== nextOpening.id;
      const centerChanged =
        entry.lastCenter.x !== center.x || entry.lastCenter.y !== center.y;
      const imageChanged = entry.lastImageUrl !== image.url;
      const pathChanged =
        idChanged ||
        entry.lastCommandsKey !== commandsKey ||
        entry.lastStrokeColor !== strokeColor ||
        entry.lastStrokeWidth !== parent.style.strokeWidth;

      if (!idChanged && !centerChanged && !imageChanged && !pathChanged) {
        continue;
      }

      const metadata = this.buildMetadata(parent.id, nextOpening);
      entry.lastCenter = center;
      entry.lastImageUrl = image.url;
      entry.lastStrokeColor = strokeColor;
      entry.lastStrokeWidth = parent.style.strokeWidth;
      entry.lastCommandsKey = commandsKey;

      if (idChanged || centerChanged || imageChanged) {
        this.reconciler.patcher.updateItems([
          entry.billboard,
          (item) => {
            if (centerChanged) {
              item.position = center;
            }
            if (idChanged) {
              item.metadata = metadata;
            }
            if (isBillboard(item) && item.image.url !== image.url) {
              item.image.url = image.url;
            }
          },
        ]);
      }

      if (pathChanged) {
        this.reconciler.patcher.updateItems([
          entry.path,
          (item) => {
            if (idChanged) {
              item.metadata = metadata;
            }
            if (isPath(item)) {
              item.commands = commands;
              item.style.strokeColor = strokeColor;
              item.style.strokeWidth = parent.style.strokeWidth;
            }
          },
        ]);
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
    const items: { base: Opening; billboard: Billboard; path: Path }[] = [];
    const openings = readOpenings(drawing.metadata);
    for (const opening of openings) {
      const built = this.openingToItems(drawing, opening);
      if (built) {
        items.push(built);
      }
    }
    return items;
  }

  private openingToItems(
    drawing: Drawing,
    opening: Opening
  ): { base: Opening; billboard: Billboard; path: Path } | null {
    const values = this.getOpeningCenterAndCommands(drawing, opening);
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

  private getOpeningCenterAndCommands(
    drawing: Drawing,
    opening: Opening
  ): [Vector2, PathCommand[]] | null {
    const baseSkPath = PathHelpers.drawingToSkPath(
      drawing,
      this.reconciler.CanvasKit
    );
    if (!baseSkPath) {
      return null;
    }
    const segment = PathHelpers.getSkPathBetween(
      this.reconciler.CanvasKit,
      baseSkPath,
      opening.start,
      opening.end
    );
    baseSkPath.delete();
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
