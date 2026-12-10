// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import "./OpeningMenu.css";
import OBR, { Theme } from "@owlbear-rodeo/sdk";
import { t } from "../i18n/translations";
import {
  OPENING_ACTION_CHANNEL,
  OPENING_POPOVER_ID,
  PlayerOpeningAction,
} from "../types/Broadcast";
import {
  applyOpeningAction,
  isWindowKind,
  Opening,
  OpeningAction,
  OpeningDirection,
  OpeningKind,
  readOpenings,
} from "../types/Opening";
import { Language } from "../types/Settings";
import { getPluginId } from "../util/getPluginId";

const ICON_DOOR_TITLE =
  '<svg class="ts-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 4H6a1 1 0 0 0-1 1v15"/><path d="M3 20h18"/><path d="M13 4v16l6-2V6l-6-2Z"/><circle cx="15.5" cy="12" r="0.8" fill="currentColor" stroke="none"/></svg>';

const ICON_WINDOW_TITLE =
  '<svg class="ts-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M12 4v16"/><path d="M4 12h16"/></svg>';

const ICON_DOOR_OPEN =
  '<svg class="ts-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H6a1 1 0 0 0-1 1v15"/><path d="M3 20h18"/><path d="M11 4v16l7-2.2V6.2L11 4Z"/><path d="M18 14h2.5"/><path d="m19 12.5 1.5 1.5-1.5 1.5"/></svg>';

const ICON_DOOR_CLOSED =
  '<svg class="ts-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="4" width="12" height="16" rx="1"/><path d="M3 20h18"/><circle cx="15" cy="12" r="1" fill="currentColor" stroke="none"/></svg>';

const ICON_EYE_OPEN =
  '<svg class="ts-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.8-6 10-6 10 6 10 6-3.8 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.6"/></svg>';

const ICON_EYE_CLOSED =
  '<svg class="ts-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.6 10.6 0 0 1 12 19c-6.2 0-10-7-10-7a18.2 18.2 0 0 1 5.06-5.94"/><path d="M9.9 5.24A9.8 9.8 0 0 1 12 5c6.2 0 10 7 10 7a18.2 18.2 0 0 1-2.66 3.74"/><path d="m3 3 18 18"/></svg>';

const ICON_PASSAGE_OPEN =
  '<svg class="ts-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="13" cy="5.5" r="1.5"/><path d="m10 19 2-5.5 2.5 2.5V20"/><path d="m9 11 3-2.5 3.5 1.5L18 9"/><path d="M5 4v16"/></svg>';

const ICON_PASSAGE_BLOCKED =
  '<svg class="ts-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><path d="m7.5 16.5 9-9"/></svg>';

const ICON_LOCK_LOCKED =
  '<svg class="ts-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';

const ICON_LOCK_UNLOCKED =
  '<svg class="ts-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.6-1.7"/></svg>';

const ICON_TRASH =
  '<svg class="ts-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v5"/><path d="M14 11v5"/></svg>';

const ICON_DIR_BOTH =
  '<svg class="ts-icon ts-icon--sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v16"/><path d="m8 8 4-4 4 4"/><path d="m8 16 4 4 4-4"/></svg>';

const ICON_DIR_UP =
  '<svg class="ts-icon ts-icon--sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5"/><path d="m7 10 5-5 5 5"/></svg>';

const ICON_DIR_DOWN =
  '<svg class="ts-icon ts-icon--sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14"/><path d="m7 14 5 5 5-5"/></svg>';

function applyThemeCssVariables(theme: Theme): void {
  const root = document.documentElement.style;
  const isLight = theme.mode === "LIGHT";
  root.setProperty("--ts-bg", theme.background.paper);
  root.setProperty("--ts-text", theme.text.primary);
  root.setProperty("--ts-text-muted", theme.text.secondary);
  root.setProperty(
    "--ts-border",
    isLight ? "rgba(0, 0, 0, 0.22)" : "rgba(255, 255, 255, 0.22)"
  );
  root.setProperty(
    "--ts-surface",
    isLight ? "rgba(0, 0, 0, 0.04)" : "rgba(255, 255, 255, 0.05)"
  );
  root.setProperty(
    "--ts-surface-hover",
    isLight ? "rgba(0, 0, 0, 0.09)" : "rgba(255, 255, 255, 0.12)"
  );
  root.setProperty("--ts-primary", theme.primary.main);
  root.setProperty("--ts-primary-text", theme.primary.contrastText);
  root.setProperty("--ts-secondary", theme.secondary.main);
  root.setProperty("--ts-secondary-text", theme.secondary.contrastText);
}

function parseDirectionParam(value: string | null): OpeningDirection {
  if (value === "up" || value === "down" || value === "both") {
    return value;
  }
  return "both";
}

function getInitialSnapshot(params: URLSearchParams): Opening | null {
  const id = params.get("openingId") ?? "";
  const rawKind = params.get("kind");
  const kind: OpeningKind | null =
    rawKind === "door" || rawKind === "window" ? rawKind : null;
  if (!id || !kind) {
    return null;
  }
  return {
    id,
    kind,
    start: { distance: 0, index: 0 },
    end: { distance: 0, index: 0 },
    open: params.get("open") === "1",
    passable: params.get("passable") === "1",
    locked: params.get("locked") === "1",
    secret: params.get("secret") === "1",
    direction: parseDirectionParam(params.get("dir")),
  };
}

function createButton(options: {
  className: string;
  iconSvg: string;
  label: string;
  disabled?: boolean;
  onClick: () => void;
}): HTMLButtonElement {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = options.className;
  if (options.disabled) {
    btn.disabled = true;
  }
  btn.innerHTML = `${options.iconSvg}<span class="ts-btn-label"></span>`;
  const span = btn.querySelector(".ts-btn-label");
  if (span) {
    span.textContent = options.label;
  }
  btn.addEventListener("click", options.onClick);
  return btn;
}

function initOpeningMenu(): void {
  const rootEl = document.getElementById("root");
  if (!rootEl) {
    return;
  }

  const params = new URLSearchParams(window.location.search);
  const wallId = params.get("wallId") ?? "";
  const openingId = params.get("openingId") ?? "";
  const role: "GM" | "PLAYER" =
    params.get("role") === "GM" ? "GM" : "PLAYER";
  const lang: Language = params.get("lang") === "ru" ? "ru" : "en";

  let currentOpening = getInitialSnapshot(params);
  let menuContainer: HTMLDivElement | null = null;
  let lastReportedHeight = 0;

  function syncPopoverHeight(): void {
    if (!menuContainer || !OBR.isAvailable) {
      return;
    }
    const measured = Math.ceil(menuContainer.getBoundingClientRect().height);
    if (measured > 0 && measured !== lastReportedHeight) {
      lastReportedHeight = measured;
      OBR.onReady(() => {
        void OBR.popover.setHeight(OPENING_POPOVER_ID, measured);
      });
    }
  }

  async function handleAction(action: OpeningAction): Promise<void> {
    if (!currentOpening) {
      return;
    }

    if (role === "PLAYER") {
      if (
        action === "toggle-open" ||
        action === "toggle-sight" ||
        action === "toggle-passage"
      ) {
        const optimistic = applyOpeningAction(currentOpening, action, "PLAYER");
        if (!optimistic.changed) {
          return;
        }
        currentOpening = optimistic.opening;
        render();
        const msgAction: PlayerOpeningAction = action;
        await OBR.broadcast.sendMessage(
          OPENING_ACTION_CHANNEL,
          { wallId, openingId, action: msgAction },
          { destination: "REMOTE" }
        );
      }
      return;
    }

    const optimistic = applyOpeningAction(currentOpening, action, "GM");
    if (optimistic.changed) {
      currentOpening = optimistic.opening;
      render();
    }

    await OBR.scene.items.updateItems([wallId], (drafts) => {
      const wall = drafts[0];
      if (!wall) {
        return;
      }
      const openings = readOpenings(wall.metadata);
      const index = openings.findIndex((o) => o.id === openingId);
      if (index < 0) {
        return;
      }
      const result = applyOpeningAction(openings[index], action, "GM");
      if (result.changed) {
        openings[index] = result.opening;
        wall.metadata[getPluginId("openings")] = openings;
      }
    });
  }

  async function handleDelete(): Promise<void> {
    if (role !== "GM") {
      return;
    }
    await OBR.scene.items.updateItems([wallId], (drafts) => {
      const wall = drafts[0];
      if (!wall) {
        return;
      }
      const openings = readOpenings(wall.metadata);
      const next = openings.filter((o) => o.id !== openingId);
      if (next.length !== openings.length) {
        wall.metadata[getPluginId("openings")] = next;
      }
    });
    await OBR.popover.close(OPENING_POPOVER_ID);
  }

  function render(): void {
    rootEl!.replaceChildren();
    if (!currentOpening) {
      menuContainer = null;
      return;
    }

    const opening = currentOpening;
    const windowType = isWindowKind(opening.kind);

    const container = document.createElement("div");
    container.className = "ts-menu";

    const title = document.createElement("div");
    title.className = "ts-title";
    title.innerHTML = `${windowType ? ICON_WINDOW_TITLE : ICON_DOOR_TITLE}<span></span>`;
    const titleSpan = title.querySelector("span");
    if (titleSpan) {
      titleSpan.textContent = t(lang, windowType ? "window" : "door");
    }
    container.appendChild(title);

    if (windowType) {
      const col = document.createElement("div");
      col.className = "ts-col";
      col.appendChild(
        createButton({
          className: `ts-btn ${opening.open ? "ts-btn--primary" : ""}`,
          iconSvg: opening.open ? ICON_EYE_OPEN : ICON_EYE_CLOSED,
          label: t(lang, opening.open ? "sightOpen" : "sightClosed"),
          onClick: () => void handleAction("toggle-sight"),
        })
      );
      col.appendChild(
        createButton({
          className: `ts-btn ${
            opening.open && opening.passable ? "ts-btn--success" : ""
          }`,
          iconSvg:
            opening.open && opening.passable
              ? ICON_PASSAGE_OPEN
              : ICON_PASSAGE_BLOCKED,
          label: t(lang, opening.passable ? "passageOpen" : "passageBlocked"),
          disabled: !opening.open,
          onClick: () => void handleAction("toggle-passage"),
        })
      );
      container.appendChild(col);
    } else {
      container.appendChild(
        createButton({
          className: `ts-btn ${opening.open ? "ts-btn--success" : ""}`,
          iconSvg: opening.open ? ICON_DOOR_OPEN : ICON_DOOR_CLOSED,
          label: t(lang, opening.open ? "open" : "closed"),
          onClick: () => void handleAction("toggle-open"),
        })
      );
    }

    if (role === "GM") {
      const dirGroup = document.createElement("div");
      dirGroup.className = "ts-dir-group";

      const dirLabel = document.createElement("div");
      dirLabel.className = "ts-dir-label";
      dirLabel.textContent = t(lang, "direction");
      dirGroup.appendChild(dirLabel);

      const dirRow = document.createElement("div");
      dirRow.className = "ts-seg";

      const dirSpecs: {
        dir: OpeningDirection;
        action: OpeningAction;
        labelKey: "directionBoth" | "directionUp" | "directionDown";
        icon: string;
      }[] = [
        {
          dir: "both",
          action: "set-direction-both",
          labelKey: "directionBoth",
          icon: ICON_DIR_BOTH,
        },
        {
          dir: "up",
          action: "set-direction-up",
          labelKey: "directionUp",
          icon: ICON_DIR_UP,
        },
        {
          dir: "down",
          action: "set-direction-down",
          labelKey: "directionDown",
          icon: ICON_DIR_DOWN,
        },
      ];

      for (const spec of dirSpecs) {
        const active = opening.direction === spec.dir;
        dirRow.appendChild(
          createButton({
            className: `ts-seg-btn ${active ? "ts-seg-btn--active" : ""}`,
            iconSvg: spec.icon,
            label: t(lang, spec.labelKey),
            onClick: () => void handleAction(spec.action),
          })
        );
      }

      dirGroup.appendChild(dirRow);
      container.appendChild(dirGroup);

      const divider = document.createElement("div");
      divider.className = "ts-divider";
      container.appendChild(divider);

      const gmRow = document.createElement("div");
      gmRow.className = "ts-row";
      gmRow.appendChild(
        createButton({
          className: `ts-btn ${opening.locked ? "ts-btn--warning" : ""}`,
          iconSvg: opening.locked ? ICON_LOCK_LOCKED : ICON_LOCK_UNLOCKED,
          label: t(lang, opening.locked ? "locked" : "unlocked"),
          onClick: () => void handleAction("toggle-locked"),
        })
      );
      gmRow.appendChild(
        createButton({
          className: `ts-btn ${opening.secret ? "ts-btn--secondary" : ""}`,
          iconSvg: opening.secret ? ICON_EYE_CLOSED : ICON_EYE_OPEN,
          label: t(lang, opening.secret ? "secret" : "visible"),
          onClick: () => void handleAction("toggle-secret"),
        })
      );
      container.appendChild(gmRow);

      container.appendChild(
        createButton({
          className: "ts-btn ts-btn--danger",
          iconSvg: ICON_TRASH,
          label: t(lang, "delete"),
          onClick: () => void handleDelete(),
        })
      );
    }

    rootEl!.appendChild(container);
    menuContainer = container;
    syncPopoverHeight();
  }

  render();

  if (typeof ResizeObserver !== "undefined") {
    const observer = new ResizeObserver(() => syncPopoverHeight());
    observer.observe(rootEl);
  }

  if (!OBR.isAvailable) {
    return;
  }

  OBR.onReady(() => {
    if (!wallId || !openingId) {
      void OBR.popover.close(OPENING_POPOVER_ID);
      return;
    }

    void OBR.theme.getTheme().then(applyThemeCssVariables);
    OBR.theme.onChange(applyThemeCssVariables);

    const syncFromWall = (found: Opening | null) => {
      if (!found || (role === "PLAYER" && (found.secret || found.locked))) {
        void OBR.popover.close(OPENING_POPOVER_ID);
        return;
      }
      currentOpening = found;
      render();
    };

    void OBR.scene.items.getItems([wallId]).then((items) => {
      const wall = items[0];
      const match = wall
        ? readOpenings(wall.metadata).find((o) => o.id === openingId) ?? null
        : null;
      syncFromWall(match);
    });

    OBR.scene.items.onChange((items) => {
      const wall = items.find((item) => item.id === wallId);
      const match = wall
        ? readOpenings(wall.metadata).find((o) => o.id === openingId) ?? null
        : null;
      syncFromWall(match);
    });
  });
}

initOpeningMenu();
