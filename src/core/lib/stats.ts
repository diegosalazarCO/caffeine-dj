/** The value below which a share `q` (0 to 1) of the list falls. NaN for an empty list. */
export function quantile(values: ArrayLike<number>, q: number): number {
  // A typed array sorts by size, and quickly.
  const sorted = Float64Array.from(values).sort();
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? NaN;
}

/** NaN for an empty list. */
export function mean(values: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < values.length; i++) sum += values[i]!;
  return sum / values.length;
}

export function roundTo(value: number, digits: number): number {
  return Number(value.toFixed(digits));
}
