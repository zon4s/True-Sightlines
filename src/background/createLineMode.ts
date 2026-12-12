// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import OBR, {
  buildLine,
  InteractionManager,
  Line,
  Math2,
  ToolEvent,
  Vector2,
} from "@owlbear-rodeo/sdk";
import { getPluginId } from "../util/getPluginId";

import lineModeIcon from "../assets/line-mode.svg";

let interaction: InteractionManager<Line> | null = null;

export interface LineModeOptions {
  label: string;
  shortcut?: string;
}

export interface ToolModeController {
  dispose: () => Promise<void>;
}

// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
export async function createLineMode(
  options: LineModeOptions
): Promise<ToolModeController> {
  let dragMoveInFlight = false;
  let queuedDragEvent: ToolEvent | null = null;
  let lastEndPos: Vector2 | null = null;

  async function createLine(start: Vector2) {
    const [color, strokeWidth] = await Promise.all([
      OBR.scene.fog.getColor(),
      OBR.scene.fog.getStrokeWidth(),
    ]);
    return buildLine()
      .startPosition(start)
      .endPosition(start)
      .strokeWidth(strokeWidth)
      .strokeColor(color)
      .layer("FOG")
      .build();
  }

  async function getDragPosition(event: ToolEvent) {
    return await OBR.scene.grid.snapPosition(event.pointerPosition);
  }

  async function flushDragMove(): Promise<void> {
    if (dragMoveInFlight) {
      return;
    }
    dragMoveInFlight = true;
    try {
      while (queuedDragEvent && interaction) {
        const nextEvent = queuedDragEvent;
        queuedDragEvent = null;
        const position = await getDragPosition(nextEvent);
        if (!interaction) {
          break;
        }
        if (
          lastEndPos &&
          lastEndPos.x === position.x &&
          lastEndPos.y === position.y
        ) {
          continue;
        }
        lastEndPos = position;
        const [update] = interaction;
        update((line) => {
          line.endPosition = position;
        });
      }
    } finally {
      dragMoveInFlight = false;
    }
  }

  await OBR.tool.createMode({
    id: getPluginId("line-mode"),
    icons: [
      {
        icon: lineModeIcon,
        label: options.label,
        filter: {
          activeTools: ["rodeo.owlbear.tool/fog"],
          roles: ["GM"],
        },
      },
    ],
    shortcut: options.shortcut ? options.shortcut : undefined,
    async onToolDragStart(_, event) {
      const [position, line] = await Promise.all([
        getDragPosition(event),
        createLine(event.pointerPosition),
      ]);
      line.startPosition = position;
      line.endPosition = position;
      lastEndPos = position;
      interaction = await OBR.interaction.startItemInteraction(line);
    },
    onToolDragMove(_, event) {
      if (interaction) {
        queuedDragEvent = event;
        void flushDragMove();
      }
    },
    async onToolDragEnd(_, event) {
      queuedDragEvent = null;
      if (interaction) {
        const position = await getDragPosition(event);
        const [update, stop] = interaction;
        const line = update((l) => {
          l.position = l.startPosition;
          l.endPosition = Math2.subtract(position, l.startPosition);
          l.startPosition = { x: 0, y: 0 };
          l.zIndex = Date.now();
        });
        stop();
        await OBR.scene.items.addItems([line]);
        interaction = null;
        lastEndPos = null;
      }
    },
    async onToolDragCancel() {
      queuedDragEvent = null;
      lastEndPos = null;
      if (interaction) {
        const [, stop] = interaction;
        stop();
        interaction = null;
      }
    },
    cursors: [
      {
        cursor: "crosshair",
      },
    ],
  });

  return {
    dispose: async () => {
      queuedDragEvent = null;
      lastEndPos = null;
      if (interaction) {
        const [, stop] = interaction;
        stop();
        interaction = null;
      }
    },
  };
}
