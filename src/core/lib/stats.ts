/** The value below which a share `q` (0 to 1) of the list falls. NaN for an empty list. */
export function quantile(values: readonly number[], q: number): number {
  const sorted = values.toSorted((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? NaN;
}

export function roundTo(value: number, digits: number): number {
  return Number(value.toFixed(digits));
}
