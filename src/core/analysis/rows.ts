// Tables of numbers: so many columns per moment, one moment after the other.

/** The average moment from each start to the next one. The last lasts until the end. */
export function averages(
  table: Float32Array,
  columns: number,
  starts: readonly number[],
): Float64Array {
  const rows = table.length / columns;
  const out = new Float64Array(starts.length * columns);
  starts.forEach((start, i) => {
    const from = Math.min(Math.max(0, start), rows - 1);
    const to = Math.min(rows, Math.max(from + 1, starts[i + 1] ?? rows));
    for (let row = from; row < to; row++)
      for (let k = 0; k < columns; k++)
        out[i * columns + k] = out[i * columns + k]! + table[row * columns + k]! / (to - from);
  });
  return out;
}

/** Adds up the rows from one to another, or as many as there are. */
export function sumOf(table: Float64Array, columns: number, from: number, to: number) {
  const out = new Float64Array(columns);
  const end = Math.min(to * columns, table.length);
  for (let i = Math.max(0, from) * columns; i < end; i++)
    out[i % columns] = out[i % columns]! + table[i]!;
  return out;
}

/** 1 for two rows with the same proportions, 0 for two that share nothing. */
export function likeness(a: Float64Array, b: Float64Array): number {
  let [ab, aa, bb] = [0, 0, 0];
  for (let i = 0; i < a.length; i++) {
    ab += a[i]! * b[i]!;
    aa += a[i]! ** 2;
    bb += b[i]! ** 2;
  }
  return aa > 0 && bb > 0 ? ab / Math.sqrt(aa * bb) : 1;
}
