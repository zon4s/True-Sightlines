// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
import OBR, {
  buildPath,
  buildShape,
  isPath,
  Item,
  Math2,
  MathM,
  Path,
  ToolEvent,
  Vector2,
} from "@owlbear-rodeo/sdk";
import { t } from "../i18n/translations";
import { Drawing, isDrawing } from "../types/Drawing";
import {
  createOpening,
  deleteWallOpeningMetadata,
  hasOverlappingOpening,
  isWindowKind,
  OpeningKind,
  readOpenings,
  updateWallOpeningMetadata,
} from "../types/Opening";
import {
  GmControlsSettings,
  Language,
  matchesMouseBinding,
} from "../types/Settings";
import { getMetadata } from "../util/getMetadata";
import { getPluginId } from "../util/getPluginId";
import { openOpeningPopover } from "./interaction/PlayerInteractionController";
import { Reconciler } from "./reconcile/Reconciler";
import { Contour2D } from "./util/ContourGeometry";
import { inverseTransformPoint, transformPoint } from "./util/math";
import { PathHelpers, PathIntersection } from "./util/PathHelpers";
import { WallHelpers } from "./util/WallHelpers";

import doorModeIcon from "../assets/door-mode.svg";
import windowModeIcon from "../assets/window-mode.svg";

const MIN_INTERSECTION_DISTANCE = 75;
const MIN_WORLD_OPENING_LENGTH = 2;

type OpeningIntersection = PathIntersection & { world: Vector2 };

export interface OpeningModesOptions {
  reconciler: Reconciler;
  getGmControls: () => GmControlsSettings;
  getLanguage: () => Language;
}

export interface OpeningModesController {
  dispose: () => Promise<void>;
}

// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
export async function createOpeningModes(
  options: OpeningModesOptions
): Promise<OpeningModesController> {
  const { reconciler, getGmControls, getLanguage } = options;

  let startId: string | null = null;
  let endId: string | null = null;
  let subpathId: string | null = null;
  let target: { id: string; contours: Contour2D[]; item: Drawing } | null =
    null;
  let startHit: OpeningIntersection | null = null;
  let endHit: OpeningIntersection | null = null;
  let lastStartPos: Vector2 | null = null;
  let lastEndPos: Vector2 | null = null;

  let moveInFlight = false;
  let queuedMoveEvent: ToolEvent | null = null;
  let dragMoveInFlight = false;
  let queuedDragMoveEvent: ToolEvent | null = null;
  let disposed = false;

  function getIntersection(
    pointerPosition: Vector2
  ): OpeningIntersection | null {
    if (!target || target.contours.length === 0) {
      return null;
    }
    const transform = MathM.fromItem(target.item);
    const intersection = PathHelpers.getContoursIntersection(
      target.contours,
      inverseTransformPoint(transform, pointerPosition)
    );
    const world = transformPoint(transform, intersection.point);
    return {
      ...intersection,
      distance: Math2.distance(world, pointerPosition),
      world,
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
    if (disposed) {
      return;
    }
    if (
      event.target &&
      event.target.layer === "FOG" &&
      isDrawing(event.target)
    ) {
      if (
        !target ||
        event.target.id !== target.id ||
        event.target.lastModified !== target.item.lastModified
      ) {
        const contours = WallHelpers.computeBaseLocalContours(event.target);
        target =
          contours.length > 0
            ? {
                id: event.target.id,
                contours,
                item: event.target,
              }
            : null;
      }

      const snappedPos = await OBR.scene.grid.snapPosition(
        event.pointerPosition
      );
      if (disposed) {
        return;
      }
      const hit = getIntersection(snappedPos);
      if (!hit) {
        return;
      }

      if (hit.distance > MIN_INTERSECTION_DISTANCE) {
        if (startId) {
          const oldId = startId;
          startId = null;
          lastStartPos = null;
          await OBR.scene.local.deleteItems([oldId]);
        }
        return;
      }

      if (startId) {
        if (
          !lastStartPos ||
          lastStartPos.x !== hit.world.x ||
          lastStartPos.y !== hit.world.y
        ) {
          lastStartPos = hit.world;
          await OBR.scene.local.updateItems(
            [startId],
            (items) => {
              for (const item of items) {
                item.position = hit.world;
              }
            },
            true
          );
        }
      } else {
        const start = createControlPoint(hit.world);
        startId = start.id;
        lastStartPos = hit.world;
        await OBR.scene.local.addItems([start]);
      }

      startHit = hit;
    } else if (startId) {
      const oldId = startId;
      startId = null;
      lastStartPos = null;
      target = null;
      await OBR.scene.local.deleteItems([oldId]);
    }
  }

  async function flushMoveQueue(): Promise<void> {
    if (moveInFlight) {
      return;
    }
    moveInFlight = true;
    try {
      while (queuedMoveEvent && !disposed && !endId) {
        const nextEvent = queuedMoveEvent;
        queuedMoveEvent = null;
        await createOrUpdateStart(nextEvent);
      }
    } finally {
      moveInFlight = false;
    }
  }

  async function flushDragMoveQueue(): Promise<void> {
    if (dragMoveInFlight) {
      return;
    }
    dragMoveInFlight = true;
    try {
      while (
        queuedDragMoveEvent &&
        !disposed &&
        endId &&
        target &&
        startHit &&
        subpathId
      ) {
        const nextEvent = queuedDragMoveEvent;
        queuedDragMoveEvent = null;
        const snappedPos = await OBR.scene.grid.snapPosition(
          nextEvent.pointerPosition
        );
        if (disposed || !endId || !target || !startHit || !subpathId) {
          break;
        }
        const hit = getIntersection(snappedPos);
        if (!hit || hit.contour.index !== startHit.contour.index) {
          continue;
        }
        endHit = hit;
        if (
          lastEndPos &&
          lastEndPos.x === hit.world.x &&
          lastEndPos.y === hit.world.y
        ) {
          continue;
        }
        lastEndPos = hit.world;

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
              updateSubpathCommands(item, target.contours, startHit, endHit);
            }
          }
        });
      }
    } finally {
      dragMoveInFlight = false;
    }
  }

  function updateSubpathCommands(
    path: Path,
    contours: readonly Contour2D[],
    start: OpeningIntersection,
    end: OpeningIntersection
  ): void {
    const commands = PathHelpers.getCommandsBetween(
      contours,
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
    const parent =
      reconciler.getItem(overlayTarget.attachedTo) ??
      (await OBR.scene.items.getItems([overlayTarget.attachedTo]))[0];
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
      const parent =
        reconciler.getItem(overlayTarget.attachedTo) ??
        (await OBR.scene.items.getItems([overlayTarget.attachedTo]))[0];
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
    const openings = readOpenings(parent.metadata);
    const match = openings.find((o) => o.id === openingId);
    if (!match) {
      return;
    }
    const action = isWindowKind(match.kind) ? "toggle-sight" : "toggle-open";
    await updateWallOpeningMetadata(parent.id, openingId, action, "GM");
  }

  async function clearControls(): Promise<void> {
    queuedMoveEvent = null;
    queuedDragMoveEvent = null;
    lastStartPos = null;
    lastEndPos = null;
    const toDelete: string[] = [];
    if (endId) toDelete.push(endId);
    if (subpathId) toDelete.push(subpathId);
    if (startId) toDelete.push(startId);
    endId = null;
    subpathId = null;
    startId = null;
    startHit = null;
    endHit = null;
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
            await deleteWallOpeningMetadata(parent.id, openingId);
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
          await deleteWallOpeningMetadata(
            openingRef.parent.id,
            openingRef.openingId
          );
        }
      },
      onToolMove(_, event) {
        if (!endId && !disposed) {
          queuedMoveEvent = event;
          void flushMoveQueue();
        }
      },
      async onToolDragStart(_, event) {
        queuedMoveEvent = null;
        await createOrUpdateStart(event);
        if (!startId || !target || disposed) {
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
        lastEndPos = hit.world;
        const end = createControlPoint(hit.world);
        endId = end.id;
        const subpath = createSubpath(target.item);
        subpathId = subpath.id;
        await OBR.scene.local.addItems([end, subpath]);
      },
      onToolDragMove(_, event) {
        if (endId && target && startHit && subpathId && !disposed) {
          queuedDragMoveEvent = event;
          void flushDragMoveQueue();
        }
      },
      async onToolDragEnd() {
        queuedDragMoveEvent = null;
        if (
          target &&
          startHit &&
          endHit &&
          Math2.distance(startHit.world, endHit.world) >= MIN_WORLD_OPENING_LENGTH &&
          Math.abs(startHit.contour.distance - endHit.contour.distance) >= 1e-3
        ) {
          const contourMeta = target.contours[startHit.contour.index];
          let overlapped = false;
          await OBR.scene.items.updateItems([target.item.id], (items) => {
            const item = items[0];
            if (!item) {
              return;
            }
            const openings = readOpenings(item.metadata);
            if (
              hasOverlappingOpening(
                openings,
                startHit!.contour.index,
                startHit!.contour.distance,
                endHit!.contour.distance,
                contourMeta
                  ? {
                      closed: contourMeta.closed,
                      totalLength: contourMeta.totalLength,
                    }
                  : undefined
              )
            ) {
              overlapped = true;
              return;
            }
            openings.push(
              createOpening(spec.kind, startHit!.contour, endHit!.contour)
            );
            item.metadata[getPluginId("openings")] = openings;
          });
          if (overlapped) {
            void OBR.notification.show(
              t(getLanguage(), "openingOverlapError"),
              "WARNING"
            );
          }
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

  return {
    dispose: async () => {
      disposed = true;
      await clearControls();
    },
  };
}
