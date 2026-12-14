// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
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

export interface LineModeOptions {
  label: string;
  shortcut?: string;
}

export interface ToolModeController {
  dispose: () => Promise<void>;
}

// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
export async function createLineMode(
  options: LineModeOptions
): Promise<ToolModeController> {
  let interaction: InteractionManager<Line> | null = null;
  let dragMoveInFlight = false;
  let queuedDragEvent: ToolEvent | null = null;
  let lastEndPos: Vector2 | null = null;
  let dragSession = 0;
  let pendingEndEvent: ToolEvent | null = null;
  let dragCanceled = false;
  let disposed = false;

  let cachedFogColor: string | null = null;
  let cachedFogStrokeWidth: number | null = null;

  const refreshFogStyle = async (): Promise<{
    color: string;
    strokeWidth: number;
  }> => {
    if (cachedFogColor !== null && cachedFogStrokeWidth !== null) {
      return { color: cachedFogColor, strokeWidth: cachedFogStrokeWidth };
    }
    const [color, strokeWidth] = await Promise.all([
      OBR.scene.fog.getColor(),
      OBR.scene.fog.getStrokeWidth(),
    ]);
    cachedFogColor = color;
    cachedFogStrokeWidth = strokeWidth;
    return { color, strokeWidth };
  };

  const unsubFog = OBR.scene.fog.onChange((fog) => {
    if (fog?.style?.color) {
      cachedFogColor = fog.style.color;
    }
    if (
      typeof fog?.style?.strokeWidth === "number" &&
      Number.isFinite(fog.style.strokeWidth)
    ) {
      cachedFogStrokeWidth = fog.style.strokeWidth;
    }
  });

  async function createLine(start: Vector2) {
    const { color, strokeWidth } = await refreshFogStyle();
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

  async function commitLine(
    mgr: InteractionManager<Line>,
    endEvent: ToolEvent
  ): Promise<void> {
    const position = await getDragPosition(endEvent);
    const [update, stop] = mgr;
    const line = update((l) => {
      l.position = l.startPosition;
      l.endPosition = Math2.subtract(position, l.startPosition);
      l.startPosition = { x: 0, y: 0 };
      l.zIndex = Date.now();
    });
    stop();
    await OBR.scene.items.addItems([line]);
  }

  async function flushDragMove(): Promise<void> {
    if (dragMoveInFlight) {
      return;
    }
    dragMoveInFlight = true;
    try {
      while (queuedDragEvent && interaction && !disposed) {
        const nextEvent = queuedDragEvent;
        queuedDragEvent = null;
        const position = await getDragPosition(nextEvent);
        if (!interaction || disposed) {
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
      const session = ++dragSession;
      pendingEndEvent = null;
      dragCanceled = false;
      queuedDragEvent = null;

      const [position, line] = await Promise.all([
        getDragPosition(event),
        createLine(event.pointerPosition),
      ]);
      line.startPosition = position;
      line.endPosition = position;
      lastEndPos = position;
      const started = await OBR.interaction.startItemInteraction(line);

      if (disposed || session !== dragSession || dragCanceled) {
        const [, stop] = started;
        stop();
        return;
      }
      if (pendingEndEvent) {
        const endEvt = pendingEndEvent;
        pendingEndEvent = null;
        lastEndPos = null;
        await commitLine(started, endEvt);
        return;
      }
      interaction = started;
    },
    onToolDragMove(_, event) {
      if (interaction && !disposed) {
        queuedDragEvent = event;
        void flushDragMove();
      }
    },
    async onToolDragEnd(_, event) {
      queuedDragEvent = null;
      if (interaction) {
        const active = interaction;
        interaction = null;
        lastEndPos = null;
        await commitLine(active, event);
      } else {
        pendingEndEvent = event;
      }
    },
    async onToolDragCancel() {
      queuedDragEvent = null;
      lastEndPos = null;
      pendingEndEvent = null;
      dragCanceled = true;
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
      disposed = true;
      dragSession++;
      unsubFog();
      queuedDragEvent = null;
      pendingEndEvent = null;
      lastEndPos = null;
      if (interaction) {
        const [, stop] = interaction;
        stop();
        interaction = null;
      }
    },
  };
}
