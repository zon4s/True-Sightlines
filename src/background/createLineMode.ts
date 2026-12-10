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

export async function createLineMode(options: LineModeOptions): Promise<void> {
  async function createLine(start: Vector2) {
    const color = await OBR.scene.fog.getColor();
    const strokeWidth = await OBR.scene.fog.getStrokeWidth();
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
      const position = await getDragPosition(event);
      const line = await createLine(position);
      interaction = await OBR.interaction.startItemInteraction(line);
    },
    async onToolDragMove(_, event) {
      if (interaction) {
        const position = await getDragPosition(event);
        const [update] = interaction;
        update((line) => {
          line.endPosition = position;
        });
      }
    },
    async onToolDragEnd(_, event) {
      if (interaction) {
        const position = await getDragPosition(event);
        const [update, stop] = interaction;
        const line = update((line) => {
          line.position = line.startPosition;
          line.endPosition = Math2.subtract(position, line.startPosition);
          line.startPosition = { x: 0, y: 0 };
          line.zIndex = Date.now();
        });
        stop();
        await OBR.scene.items.addItems([line]);
        interaction = null;
      }
    },
    async onToolDragCancel() {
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
}
