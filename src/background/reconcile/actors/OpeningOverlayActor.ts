// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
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
import { Contour2D, polylineToPathCommands } from "../../util/ContourGeometry";
import { PathHelpers } from "../../util/PathHelpers";
import { WallHelpers } from "../../util/WallHelpers";
import { Drawing, isDrawing } from "../../../types/Drawing";
import {
  Opening,
  readOpenings,
  sameContourMarkers,
} from "../../../types/Opening";
import { getPluginId } from "../../../util/getPluginId";
import { transformPoint } from "../../util/math";
import {
  getOpeningBillboardImage,
  getOpeningStrokeColor,
} from "../../util/openingVisuals";
import { getGeometrySignature, hashCommands } from "./OpeningActor";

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

// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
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
          lastCommandsKey: hashCommands(item.path.commands),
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

    let baseContours: Contour2D[] | null = null;
    const ensureContours = (): Contour2D[] => {
      if (!baseContours) {
        baseContours = WallHelpers.computeBaseLocalContours(parent);
      }
      return baseContours;
    };

    for (const nextOpening of nextOpenings) {
      const existing = this.openingsById.get(nextOpening.id);
      if (!existing) {
        const contours = ensureContours();
        if (contours.length === 0) {
          continue;
        }
        const built = this.openingToItemsWithContours(
          parent,
          contours,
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
          lastCommandsKey: hashCommands(built.path.commands),
        });
        this.reconciler.patcher.addItems(built.billboard, built.path);
        continue;
      }

      const markersChanged = !sameContourMarkers(existing.base, nextOpening);
      existing.base = nextOpening;

      let center = existing.lastCenter;
      let commands: PathCommand[] | null = null;
      let commandsKey = existing.lastCommandsKey;
      if (geometryChanged || markersChanged) {
        const contours = ensureContours();
        const values =
          contours.length > 0
            ? this.getOpeningCenterAndCommandsWithContours(
                parent,
                contours,
                nextOpening
              )
            : null;
        if (values) {
          center = values[0];
          commands = values[1];
          commandsKey = hashCommands(commands);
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
    const contours = WallHelpers.computeBaseLocalContours(drawing);
    if (contours.length === 0) {
      return [];
    }
    const items: { base: Opening; billboard: Billboard; path: Path }[] = [];
    for (const opening of openings) {
      const built = this.openingToItemsWithContours(drawing, contours, opening);
      if (built) {
        items.push(built);
      }
    }
    return items;
  }

  private openingToItemsWithContours(
    drawing: Drawing,
    contours: readonly Contour2D[],
    opening: Opening
  ): { base: Opening; billboard: Billboard; path: Path } | null {
    const values = this.getOpeningCenterAndCommandsWithContours(
      drawing,
      contours,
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

  private getOpeningCenterAndCommandsWithContours(
    drawing: Drawing,
    contours: readonly Contour2D[],
    opening: Opening
  ): [Vector2, PathCommand[]] | null {
    const poly = PathHelpers.getPolylineBetween(
      contours,
      opening.start,
      opening.end
    );
    if (!poly) {
      return null;
    }
    const info = PathHelpers.getPolylineCenterAndTangent(poly);
    if (!info) {
      return null;
    }
    const center = transformPoint(MathM.fromItem(drawing), info.center);
    const commands = polylineToPathCommands(poly);
    return [center, commands];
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
