// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
import "../ui/theme.css";
import "./Menu.css";
import OBR, { GridScale, Item } from "@owlbear-rodeo/sdk";
import { t } from "../i18n/translations";
import {
  DEFAULT_ATTENUATION_RADIUS,
  DEFAULT_FALLOFF,
  DEFAULT_SOURCE_RADIUS,
  LightConfig,
  parseLightConfig,
} from "../types/LightConfig";
import {
  DEFAULT_ROOM_SETTINGS,
  Language,
  loadUserLanguagePref,
  readRoomSettings,
  resolveEffectiveLanguage,
  SETTINGS_CHANGED_CHANNEL,
} from "../types/Settings";
import {
  applyDocumentLanguage,
  applyObrTheme,
  createSvgIcon,
  SvgIconSpec,
} from "../ui/dom";
import { createNumberInput, NumberInputControl } from "../ui/numberInput";
import { getPluginId } from "../util/getPluginId";
import { isPlainObject } from "../util/isPlainObject";
import {
  ICON_LIGHT_FULL,
  ICON_LIGHT_HALF,
  ICON_LIGHT_HARD,
  ICON_LIGHT_OFF,
  ICON_LIGHT_PRIMARY,
  ICON_LIGHT_SECONDARY,
  ICON_LIGHT_SOFT,
  ICON_ROTATE,
} from "./icons";

const MIN_RANGE_UNITS = 0;
const MAX_RANGE_UNITS = 5000;

function computeLightStateSignature(
  items: readonly Item[],
  role: "GM" | "PLAYER",
  lang: Language,
  gridDpi: number | null,
  gridScale: GridScale | null
): string {
  const parts = [
    role,
    lang,
    String(gridDpi ?? ""),
    gridScale?.raw ?? "",
    String(items.length),
  ];
  for (const item of items) {
    const cfg = parseLightConfig(item.metadata);
    parts.push(
      item.id,
      cfg ? JSON.stringify(cfg) : "null"
    );
  }
  return parts.join("|");
}

function initLightMenu(): void {
  const rootEl = document.getElementById("root");
  if (!rootEl) {
    return;
  }

  let role: "GM" | "PLAYER" = "PLAYER";
  let lang: Language = resolveEffectiveLanguage(
    DEFAULT_ROOM_SETTINGS,
    loadUserLanguagePref()
  );
  let gridScale: GridScale | null = null;
  let gridDpi: number | null = null;
  let selection: string[] = [];
  let items: Item[] = [];
  let rangeControl: NumberInputControl | null = null;
  let lastRenderSig = "";

  async function updateSelectedLights(
    mutator: (cfg: Record<string, unknown>) => void
  ): Promise<void> {
    if (role !== "GM" || items.length === 0 || !OBR.isAvailable) {
      return;
    }
    await OBR.scene.items.updateItems(items, (drafts) => {
      for (const item of drafts) {
        const cfg = item.metadata[getPluginId("light")];
        if (isPlainObject(cfg)) {
          mutator(cfg);
        }
      }
    });
  }

  function createIconToggle(options: {
    iconSpec: SvgIconSpec;
    ariaLabel: string;
    pressed: boolean;
    describedBy?: string;
    onHoverOrFocus?: () => void;
    onClick: () => void;
  }): HTMLButtonElement {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ts-seg-btn";
    btn.setAttribute("aria-label", options.ariaLabel);
    btn.setAttribute("aria-pressed", options.pressed ? "true" : "false");
    if (options.describedBy) {
      btn.setAttribute("aria-describedby", options.describedBy);
    }
    btn.appendChild(createSvgIcon(options.iconSpec));
    if (options.onHoverOrFocus) {
      btn.addEventListener("mouseenter", options.onHoverOrFocus);
      btn.addEventListener("focus", options.onHoverOrFocus);
    }
    btn.addEventListener("click", options.onClick);
    return btn;
  }

  function render(): void {
    rangeControl?.destroy();
    rangeControl = null;
    applyDocumentLanguage(lang);
    lastRenderSig = computeLightStateSignature(
      items,
      role,
      lang,
      gridDpi,
      gridScale
    );

    const container = document.createElement("main");
    container.className = "ts-light-menu";

    const heading = document.createElement("h1");
    heading.className = "ts-sr-only";
    heading.textContent = t(lang, "lightSettings");
    container.appendChild(heading);

    if (role !== "GM") {
      const msg = document.createElement("p");
      msg.className = "ts-help-text";
      msg.textContent = t(lang, "gmOnly");
      container.appendChild(msg);
      rootEl!.replaceChildren(container);
      return;
    }

    if (!gridScale || !gridDpi || items.length === 0) {
      rootEl!.replaceChildren(container);
      return;
    }

    const firstConfig = parseLightConfig(items[0].metadata) ?? {};
    const values: Required<LightConfig> = {
      attenuationRadius: DEFAULT_ATTENUATION_RADIUS,
      sourceRadius: DEFAULT_SOURCE_RADIUS,
      falloff: DEFAULT_FALLOFF,
      innerAngle: 360,
      outerAngle: 360,
      lightType: "PRIMARY",
      rotation: 0,
      ...firstConfig,
    };

    const form = document.createElement("form");
    form.className = "ts-form";
    form.addEventListener("submit", (e) => e.preventDefault());

    const row1 = document.createElement("div");
    row1.className = "ts-grid-2";

    const mult = gridScale.parsed.multiplier || 5;
    const dpi = gridDpi;
    const digits = gridScale.parsed.digits ?? 0;

    rangeControl = createNumberInput({
      id: "ts-light-range",
      name: "attenuationRadius",
      label: t(lang, "range"),
      value: values.attenuationRadius,
      min: (MIN_RANGE_UNITS / mult) * dpi,
      max: (MAX_RANGE_UNITS / mult) * dpi,
      step: dpi,
      unit: gridScale.parsed.unit,
      debounceMs: 180,
      numberToText: (px) => `${((px / dpi) * mult).toFixed(digits)}`,
      textToNumber: (text) =>
        (parseFloat(text.replace(",", ".")) / mult) * dpi,
      onChange: (px) => {
        void updateSelectedLights((cfg) => {
          cfg.attenuationRadius = px;
        });
      },
    });
    row1.appendChild(rangeControl.element);

    const angleValue = values.outerAngle === 360 ? "FULL" : "HALF";
    const angleField = document.createElement("fieldset");
    angleField.className = "ts-field";
    const angleLegend = document.createElement("legend");
    angleLegend.className = "ts-field-label";
    angleLegend.textContent = t(lang, "angle");
    const angleSeg = document.createElement("div");
    angleSeg.className = "ts-seg-group";
    angleSeg.append(
      createIconToggle({
        iconSpec: ICON_LIGHT_FULL,
        ariaLabel: t(lang, "lightAngleFull"),
        pressed: angleValue === "FULL",
        onClick: () =>
          void updateSelectedLights((cfg) => {
            cfg.innerAngle = 360;
            cfg.outerAngle = 360;
          }),
      }),
      createIconToggle({
        iconSpec: ICON_LIGHT_HALF,
        ariaLabel: t(lang, "lightAngleCone"),
        pressed: angleValue === "HALF",
        onClick: () =>
          void updateSelectedLights((cfg) => {
            cfg.innerAngle = 45;
            cfg.outerAngle = 60;
          }),
      })
    );
    angleField.append(angleLegend, angleSeg);
    row1.appendChild(angleField);
    form.appendChild(row1);

    const row2 = document.createElement("div");
    row2.className = "ts-grid-2";

    const edgeValue = values.falloff > 1 ? "SOFT" : "HARD";
    const edgeField = document.createElement("fieldset");
    edgeField.className = "ts-field";
    const edgeLegend = document.createElement("legend");
    edgeLegend.className = "ts-field-label";
    edgeLegend.textContent = t(lang, "edge");
    const edgeSeg = document.createElement("div");
    edgeSeg.className = "ts-seg-group";
    edgeSeg.append(
      createIconToggle({
        iconSpec: ICON_LIGHT_HARD,
        ariaLabel: t(lang, "lightEdgeHard"),
        pressed: edgeValue === "HARD",
        onClick: () =>
          void updateSelectedLights((cfg) => {
            cfg.falloff = 0.2;
          }),
      }),
      createIconToggle({
        iconSpec: ICON_LIGHT_SOFT,
        ariaLabel: t(lang, "lightEdgeSoft"),
        pressed: edgeValue === "SOFT",
        onClick: () =>
          void updateSelectedLights((cfg) => {
            cfg.falloff = 1.5;
          }),
      })
    );
    edgeField.append(edgeLegend, edgeSeg);
    row2.appendChild(edgeField);

    const typeField = document.createElement("fieldset");
    typeField.className = "ts-field";
    const typeLegend = document.createElement("legend");
    typeLegend.className = "ts-field-label";
    typeLegend.textContent = t(lang, "type");
    const typeDesc = document.createElement("p");
    typeDesc.id = "ts-light-type-desc";
    typeDesc.className = "ts-help-text";
    typeDesc.textContent = t(
      lang,
      values.lightType === "SECONDARY"
        ? "lightSecondaryTooltip"
        : "lightPrimaryTooltip"
    );

    const typeSeg = document.createElement("div");
    typeSeg.className = "ts-seg-group";
    typeSeg.append(
      createIconToggle({
        iconSpec: ICON_LIGHT_PRIMARY,
        ariaLabel: t(lang, "lightTypePrimary"),
        pressed: values.lightType === "PRIMARY",
        describedBy: "ts-light-type-desc",
        onHoverOrFocus: () => {
          typeDesc.textContent = t(lang, "lightPrimaryTooltip");
        },
        onClick: () =>
          void updateSelectedLights((cfg) => {
            cfg.lightType = "PRIMARY";
          }),
      }),
      createIconToggle({
        iconSpec: ICON_LIGHT_SECONDARY,
        ariaLabel: t(lang, "lightTypeSecondary"),
        pressed: values.lightType === "SECONDARY",
        describedBy: "ts-light-type-desc",
        onHoverOrFocus: () => {
          typeDesc.textContent = t(lang, "lightSecondaryTooltip");
        },
        onClick: () =>
          void updateSelectedLights((cfg) => {
            cfg.lightType = "SECONDARY";
          }),
      })
    );
    typeField.append(typeLegend, typeSeg);
    row2.appendChild(typeField);
    form.append(row2, typeDesc);

    const actions = document.createElement("div");
    actions.className = "ts-actions";
    const isHalfAngle = angleValue === "HALF";
    if (isHalfAngle) {
      const rotBtn = document.createElement("button");
      rotBtn.type = "button";
      rotBtn.className = "ts-btn";
      const rotSpan = document.createElement("span");
      rotSpan.textContent = t(lang, "rotate");
      rotBtn.append(createSvgIcon(ICON_ROTATE), rotSpan);
      rotBtn.addEventListener("click", () => {
        void updateSelectedLights((cfg) => {
          const cur =
            typeof cfg.rotation === "number" && Number.isFinite(cfg.rotation)
              ? cfg.rotation
              : 0;
          cfg.rotation = (((cur + 90) % 360) + 360) % 360;
        });
      });
      actions.appendChild(rotBtn);
    }

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "ts-btn ts-btn--danger";
    const remSpan = document.createElement("span");
    remSpan.textContent = isHalfAngle ? t(lang, "remove") : t(lang, "removeLight");
    removeBtn.append(createSvgIcon(ICON_LIGHT_OFF), remSpan);
    removeBtn.addEventListener("click", async () => {
      if (role !== "GM" || !OBR.isAvailable) {
        return;
      }
      const sel = await OBR.player.getSelection();
      if (!sel || sel.length === 0) {
        return;
      }
      await OBR.scene.items.updateItems(sel, (drafts) => {
        for (const item of drafts) {
          delete item.metadata[getPluginId("light")];
        }
      });
    });
    actions.appendChild(removeBtn);
    form.appendChild(actions);

    container.appendChild(form);
    rootEl!.replaceChildren(container);
  }

  render();

  window.addEventListener("pagehide", () => {
    rangeControl?.flush();
  });

  if (!OBR.isAvailable) {
    return;
  }

  OBR.onReady(() => {
    void OBR.theme.getTheme().then(applyObrTheme);
    OBR.theme.onChange(applyObrTheme);

    void Promise.all([
      OBR.player.getRole(),
      OBR.player.getSelection(),
      OBR.scene.grid.getScale(),
      OBR.scene.grid.getDpi(),
      OBR.room.getMetadata(),
    ]).then(async ([actualRole, sel, scale, dpi, roomMeta]) => {
      role = actualRole;
      selection = sel ?? [];
      gridScale = scale;
      gridDpi = dpi;
      lang = resolveEffectiveLanguage(
        readRoomSettings(roomMeta),
        loadUserLanguagePref()
      );
      if (selection.length > 0) {
        items = await OBR.scene.items.getItems(selection);
      }
      render();
    });

    OBR.player.onChange(async (player) => {
      let changed = false;
      if (player.role !== role) {
        role = player.role;
        changed = true;
      }
      const nextSel = player.selection ?? [];
      if (nextSel.join(",") !== selection.join(",")) {
        selection = nextSel;
        items =
          selection.length > 0 ? await OBR.scene.items.getItems(selection) : [];
        changed = true;
      }
      if (changed) {
        render();
      }
    });

    OBR.scene.items.onChange((sceneItems) => {
      if (selection.length === 0) {
        return;
      }
      const selSet = new Set(selection);
      items = sceneItems.filter((item) => selSet.has(item.id));
      const nextSig = computeLightStateSignature(
        items,
        role,
        lang,
        gridDpi,
        gridScale
      );
      if (nextSig === lastRenderSig) {
        return;
      }
      if (rangeControl && document.activeElement === rangeControl.input) {
        const cfg = items[0] ? parseLightConfig(items[0].metadata) : null;
        if (cfg?.attenuationRadius !== undefined) {
          rangeControl.setValue(cfg.attenuationRadius);
        }
        lastRenderSig = nextSig;
        return;
      }
      render();
    });

    OBR.room.onMetadataChange((meta) => {
      lang = resolveEffectiveLanguage(
        readRoomSettings(meta),
        loadUserLanguagePref()
      );
      render();
    });

    OBR.broadcast.onMessage(SETTINGS_CHANGED_CHANNEL, () => {
      void OBR.room.getMetadata().then((meta) => {
        lang = resolveEffectiveLanguage(
          readRoomSettings(meta),
          loadUserLanguagePref()
        );
        render();
      });
    });
  });
}

initLightMenu();
