// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import OBR from "@owlbear-rodeo/sdk";
import { t } from "../i18n/translations";
import { Language } from "../types/Settings";
import { getPluginId } from "../util/getPluginId";

import lightOnIcon from "../assets/light-on.svg";
import lightSettingsIcon from "../assets/light-settings.svg";

export async function createLightMenu(lang: Language): Promise<void> {
  await OBR.contextMenu.create({
    id: getPluginId("light-menu/add"),
    icons: [
      {
        icon: lightOnIcon,
        label: t(lang, "addLight"),
        filter: {
          every: [
            { key: "type", value: "IMAGE" },
            { key: ["metadata", getPluginId("light")], value: undefined },
          ],
          permissions: ["UPDATE"],
          roles: ["GM"],
        },
      },
      {
        icon: lightOnIcon,
        label: t(lang, "addLight"),
        filter: {
          every: [
            { key: "type", value: "SHAPE" },
            { key: "shapeType", value: "CIRCLE" },
            { key: ["metadata", getPluginId("light")], value: undefined },
          ],
          permissions: ["UPDATE"],
          roles: ["GM"],
        },
      },
    ],
    async onClick(context) {
      const dpi = await OBR.scene.grid.getDpi();
      const attenuationRadius = 6 * dpi;
      const sourceRadius = 25;
      const falloff = 0.2;

      await OBR.scene.items.updateItems(context.items, (items) => {
        for (const item of items) {
          item.metadata[getPluginId("light")] = {
            attenuationRadius,
            sourceRadius,
            falloff,
          };
        }
      });
    },
  });

  await OBR.contextMenu.create({
    id: getPluginId("light-menu/settings"),
    icons: [
      {
        icon: lightSettingsIcon,
        label: t(lang, "lightSettings"),
        filter: {
          every: [
            {
              key: ["metadata", getPluginId("light")],
              value: undefined,
              operator: "!=",
            },
          ],
          permissions: ["UPDATE"],
          roles: ["GM"],
        },
      },
    ],
    embed: {
      url: `${import.meta.env.BASE_URL}menu.html`,
      height: 194,
    },
  });
}
