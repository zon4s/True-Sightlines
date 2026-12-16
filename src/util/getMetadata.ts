import { Metadata } from "@owlbear-rodeo/sdk";
import { isPlainObject } from "./isPlainObject";

type ToPrimitive<T> = T extends string
  ? string
  : T extends number
  ? number
  : T extends boolean
  ? boolean
  : T;

export function getMetadata<T>(
  metadata: Metadata,
  key: string,
  defaultValue: ToPrimitive<T>
): ToPrimitive<T> {
  const value = metadata[key];
  if (typeof defaultValue === "number") {
    return typeof value === "number" && Number.isFinite(value)
      ? (value as ToPrimitive<T>)
      : defaultValue;
  }
  if (typeof defaultValue === "object" && defaultValue !== null) {
    if (Array.isArray(defaultValue)) {
      return Array.isArray(value) ? (value as ToPrimitive<T>) : defaultValue;
    }
    return isPlainObject(value) ? (value as ToPrimitive<T>) : defaultValue;
  }
  if (typeof value === typeof defaultValue) {
    return value as ToPrimitive<T>;
  }
  return defaultValue;
}
