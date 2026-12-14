// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
import "../ui/theme.css";
import "./OpeningMenu.css";
import OBR from "@owlbear-rodeo/sdk";
import { t } from "../i18n/translations";
import {
  OPENING_ACTION_CHANNEL,
  OPENING_POPOVER_ID,
  PlayerOpeningAction,
} from "../types/Broadcast";
import {
  applyOpeningAction,
  deleteWallOpeningMetadata,
  isWindowKind,
  Opening,
  OpeningAction,
  OpeningDirection,
  OpeningKind,
  readOpenings,
  updateWallOpeningMetadata,
} from "../types/Opening";
import { Language } from "../types/Settings";
import {
  applyDocumentLanguage,
  applyObrTheme,
  createSvgIcon,
  SvgIconSpec,
} from "../ui/dom";

const STROKE_BASE = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: "2",
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

const ICON_DOOR_TITLE: SvgIconSpec = {
  ...STROKE_BASE,
  children: [
    { tag: "path", attrs: { d: "M13 4H6a1 1 0 0 0-1 1v15" } },
    { tag: "path", attrs: { d: "M3 20h18" } },
    { tag: "path", attrs: { d: "M13 4v16l6-2V6l-6-2Z" } },
    {
      tag: "circle",
      attrs: {
        cx: "15.5",
        cy: "12",
        r: "0.8",
        fill: "currentColor",
        stroke: "none",
      },
    },
  ],
};

const ICON_WINDOW_TITLE: SvgIconSpec = {
  ...STROKE_BASE,
  children: [
    {
      tag: "rect",
      attrs: { x: "4", y: "4", width: "16", height: "16", rx: "1.5" },
    },
    { tag: "path", attrs: { d: "M12 4v16" } },
    { tag: "path", attrs: { d: "M4 12h16" } },
  ],
};

const ICON_DOOR_OPEN: SvgIconSpec = {
  ...STROKE_BASE,
  children: [
    { tag: "path", attrs: { d: "M11 4H6a1 1 0 0 0-1 1v15" } },
    { tag: "path", attrs: { d: "M3 20h18" } },
    { tag: "path", attrs: { d: "M11 4v16l7-2.2V6.2L11 4Z" } },
    { tag: "path", attrs: { d: "M18 14h2.5" } },
    { tag: "path", attrs: { d: "m19 12.5 1.5 1.5-1.5 1.5" } },
  ],
};

const ICON_DOOR_CLOSED: SvgIconSpec = {
  ...STROKE_BASE,
  children: [
    { tag: "rect", attrs: { x: "6", y: "4", width: "12", height: "16", rx: "1" } },
    { tag: "path", attrs: { d: "M3 20h18" } },
    {
      tag: "circle",
      attrs: {
        cx: "15",
        cy: "12",
        r: "1",
        fill: "currentColor",
        stroke: "none",
      },
    },
  ],
};

const ICON_EYE_OPEN: SvgIconSpec = {
  ...STROKE_BASE,
  children: [
    { tag: "path", attrs: { d: "M2 12s3.8-6 10-6 10 6 10 6-3.8 6-10 6-10-6-10-6Z" } },
    { tag: "circle", attrs: { cx: "12", cy: "12", r: "2.6" } },
  ],
};

const ICON_EYE_CLOSED: SvgIconSpec = {
  ...STROKE_BASE,
  children: [
    {
      tag: "path",
      attrs: {
        d: "M17.94 17.94A10.6 10.6 0 0 1 12 19c-6.2 0-10-7-10-7a18.2 18.2 0 0 1 5.06-5.94",
      },
    },
    {
      tag: "path",
      attrs: {
        d: "M9.9 5.24A9.8 9.8 0 0 1 12 5c6.2 0 10 7 10 7a18.2 18.2 0 0 1-2.66 3.74",
      },
    },
    { tag: "path", attrs: { d: "m3 3 18 18" } },
  ],
};

const ICON_PASSAGE_OPEN: SvgIconSpec = {
  ...STROKE_BASE,
  children: [
    { tag: "circle", attrs: { cx: "13", cy: "5.5", r: "1.5" } },
    { tag: "path", attrs: { d: "m10 19 2-5.5 2.5 2.5V20" } },
    { tag: "path", attrs: { d: "m9 11 3-2.5 3.5 1.5L18 9" } },
    { tag: "path", attrs: { d: "M5 4v16" } },
  ],
};

const ICON_PASSAGE_BLOCKED: SvgIconSpec = {
  ...STROKE_BASE,
  children: [
    { tag: "circle", attrs: { cx: "12", cy: "12", r: "8" } },
    { tag: "path", attrs: { d: "m7.5 16.5 9-9" } },
  ],
};

const ICON_LOCK_LOCKED: SvgIconSpec = {
  ...STROKE_BASE,
  children: [
    { tag: "rect", attrs: { x: "5", y: "11", width: "14", height: "9", rx: "2" } },
    { tag: "path", attrs: { d: "M8 11V7a4 4 0 0 1 8 0v4" } },
  ],
};

const ICON_LOCK_UNLOCKED: SvgIconSpec = {
  ...STROKE_BASE,
  children: [
    { tag: "rect", attrs: { x: "5", y: "11", width: "14", height: "9", rx: "2" } },
    { tag: "path", attrs: { d: "M8 11V7a4 4 0 0 1 7.6-1.7" } },
  ],
};

const ICON_TRASH: SvgIconSpec = {
  ...STROKE_BASE,
  children: [
    { tag: "path", attrs: { d: "M4 7h16" } },
    { tag: "path", attrs: { d: "M9 7V4h6v3" } },
    { tag: "path", attrs: { d: "M6 7l1 13h10l1-13" } },
    { tag: "path", attrs: { d: "M10 11v5" } },
    { tag: "path", attrs: { d: "M14 11v5" } },
  ],
};

const ICON_DIR_BOTH: SvgIconSpec = {
  ...STROKE_BASE,
  strokeWidth: "2.2",
  children: [
    { tag: "path", attrs: { d: "M12 4v16" } },
    { tag: "path", attrs: { d: "m8 8 4-4 4 4" } },
    { tag: "path", attrs: { d: "m8 16 4 4 4-4" } },
  ],
};

const ICON_DIR_UP: SvgIconSpec = {
  ...STROKE_BASE,
  strokeWidth: "2.2",
  children: [
    { tag: "path", attrs: { d: "M12 19V5" } },
    { tag: "path", attrs: { d: "m7 10 5-5 5 5" } },
  ],
};

const ICON_DIR_DOWN: SvgIconSpec = {
  ...STROKE_BASE,
  strokeWidth: "2.2",
  children: [
    { tag: "path", attrs: { d: "M12 5v14" } },
    { tag: "path", attrs: { d: "m7 14 5 5 5-5" } },
  ],
};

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
  iconSpec: SvgIconSpec;
  iconExtraClass?: string;
  label: string;
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
}): HTMLButtonElement {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = options.className;
  if (options.disabled) {
    btn.disabled = true;
  }
  if (options.pressed !== undefined) {
    btn.setAttribute("aria-pressed", options.pressed ? "true" : "false");
  }
  const span = document.createElement("span");
  span.className = "ts-btn-label";
  span.textContent = options.label;
  btn.append(
    createSvgIcon(options.iconSpec, options.iconExtraClass ?? ""),
    span
  );
  btn.addEventListener("click", options.onClick);
  return btn;
}

const OPTIMISTIC_LOCK_MS = 1000;

function initOpeningMenu(): void {
  const rootEl = document.getElementById("root");
  if (!rootEl) {
    return;
  }

  const params = new URLSearchParams(window.location.search);
  const wallId = params.get("wallId") ?? "";
  const openingId = params.get("openingId") ?? "";
  const lang: Language = params.get("lang") === "ru" ? "ru" : "en";
  applyDocumentLanguage(lang);

  // Never trust URL ?role=GM for authorization; start as PLAYER until OBR.player.getRole resolves.
  let role: "GM" | "PLAYER" = "PLAYER";
  let currentOpening = getInitialSnapshot(params);
  let menuContainer: HTMLElement | null = null;
  let lastReportedHeight = 0;
  let pendingOptimisticUntil = 0;
  let expectedStateSignature = "";
  let optimisticRollbackTimer: number | null = null;

  function stateSignature(op: Opening): string {
    return `${op.open ? 1 : 0}:${op.passable ? 1 : 0}:${op.locked ? 1 : 0}:${op.secret ? 1 : 0}:${op.direction}`;
  }

  function clearOptimisticRollback(): void {
    if (optimisticRollbackTimer !== null) {
      window.clearTimeout(optimisticRollbackTimer);
      optimisticRollbackTimer = null;
    }
  }

  function scheduleOptimisticRollback(): void {
    clearOptimisticRollback();
    optimisticRollbackTimer = window.setTimeout(() => {
      optimisticRollbackTimer = null;
      if (!OBR.isAvailable || Date.now() < pendingOptimisticUntil) {
        return;
      }
      pendingOptimisticUntil = 0;
      void OBR.scene.items.getItems([wallId]).then((items) => {
        const wall = items[0];
        const match = wall
          ? readOpenings(wall.metadata).find((o) => o.id === openingId) ?? null
          : null;
        if (match && (!currentOpening || stateSignature(match) !== stateSignature(currentOpening))) {
          currentOpening = match;
          render();
        }
      });
    }, OPTIMISTIC_LOCK_MS + 50);
  }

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
        expectedStateSignature = stateSignature(currentOpening);
        pendingOptimisticUntil = Date.now() + OPTIMISTIC_LOCK_MS;
        scheduleOptimisticRollback();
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
      expectedStateSignature = stateSignature(currentOpening);
      pendingOptimisticUntil = Date.now() + OPTIMISTIC_LOCK_MS;
      scheduleOptimisticRollback();
      render();
    }

    await updateWallOpeningMetadata(wallId, openingId, action, "GM");
  }

  async function handleDelete(): Promise<void> {
    if (role !== "GM") {
      return;
    }
    await deleteWallOpeningMetadata(wallId, openingId);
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

    const container = document.createElement("main");
    container.className = "ts-menu";

    const title = document.createElement("h1");
    title.className = "ts-title";
    const titleSpan = document.createElement("span");
    titleSpan.textContent = t(lang, windowType ? "window" : "door");
    title.append(
      createSvgIcon(windowType ? ICON_WINDOW_TITLE : ICON_DOOR_TITLE),
      titleSpan
    );
    container.appendChild(title);

    if (windowType) {
      const col = document.createElement("div");
      col.className = "ts-col";
      col.appendChild(
        createButton({
          className: `ts-btn ${opening.open ? "ts-btn--primary" : ""}`,
          iconSpec: opening.open ? ICON_EYE_OPEN : ICON_EYE_CLOSED,
          label: t(lang, opening.open ? "sightOpen" : "sightClosed"),
          pressed: opening.open,
          onClick: () => void handleAction("toggle-sight"),
        })
      );
      col.appendChild(
        createButton({
          className: `ts-btn ${
            opening.open && opening.passable ? "ts-btn--success" : ""
          }`,
          iconSpec:
            opening.open && opening.passable
              ? ICON_PASSAGE_OPEN
              : ICON_PASSAGE_BLOCKED,
          label: t(lang, opening.passable ? "passageOpen" : "passageBlocked"),
          pressed: opening.open && opening.passable,
          disabled: !opening.open,
          onClick: () => void handleAction("toggle-passage"),
        })
      );
      container.appendChild(col);
    } else {
      container.appendChild(
        createButton({
          className: `ts-btn ${opening.open ? "ts-btn--success" : ""}`,
          iconSpec: opening.open ? ICON_DOOR_OPEN : ICON_DOOR_CLOSED,
          label: t(lang, opening.open ? "open" : "closed"),
          pressed: opening.open,
          onClick: () => void handleAction("toggle-open"),
        })
      );
    }

    if (role === "GM") {
      const dirGroup = document.createElement("fieldset");
      dirGroup.className = "ts-dir-group";

      const dirLabel = document.createElement("legend");
      dirLabel.className = "ts-dir-label";
      dirLabel.textContent = t(lang, "direction");
      dirGroup.appendChild(dirLabel);

      const dirRow = document.createElement("div");
      dirRow.className = "ts-seg";

      const dirSpecs: {
        dir: OpeningDirection;
        action: OpeningAction;
        labelKey: "directionBoth" | "directionUp" | "directionDown";
        iconSpec: SvgIconSpec;
      }[] = [
        {
          dir: "both",
          action: "set-direction-both",
          labelKey: "directionBoth",
          iconSpec: ICON_DIR_BOTH,
        },
        {
          dir: "up",
          action: "set-direction-up",
          labelKey: "directionUp",
          iconSpec: ICON_DIR_UP,
        },
        {
          dir: "down",
          action: "set-direction-down",
          labelKey: "directionDown",
          iconSpec: ICON_DIR_DOWN,
        },
      ];

      for (const spec of dirSpecs) {
        const active = opening.direction === spec.dir;
        dirRow.appendChild(
          createButton({
            className: `ts-seg-btn ${active ? "ts-seg-btn--active" : ""}`,
            iconSpec: spec.iconSpec,
            iconExtraClass: "ts-icon--sm",
            label: t(lang, spec.labelKey),
            pressed: active,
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
          iconSpec: opening.locked ? ICON_LOCK_LOCKED : ICON_LOCK_UNLOCKED,
          label: t(lang, opening.locked ? "locked" : "unlocked"),
          pressed: opening.locked,
          onClick: () => void handleAction("toggle-locked"),
        })
      );
      gmRow.appendChild(
        createButton({
          className: `ts-btn ${opening.secret ? "ts-btn--secondary" : ""}`,
          iconSpec: opening.secret ? ICON_EYE_CLOSED : ICON_EYE_OPEN,
          label: t(lang, opening.secret ? "secret" : "visible"),
          pressed: opening.secret,
          onClick: () => void handleAction("toggle-secret"),
        })
      );
      container.appendChild(gmRow);

      container.appendChild(
        createButton({
          className: "ts-btn ts-btn--danger",
          iconSpec: ICON_TRASH,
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

    void OBR.theme.getTheme().then(applyObrTheme);
    OBR.theme.onChange(applyObrTheme);

    const syncFromWall = (found: Opening | null) => {
      if (!found || (role === "PLAYER" && (found.secret || found.locked))) {
        void OBR.popover.close(OPENING_POPOVER_ID);
        return;
      }
      if (Date.now() < pendingOptimisticUntil) {
        if (stateSignature(found) !== expectedStateSignature) {
          return;
        }
        pendingOptimisticUntil = 0;
        clearOptimisticRollback();
      } else {
        clearOptimisticRollback();
      }
      currentOpening = found;
      render();
    };

    void Promise.all([
      OBR.player.getRole(),
      OBR.scene.items.getItems([wallId]),
    ]).then(([actualRole, items]) => {
      role = actualRole;
      const wall = items[0];
      const match = wall
        ? readOpenings(wall.metadata).find((o) => o.id === openingId) ?? null
        : null;
      syncFromWall(match);
    });

    OBR.player.onChange((player) => {
      if (player.role !== role) {
        role = player.role;
        if (
          role === "PLAYER" &&
          currentOpening &&
          (currentOpening.secret || currentOpening.locked)
        ) {
          void OBR.popover.close(OPENING_POPOVER_ID);
          return;
        }
        render();
      }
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
