/** Reads a rising list between its entries: index 2.5 is halfway from entry 2 to entry 3. */
export function valueAtIndex(values: readonly number[], index: number): number {
  const before = Math.min(Math.max(Math.floor(index), 0), values.length - 1);
  const after = Math.min(before + 1, values.length - 1);
  const between = Math.min(Math.max(index - before, 0), 1);
  return values[before]! + (values[after]! - values[before]!) * between;
}

/** The inverse of valueAtIndex. A value outside the list gives its first or last index. */
export function indexOfValue(values: readonly number[], value: number): number {
  const after = values.findIndex((x) => x > value);
  if (after === 0) return 0;
  if (after === -1) return values.length - 1;
  const [from, to] = [values[after - 1]!, values[after]!];
  return after - 1 + (value - from) / (to - from);
}
