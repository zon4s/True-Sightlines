import TextField, { TextFieldProps } from "@mui/material/TextField";
import { forwardRef, useLayoutEffect, useRef, useState } from "react";

type NumberFieldProps = Omit<TextFieldProps, "value" | "onChange"> & {
  value: number;
  onChange: (value: number) => void;
  textToNumber?: (value: string) => number;
  numberToText?: (value: number) => string;
  onInputChange?: (
    event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => void;
  min?: number;
  max?: number;
  step?: number;
  shiftMultiplier?: number;
};

const NumberField = forwardRef<HTMLDivElement, NumberFieldProps>(
  (
    {
      value,
      onChange,
      min,
      max,
      onInputChange,
      numberToText = (val) => `${val.toFixed(2)}`,
      textToNumber = (val) => parseFloat(val),
      step = 1,
      shiftMultiplier = 10,
      ...rest
    },
    ref
  ) => {
    const numberToTextRef = useRef(numberToText);
    numberToTextRef.current = numberToText;

    const [localValue, setLocalValue] = useState(numberToText(value));
    const [prevValidValue, setPrevValidValue] = useState(value);

    useLayoutEffect(() => {
      setLocalValue(numberToTextRef.current(value));
    }, [value]);

    function isValid(number: number) {
      return !isNaN(number);
    }

    function clamp(number: number) {
      number = Math.max(number, min ?? Number.MIN_SAFE_INTEGER);
      number = Math.min(number, max ?? Number.MAX_SAFE_INTEGER);
      return number;
    }

    function handleChange(
      event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
    ) {
      const newValue = event.target.value;
      if (/^(-|\+)?([0-9])*(\.)?([0-9])*$/.test(newValue)) {
        setLocalValue(newValue);
      }
      onInputChange?.(event);
    }

    function commitChange() {
      const value = textToNumber(localValue);
      if (isValid(value)) {
        const number = clamp(value);
        setPrevValidValue(number);
        onChange(number);
        setLocalValue(numberToText(number));
      } else {
        setLocalValue(numberToText(prevValidValue));
      }
    }

    function handleBlur(
      event: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement, Element>
    ) {
      commitChange();
      rest.onBlur?.(event);
    }

    function handleKeyUp(event: React.KeyboardEvent<HTMLDivElement>) {
      if (event.key === "Enter") {
        commitChange();
      }
      rest.onKeyUp?.(event);
    }

    function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
      if (event.key === "Escape") {
        if (event.target instanceof HTMLElement) {
          event.target.blur();
        }
      }

      let addition = 0;
      const multiplier = event.shiftKey ? shiftMultiplier : 1;
      if (event.key === "ArrowUp") {
        addition = step * multiplier;
        event.preventDefault();
      } else if (event.key === "ArrowDown") {
        addition = step * multiplier * -1;
        event.preventDefault();
      }

      if (addition) {
        let number = textToNumber(localValue);
        if (!isNaN(number)) {
          number = clamp(number + addition);
          setPrevValidValue(number);
          onChange(number);
          setLocalValue(numberToText(number));
        }
      }

      rest.onKeyDown?.(event);
    }
    return (
      <TextField
        inputMode="numeric"
        {...rest}
        value={localValue}
        onChange={handleChange}
        onBlur={handleBlur}
        onKeyUp={handleKeyUp}
        onKeyDown={handleKeyDown}
        ref={ref}
      />
    );
  }
);

export default NumberField;
