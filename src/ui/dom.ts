// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
import { Theme } from "@owlbear-rodeo/sdk";
import { Language } from "../types/Settings";

const SVG_NS = "http://www.w3.org/2000/svg";

export type SvgChildSpec =
  | { tag: "path"; attrs: Record<string, string> }
  | { tag: "rect"; attrs: Record<string, string> }
  | { tag: "circle"; attrs: Record<string, string> }
  | { tag: "g"; children: SvgChildSpec[] };

export interface SvgIconSpec {
  viewBox: string;
  children: SvgChildSpec[];
  fill?: string;
  stroke?: string;
  strokeWidth?: string;
  strokeLinecap?: string;
  strokeLinejoin?: string;
}

const SAFE_COLOR_RE =
  /^((#[0-9a-fA-F]{3,4}|#[0-9a-fA-F]{6}|#[0-9a-fA-F]{8})|(rgb|rgba|hsl|hsla|oklch|oklab)\([0-9a-zA-Z.%\s,/+-]+\))$/;

export function isSafeCssColor(value: string): boolean {
  const trimmed = value.trim();
  if (!SAFE_COLOR_RE.test(trimmed)) {
    return false;
  }
  if (typeof CSS !== "undefined" && typeof CSS.supports === "function") {
    return CSS.supports("color", trimmed);
  }
  return true;
}

export function applyObrTheme(theme: Theme): void {
  const root = document.documentElement.style;
  const isLight = theme.mode === "LIGHT";
  root.colorScheme = isLight ? "light" : "dark";

  if (isSafeCssColor(theme.background.paper)) {
    root.setProperty("--ts-bg", theme.background.paper);
  } else if (isSafeCssColor(theme.background.default)) {
    root.setProperty("--ts-bg", theme.background.default);
  }
  root.setProperty(
    "--ts-bg-elevated",
    isLight
      ? "var(--ts-bg)"
      : "color-mix(in srgb, var(--ts-bg) 86%, white)"
  );
  if (isSafeCssColor(theme.text.primary)) {
    root.setProperty("--ts-text", theme.text.primary);
  }
  if (isSafeCssColor(theme.text.secondary)) {
    root.setProperty("--ts-text-muted", theme.text.secondary);
  }
  if (isSafeCssColor(theme.primary.main)) {
    root.setProperty("--ts-primary", theme.primary.main);
    root.setProperty("--ts-focus-ring", theme.primary.main);
  }
  if (isSafeCssColor(theme.primary.contrastText)) {
    root.setProperty("--ts-primary-text", theme.primary.contrastText);
  }
  if (isSafeCssColor(theme.secondary.main)) {
    root.setProperty("--ts-secondary", theme.secondary.main);
  }
  if (isSafeCssColor(theme.secondary.contrastText)) {
    root.setProperty("--ts-secondary-text", theme.secondary.contrastText);
  }

  root.setProperty(
    "--ts-border",
    isLight ? "rgba(0, 0, 0, 0.22)" : "rgba(255, 255, 255, 0.24)"
  );
  root.setProperty(
    "--ts-surface",
    isLight ? "rgba(0, 0, 0, 0.04)" : "rgba(255, 255, 255, 0.05)"
  );
  root.setProperty(
    "--ts-surface-hover",
    isLight ? "rgba(0, 0, 0, 0.09)" : "rgba(255, 255, 255, 0.12)"
  );
  root.setProperty(
    "--ts-scroll-thumb",
    isLight ? "rgba(0, 0, 0, 0.34)" : "rgba(255, 255, 255, 0.3)"
  );
  root.setProperty(
    "--ts-scroll-thumb-hover",
    isLight ? "rgba(0, 0, 0, 0.52)" : "rgba(255, 255, 255, 0.45)"
  );
  root.setProperty(
    "--ts-divider",
    isLight ? "rgba(0, 0, 0, 0.12)" : "rgba(255, 255, 255, 0.12)"
  );
}

export function applyDocumentLanguage(lang: Language): void {
  if (document.documentElement.lang !== lang) {
    document.documentElement.lang = lang;
  }
}

function appendSvgChild(parent: Element, child: SvgChildSpec): void {
  const el = document.createElementNS(SVG_NS, child.tag);
  if (child.tag === "g") {
    for (const nested of child.children) {
      appendSvgChild(el, nested);
    }
  } else {
    for (const [k, v] of Object.entries(child.attrs)) {
      el.setAttribute(k, v);
    }
  }
  parent.appendChild(el);
}

export function createSvgIcon(
  spec: SvgIconSpec,
  extraClass = ""
): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", extraClass ? `ts-icon ${extraClass}` : "ts-icon");
  svg.setAttribute("viewBox", spec.viewBox);
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.setAttribute("fill", spec.fill ?? "none");
  if (spec.stroke) {
    svg.setAttribute("stroke", spec.stroke);
  }
  if (spec.strokeWidth) {
    svg.setAttribute("stroke-width", spec.strokeWidth);
  }
  if (spec.strokeLinecap) {
    svg.setAttribute("stroke-linecap", spec.strokeLinecap);
  }
  if (spec.strokeLinejoin) {
    svg.setAttribute("stroke-linejoin", spec.strokeLinejoin);
  }
  for (const child of spec.children) {
    appendSvgChild(svg, child);
  }
  return svg;
}

export interface DebouncedFn<Args extends unknown[]> {
  (...args: Args): void;
  cancel: () => void;
  flush: () => void;
}

export function debounce<Args extends unknown[]>(
  fn: (...args: Args) => void,
  delayMs: number
): DebouncedFn<Args> {
  let timer: number | null = null;
  let pendingArgs: Args | null = null;

  const invoke = (...args: Args) => {
    pendingArgs = args;
    if (timer !== null) {
      window.clearTimeout(timer);
    }
    timer = window.setTimeout(() => {
      timer = null;
      const toRun = pendingArgs;
      pendingArgs = null;
      if (toRun) {
        fn(...toRun);
      }
    }, delayMs);
  };

  invoke.cancel = () => {
    if (timer !== null) {
      window.clearTimeout(timer);
      timer = null;
    }
    pendingArgs = null;
  };

  invoke.flush = () => {
    if (timer !== null) {
      window.clearTimeout(timer);
      timer = null;
    }
    const toRun = pendingArgs;
    pendingArgs = null;
    if (toRun) {
      fn(...toRun);
    }
  };

  return invoke;
}
