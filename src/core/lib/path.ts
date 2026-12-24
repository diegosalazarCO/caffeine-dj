export interface Prices {
  /** To go to any other place at once. */
  readonly jump: number;
  /** For each step to a place nearby. */
  readonly step: number;
}

export interface Path {
  /** One place for every row. */
  readonly places: readonly number[];
  /** What the rows give for these places, less what the changes cost. */
  readonly worth: number;
}

/**
 * The best way through rows of scores, one place in each. Every row prefers its own best place, but a change has to pay
 * for itself, so a row that hardly tells its places apart takes that of the rows around it (Viterbi's algorithm).
 */
export function bestPath(rows: readonly Float64Array[], { jump, step }: Prices): Path {
  const count = rows[0]?.length ?? 0;
  const reach = Math.floor(jump / step);
  let totals = new Float64Array(count);
  const cameFrom: Int16Array[] = [];
  for (const row of rows) {
    const best = highest(totals);
    const next = new Float64Array(count);
    const from = new Int16Array(count);
    for (let i = 0; i < count; i++) {
      let total = totals[best]! - jump;
      from[i] = best;
      for (let j = Math.max(0, i - reach); j <= Math.min(count - 1, i + reach); j++) {
        const candidate = totals[j]! - step * Math.abs(i - j);
        if (candidate <= total) continue;
        total = candidate;
        from[i] = j;
      }
      next[i] = total + row[i]!;
    }
    totals = next;
    cameFrom.push(from);
  }
  const last = highest(totals);
  const places = [last];
  for (const from of cameFrom.slice(1).reverse()) places.push(from[places.at(-1)!]!);
  return { places: places.reverse(), worth: totals[last] ?? 0 };
}

/** The place of the highest value. */
export function highest(values: Float64Array): number {
  return values.reduce((best, value, i) => (value > values[best]! ? i : best), 0);
}
