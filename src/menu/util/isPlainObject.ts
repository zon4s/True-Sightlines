export function isPlainObject(
  item: unknown
): item is Record<PropertyKey, unknown> {
  return (
    item !== null && typeof item === "object" && item.constructor === Object
  );
}
