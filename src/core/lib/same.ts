type Fields = Record<string, unknown>;

/** Whether two values made of plain objects and lists, as they come out of JSON, hold the same. */
export function isSame(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  const [mine, other] = [a as Fields, b as Fields];
  const names = Object.keys(mine);
  return (
    names.length === Object.keys(other).length &&
    names.every((name) => Object.hasOwn(other, name) && isSame(mine[name], other[name]))
  );
}
