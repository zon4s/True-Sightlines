// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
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
  destroy: () => void;
}

export function createNumberInput(
  options: NumberInputOptions
): NumberInputControl {
  const step = options.step ?? 1;
  const shiftMultiplier = options.shiftMultiplier ?? 10;
  const numberToText = options.numberToText ?? ((v: number) => `${v.toFixed(2)}`);
  const textToNumber =
    options.textToNumber ?? ((text: string) => parseFloat(text.replace(",", ".")));

  let currentValid = options.value;
  const debouncedOnChange = debounce(
    (next: number) => options.onChange(next),
    options.debounceMs ?? 180
  );

  const wrapper = document.createElement("div");
  wrapper.className = "ts-field";

  const labelEl = document.createElement("label");
  labelEl.className = "ts-field-label";
  labelEl.htmlFor = options.id;
  labelEl.textContent = options.label;

  const box = document.createElement("div");
  box.className = "ts-number-box";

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

  function commitImmediate(): void {
    const parsed = textToNumber(input.value.trim());
    if (Number.isFinite(parsed)) {
      const clamped = clamp(parsed);
      currentValid = clamped;
      input.setAttribute("aria-invalid", "false");
      input.value = numberToText(clamped);
      debouncedOnChange.cancel();
      options.onChange(clamped);
    } else {
      input.setAttribute("aria-invalid", "true");
      input.value = numberToText(currentValid);
      input.setAttribute("aria-invalid", "false");
    }
  }

  input.addEventListener("input", () => {
    const raw = input.value;
    if (/^(-|\+)?([0-9])*([.,][0-9]*)?$/.test(raw)) {
      input.setAttribute("aria-invalid", "false");
      return;
    }
    input.value = raw.replace(/[^0-9.,+-]/g, "");
  });

  input.addEventListener("blur", () => {
    commitImmediate();
  });

  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      // Protect IME character conversion from premature Enter commits.
      if (event.isComposing || event.keyCode === 229) {
        return;
      }
      event.preventDefault();
      commitImmediate();
      return;
    }

    if (event.key === "Escape") {
      debouncedOnChange.cancel();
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
      const parsed = textToNumber(input.value.trim());
      const base = Number.isFinite(parsed) ? parsed : currentValid;
      const clamped = clamp(base + delta);
      currentValid = clamped;
      input.value = numberToText(clamped);
      debouncedOnChange(clamped);
    }
  });

  return {
    element: wrapper,
    input,
    setValue(next: number) {
      currentValid = next;
      if (document.activeElement !== input) {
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
    destroy() {
      debouncedOnChange.cancel();
    },
  };
}
