// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import OBR, {
  buildPath,
  buildShape,
  isPath,
  Item,
  MathM,
  Path,
  ToolEvent,
  Vector2,
} from "@owlbear-rodeo/sdk";
import { CanvasKit, Path as SkPath } from "canvaskit-wasm";
import { t } from "../i18n/translations";
import { Drawing, isDrawing } from "../types/Drawing";
import {
  applyOpeningAction,
  createOpening,
  isWindowKind,
  OpeningKind,
  readOpenings,
} from "../types/Opening";
import {
  GmControlsSettings,
  Language,
  matchesMouseBinding,
} from "../types/Settings";
import { getMetadata } from "../util/getMetadata";
import { getPluginId } from "../util/getPluginId";
import { openOpeningPopover } from "./interaction/PlayerInteractionController";
import { inverseTransformPoint, transformPoint } from "./util/math";
import { PathHelpers, PathIntersection } from "./util/PathHelpers";

import doorModeIcon from "../assets/door-mode.svg";
import windowModeIcon from "../assets/window-mode.svg";

const MIN_INTERSECTION_DISTANCE = 75;

type OpeningIntersection = PathIntersection & { world: Vector2 };

export interface OpeningModesOptions {
  getGmControls: () => GmControlsSettings;
  getLanguage: () => Language;
}

let startId: string | null = null;
let endId: string | null = null;
let subpathId: string | null = null;
let target: { id: string; skPath: SkPath; item: Drawing } | null = null;
let startHit: OpeningIntersection | null = null;
let endHit: OpeningIntersection | null = null;

export async function createOpeningModes(
  CanvasKit: CanvasKit,
  options: OpeningModesOptions
): Promise<void> {
  const { getGmControls, getLanguage } = options;

  function getIntersection(
    pointerPosition: Vector2
  ): OpeningIntersection | null {
    if (!target) {
      return null;
    }
    const transform = MathM.fromItem(target.item);
    const intersection = PathHelpers.getSkPathIntersection(
      CanvasKit,
      target.skPath,
      inverseTransformPoint(transform, pointerPosition)
    );
    return {
      ...intersection,
      world: transformPoint(transform, intersection.point),
    };
  }

  function createControlPoint(position: Vector2) {
    return buildShape()
      .position(position)
      .width(24)
      .height(24)
      .shapeType("CIRCLE")
      .fillColor("#ff7433")
      .strokeColor("#ff7433")
      .layer("CONTROL")
      .disableHit(true)
      .build();
  }

  function createSubpath(parent: Drawing) {
    return buildPath()
      .position(parent.position)
      .rotation(parent.rotation)
      .scale(parent.scale)
      .fillOpacity(0)
      .strokeWidth(parent.style.strokeWidth)
      .strokeColor("#ff7433")
      .layer("CONTROL")
      .disableHit(true)
      .build();
  }

  async function createOrUpdateStart(event: ToolEvent): Promise<void> {
    if (
      event.target &&
      event.target.layer === "FOG" &&
      isDrawing(event.target)
    ) {
      if (!target || event.target.id !== target.id) {
        target?.skPath.delete();
        const skPath = PathHelpers.drawingToSkPath(event.target, CanvasKit);
        target = skPath
          ? {
              id: event.target.id,
              skPath,
              item: event.target,
            }
          : null;
      }

      const snappedPos = await OBR.scene.grid.snapPosition(
        event.pointerPosition
      );
      const hit = getIntersection(snappedPos);
      if (!hit) {
        return;
      }

      if (hit.distance > MIN_INTERSECTION_DISTANCE) {
        if (startId) {
          await OBR.scene.local.deleteItems([startId]);
          startId = null;
        }
        return;
      }

      if (startId) {
        await OBR.scene.local.updateItems(
          [startId],
          (items) => {
            for (const item of items) {
              item.position = hit.world;
            }
          },
          true
        );
      } else {
        const start = createControlPoint(hit.world);
        startId = start.id;
        await OBR.scene.local.addItems([start]);
      }

      startHit = hit;
    } else if (startId) {
      await OBR.scene.local.deleteItems([startId]);
      startId = null;
      target?.skPath.delete();
      target = null;
    }
  }

  function updateSubpathCommands(
    path: Path,
    skPath: SkPath,
    start: OpeningIntersection,
    end: OpeningIntersection
  ): void {
    const commands = PathHelpers.getCommandsBetween(
      CanvasKit,
      skPath,
      start.contour,
      end.contour
    );
    if (commands) {
      path.commands = commands;
    }
  }

  async function getAttachedOpening(
    overlayTarget?: Item
  ): Promise<{ parent: Item; openingId: string } | null> {
    if (
      !overlayTarget ||
      !(getPluginId("opening-id") in overlayTarget.metadata) ||
      !overlayTarget.attachedTo
    ) {
      return null;
    }
    const openingId = getMetadata(
      overlayTarget.metadata,
      getPluginId("opening-id"),
      ""
    );
    if (!openingId) {
      return null;
    }
    const parent = (
      await OBR.scene.items.getItems([overlayTarget.attachedTo])
    )[0];
    if (!parent) {
      return null;
    }
    return { parent, openingId };
  }

  async function getAttachedLight(overlayTarget?: Item): Promise<Item | null> {
    if (
      overlayTarget &&
      getPluginId("light-overlay") in overlayTarget.metadata &&
      overlayTarget.attachedTo
    ) {
      const parent = (
        await OBR.scene.items.getItems([overlayTarget.attachedTo])
      )[0];
      if (parent) {
        return parent;
      }
    }
    return null;
  }

  async function toggleOpeningSight(
    parent: Item,
    openingId: string
  ): Promise<void> {
    await OBR.scene.items.updateItems([parent.id], (items) => {
      const item = items[0];
      if (!item) {
        return;
      }
      const openings = readOpenings(item.metadata);
      const index = openings.findIndex((o) => o.id === openingId);
      if (index < 0) {
        return;
      }
      const action = isWindowKind(openings[index].kind)
        ? "toggle-sight"
        : "toggle-open";
      const result = applyOpeningAction(openings[index], action, "GM");
      if (result.changed) {
        openings[index] = result.opening;
        item.metadata[getPluginId("openings")] = openings;
      }
    });
  }

  async function deleteOpening(
    parent: Item,
    openingId: string
  ): Promise<void> {
    await OBR.scene.items.updateItems([parent.id], (items) => {
      const item = items[0];
      if (!item) {
        return;
      }
      const openings = readOpenings(item.metadata);
      const next = openings.filter((o) => o.id !== openingId);
      if (next.length !== openings.length) {
        item.metadata[getPluginId("openings")] = next;
      }
    });
  }

  async function clearControls(): Promise<void> {
    const toDelete: string[] = [];
    if (endId) toDelete.push(endId);
    if (subpathId) toDelete.push(subpathId);
    if (startId) toDelete.push(startId);
    endId = null;
    subpathId = null;
    startId = null;
    target?.skPath.delete();
    target = null;
    if (toDelete.length > 0) {
      await OBR.scene.local.deleteItems(toDelete);
    }
  }

  const controls = getGmControls();
  const lang = getLanguage();

  const modes: {
    id: string;
    kind: OpeningKind;
    label: string;
    icon: string;
    shortcut?: string;
  }[] = [
    {
      id: getPluginId("door-mode"),
      kind: "door",
      label: t(lang, "door"),
      icon: doorModeIcon,
      shortcut: controls.doorShortcut || undefined,
    },
    {
      id: getPluginId("window-mode"),
      kind: "window",
      label: t(lang, "window"),
      icon: windowModeIcon,
      shortcut: controls.windowShortcut || undefined,
    },
  ];

  for (const spec of modes) {
    await OBR.tool.createMode({
      id: spec.id,
      icons: [
        {
          icon: spec.icon,
          label: spec.label,
          filter: {
            activeTools: ["rodeo.owlbear.tool/fog"],
            roles: ["GM"],
          },
        },
      ],
      shortcut: spec.shortcut,
      async onToolClick(_, event) {
        const openingRef = await getAttachedOpening(event.target);
        if (openingRef) {
          const { parent, openingId } = openingRef;
          const gm = getGmControls();

          if (matchesMouseBinding(event, gm.deleteOpening)) {
            await deleteOpening(parent, openingId);
            return;
          }

          const openings = readOpenings(parent.metadata);
          const opening = openings.find((o) => o.id === openingId);
          if (!opening) {
            return;
          }

          if (opening.kind === "door") {
            if (matchesMouseBinding(event, gm.doorMenu)) {
              await openOpeningPopover(
                parent.id,
                opening,
                event.pointerPosition,
                "GM",
                getLanguage()
              );
            } else if (matchesMouseBinding(event, gm.doorToggle)) {
              await toggleOpeningSight(parent, openingId);
            }
          } else {
            if (matchesMouseBinding(event, gm.windowSightToggle)) {
              await toggleOpeningSight(parent, openingId);
            } else if (matchesMouseBinding(event, gm.windowMenu)) {
              await openOpeningPopover(
                parent.id,
                opening,
                event.pointerPosition,
                "GM",
                getLanguage()
              );
            }
          }
          return;
        }

        const light = await getAttachedLight(event.target);
        if (light) {
          await OBR.player.select([light.id], true);
        }
      },
      async onToolDoubleClick(_, event) {
        if (!getGmControls().doubleClickDelete) {
          return;
        }
        const openingRef = await getAttachedOpening(event.target);
        if (openingRef) {
          await deleteOpening(openingRef.parent, openingRef.openingId);
        }
      },
      async onToolMove(_, event) {
        if (!endId) {
          await createOrUpdateStart(event);
        }
      },
      async onToolDragStart(_, event) {
        await createOrUpdateStart(event);
        if (!startId || !target) {
          return;
        }
        const snappedPos = await OBR.scene.grid.snapPosition(
          event.pointerPosition
        );
        const hit = getIntersection(snappedPos);
        if (!hit) {
          return;
        }
        endHit = hit;
        const end = createControlPoint(hit.world);
        endId = end.id;
        const subpath = createSubpath(target.item);
        subpathId = subpath.id;
        await OBR.scene.local.addItems([end, subpath]);
      },
      async onToolDragMove(_, event) {
        if (!endId || !target || !startHit || !subpathId) {
          return;
        }
        const snappedPos = await OBR.scene.grid.snapPosition(
          event.pointerPosition
        );
        const hit = getIntersection(snappedPos);
        if (!hit || hit.contour.index !== startHit.contour.index) {
          return;
        }
        endHit = hit;

        await OBR.scene.local.updateItems([endId, subpathId], (items) => {
          for (const item of items) {
            if (item.id === endId) {
              item.position = hit.world;
            } else if (
              item.id === subpathId &&
              isPath(item) &&
              target &&
              startHit &&
              endHit
            ) {
              updateSubpathCommands(item, target.skPath, startHit, endHit);
            }
          }
        });
      },
      async onToolDragEnd() {
        if (
          target &&
          startHit &&
          endHit &&
          Math.abs(startHit.contour.distance - endHit.contour.distance) >= 2
        ) {
          const newOpening = createOpening(
            spec.kind,
            startHit.contour,
            endHit.contour
          );
          await OBR.scene.items.updateItems([target.item.id], (items) => {
            const item = items[0];
            if (item) {
              const openings = readOpenings(item.metadata);
              openings.push(newOpening);
              item.metadata[getPluginId("openings")] = openings;
            }
          });
        }
        await clearControls();
      },
      async onToolDragCancel() {
        await clearControls();
      },
      async onDeactivate() {
        await clearControls();
      },
      cursors: [
        {
          cursor: "pointer",
          filter: {
            target: [
              {
                key: ["metadata", getPluginId("opening-id")],
                value: undefined,
                operator: "!=",
                coordinator: "||",
              },
              {
                key: ["metadata", getPluginId("light-overlay")],
                value: undefined,
                operator: "!=",
              },
            ],
          },
        },
        {
          cursor: "crosshair",
          filter: {},
        },
      ],
    });
  }
}
