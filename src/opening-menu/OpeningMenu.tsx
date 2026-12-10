// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { useEffect, useMemo, useRef, useState } from "react";
import OBR, { Theme } from "@owlbear-rodeo/sdk";
import { sendOpeningAction } from "../background/interaction/BroadcastController";
import { OPENING_POPOVER_ID } from "../background/interaction/PlayerInteractionController";
import { t } from "../i18n/translations";
import { PlayerOpeningAction } from "../types/Broadcast";
import {
  applyOpeningAction,
  isWindowKind,
  Opening,
  OpeningAction,
  OpeningKind,
  readOpenings,
} from "../types/Opening";
import { Language } from "../types/Settings";
import { getPluginId } from "../util/getPluginId";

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
  };
}

export function OpeningMenu() {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const wallId = params.get("wallId") ?? "";
  const openingId = params.get("openingId") ?? "";
  const role: "GM" | "PLAYER" =
    params.get("role") === "GM" ? "GM" : "PLAYER";
  const lang: Language = params.get("lang") === "ru" ? "ru" : "en";

  const [opening, setOpening] = useState<Opening | null>(() =>
    getInitialSnapshot(params)
  );
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!OBR.isAvailable) {
      return;
    }

    let mounted = true;
    let unsubTheme: VoidFunction | undefined;
    let unsubItems: VoidFunction | undefined;

    OBR.onReady(() => {
      if (!mounted) {
        return;
      }

      if (!wallId || !openingId) {
        void OBR.popover.close(OPENING_POPOVER_ID);
        return;
      }

      void OBR.theme.getTheme().then((theme) => {
        if (mounted) {
          applyThemeCssVariables(theme);
        }
      });
      unsubTheme = OBR.theme.onChange(applyThemeCssVariables);

      const syncFromWall = (found: Opening | null) => {
        if (!mounted) {
          return;
        }
        if (!found || (role === "PLAYER" && (found.secret || found.locked))) {
          void OBR.popover.close(OPENING_POPOVER_ID);
          return;
        }
        setOpening(found);
      };

      void OBR.scene.items.getItems([wallId]).then((items) => {
        const wall = items[0];
        const match = wall
          ? readOpenings(wall.metadata).find((o) => o.id === openingId) ?? null
          : null;
        syncFromWall(match);
      });

      unsubItems = OBR.scene.items.onChange((items) => {
        const wall = items.find((item) => item.id === wallId);
        const match = wall
          ? readOpenings(wall.metadata).find((o) => o.id === openingId) ?? null
          : null;
        syncFromWall(match);
      });
    });

    return () => {
      mounted = false;
      unsubTheme?.();
      unsubItems?.();
    };
  }, [wallId, openingId, role]);

  useEffect(() => {
    const el = rootRef.current;
    if (!el || !OBR.isAvailable) {
      return;
    }

    const syncHeight = () => {
      const measured = Math.ceil(el.getBoundingClientRect().height);
      if (measured > 0) {
        OBR.onReady(() => {
          void OBR.popover.setHeight(OPENING_POPOVER_ID, measured);
        });
      }
    };

    syncHeight();
    const observer = new ResizeObserver(syncHeight);
    observer.observe(el);
    return () => observer.disconnect();
  }, [opening]);

  async function handleAction(action: OpeningAction) {
    if (!opening) {
      return;
    }

    if (role === "PLAYER") {
      if (
        action === "toggle-open" ||
        action === "toggle-sight" ||
        action === "toggle-passage"
      ) {
        const optimistic = applyOpeningAction(opening, action, "PLAYER");
        if (!optimistic.changed) {
          return;
        }
        setOpening(optimistic.opening);
        const msgAction: PlayerOpeningAction = action;
        await sendOpeningAction({ wallId, openingId, action: msgAction });
      }
      return;
    }

    const optimistic = applyOpeningAction(opening, action, "GM");
    if (optimistic.changed) {
      setOpening(optimistic.opening);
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

  async function handleDelete() {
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

  if (!opening) {
    return null;
  }

  const windowType = isWindowKind(opening.kind);

  return (
    <div className="ts-menu" ref={rootRef}>
      <div className="ts-title">
        {t(lang, windowType ? "window" : "door")}
      </div>

      {windowType ? (
        <div className="ts-col">
          <button
            type="button"
            className={`ts-btn ${opening.open ? "ts-btn--primary" : ""}`}
            onClick={() => void handleAction("toggle-sight")}
          >
            {t(lang, "sight")}: {t(lang, opening.open ? "open" : "closed")}
          </button>
          <button
            type="button"
            disabled={!opening.open}
            className={`ts-btn ${
              opening.open && opening.passable ? "ts-btn--success" : ""
            }`}
            onClick={() => void handleAction("toggle-passage")}
          >
            {t(lang, "passage")}:{" "}
            {t(lang, opening.passable ? "passable" : "blocked")}
          </button>
        </div>
      ) : (
        <button
          type="button"
          className={`ts-btn ${opening.open ? "ts-btn--success" : ""}`}
          onClick={() => void handleAction("toggle-open")}
        >
          {t(lang, "state")}: {t(lang, opening.open ? "open" : "closed")}
        </button>
      )}

      {role === "GM" && (
        <>
          <div className="ts-divider" />
          <div className="ts-row">
            <button
              type="button"
              className={`ts-btn ${opening.locked ? "ts-btn--warning" : ""}`}
              onClick={() => void handleAction("toggle-locked")}
            >
              {t(lang, opening.locked ? "locked" : "unlocked")}
            </button>
            <button
              type="button"
              className={`ts-btn ${opening.secret ? "ts-btn--secondary" : ""}`}
              onClick={() => void handleAction("toggle-secret")}
            >
              {t(lang, opening.secret ? "secret" : "visible")}
            </button>
          </div>
          <button
            type="button"
            className="ts-btn ts-btn--danger"
            onClick={() => void handleDelete()}
          >
            {t(lang, "delete")}
          </button>
        </>
      )}
    </div>
  );
}
