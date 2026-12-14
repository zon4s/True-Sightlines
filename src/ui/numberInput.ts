// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
import { debounce } from "./dom";

export interface NumberInputOptions {
  id: string;
  name: string;
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  shiftMultiplier?: number;
  unit?: string;
  debounceMs?: number;
  inline?: boolean;
  numberToText?: (val: number) => string;
  textToNumber?: (text: string) => number;
  onChange: (value: number) => void;
}

export interface NumberInputControl {
  element: HTMLDivElement;
  input: HTMLInputElement;
  setValue: (value: number) => void;
  setUnit: (unit: string) => void;
  setLabel: (label: string) => void;
  flush: () => void;
  destroy: () => void;
}

const VALID_NUMBER_RE = /^[+-]?(\d+([.,]\d*)?|[.,]\d+)$/;

export function createNumberInput(
  options: NumberInputOptions
): NumberInputControl {
  const step = options.step ?? 1;
  const shiftMultiplier = options.shiftMultiplier ?? 10;
  const numberToText = options.numberToText ?? ((v: number) => `${v.toFixed(2)}`);
  const textToNumber =
    options.textToNumber ?? ((text: string) => parseFloat(text.replace(",", ".")));

  let currentValid = options.value;
  let dirty = false;
  const debouncedArrowChange = debounce(
    (next: number) => {
      dirty = false;
      options.onChange(next);
    },
    options.debounceMs ?? 180
  );

  const wrapper = document.createElement("div");
  wrapper.className = options.inline ? "ts-row" : "ts-field";

  const labelEl = document.createElement("label");
  labelEl.className = options.inline ? "ts-label" : "ts-field-label";
  labelEl.htmlFor = options.id;
  labelEl.textContent = options.label;

  const box = document.createElement("div");
  box.className = options.inline
    ? "ts-number-box ts-number-box--inline"
    : "ts-number-box";

  const input = document.createElement("input");
  input.id = options.id;
  input.name = options.name;
  input.type = "text";
  input.inputMode = "decimal";
  input.autocomplete = "off";
  input.spellcheck = false;
  input.className = "ts-input ts-input--number";
  input.value = numberToText(options.value);

  const unitEl = document.createElement("span");
  unitEl.className = "ts-input-unit";
  unitEl.setAttribute("aria-hidden", "true");
  unitEl.textContent = options.unit ?? "";
  if (!options.unit) {
    unitEl.hidden = true;
  }

  box.append(input, unitEl);
  wrapper.append(labelEl, box);

  function clamp(num: number): number {
    let clamped = num;
    if (options.min !== undefined) {
      clamped = Math.max(options.min, clamped);
    }
    if (options.max !== undefined) {
      clamped = Math.min(options.max, clamped);
    }
    return clamped;
  }

  function parseStrictNumber(raw: string): number | null {
    const trimmed = raw.trim();
    if (!VALID_NUMBER_RE.test(trimmed)) {
      return null;
    }
    const parsed = textToNumber(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }

  function commitImmediate(revertInvalid = false): void {
    debouncedArrowChange.cancel();
    const parsed = parseStrictNumber(input.value);
    if (parsed !== null) {
      const clamped = clamp(parsed);
      currentValid = clamped;
      dirty = false;
      input.setAttribute("aria-invalid", "false");
      input.value = numberToText(clamped);
      options.onChange(clamped);
    } else if (revertInvalid) {
      dirty = false;
      input.value = numberToText(currentValid);
      input.setAttribute("aria-invalid", "false");
    } else {
      input.setAttribute("aria-invalid", "true");
    }
  }

  input.addEventListener("input", () => {
    dirty = true;
    const raw = input.value.trim();
    if (raw.length === 0 || VALID_NUMBER_RE.test(raw)) {
      input.setAttribute("aria-invalid", "false");
    } else {
      input.setAttribute("aria-invalid", "true");
    }
  });

  input.addEventListener("blur", () => {
    commitImmediate(true);
  });

  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      // Protect IME character conversion from premature Enter commits.
      if (event.isComposing || event.keyCode === 229) {
        return;
      }
      event.preventDefault();
      commitImmediate(false);
      return;
    }

    if (event.key === "Escape") {
      debouncedArrowChange.cancel();
      dirty = false;
      input.setAttribute("aria-invalid", "false");
      input.value = numberToText(currentValid);
      input.blur();
      return;
    }

    let delta = 0;
    const mult = event.shiftKey ? shiftMultiplier : 1;
    if (event.key === "ArrowUp") {
      delta = step * mult;
    } else if (event.key === "ArrowDown") {
      delta = -step * mult;
    }

    if (delta !== 0) {
      event.preventDefault();
      const parsed = parseStrictNumber(input.value);
      const base = parsed !== null ? parsed : currentValid;
      const clamped = clamp(base + delta);
      currentValid = clamped;
      dirty = true;
      input.setAttribute("aria-invalid", "false");
      input.value = numberToText(clamped);
      debouncedArrowChange(clamped);
    }
  });

  return {
    element: wrapper,
    input,
    setValue(next: number) {
      currentValid = next;
      if (document.activeElement !== input) {
        dirty = false;
        input.setAttribute("aria-invalid", "false");
        input.value = numberToText(next);
      }
    },
    setUnit(unit: string) {
      unitEl.textContent = unit;
      unitEl.hidden = !unit;
    },
    setLabel(label: string) {
      labelEl.textContent = label;
    },
    flush() {
      if (dirty) {
        commitImmediate(true);
      } else {
        debouncedArrowChange.flush();
      }
    },
    destroy() {
      debouncedArrowChange.cancel();
    },
  };
}
