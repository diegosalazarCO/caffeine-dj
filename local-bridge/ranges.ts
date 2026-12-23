export type RangeResult =
  { kind: 'full' } | { kind: 'partial'; start: number; end: number } | { kind: 'unsatisfiable' };

/** Reads a `Range` header. One it cannot serve as a single piece gets the whole file, as HTTP allows. */
export function parseRange(header: string | undefined, size: number): RangeResult {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header?.trim() ?? '');
  const [, first = '', last = ''] = match ?? [];
  if (!first && !last) return { kind: 'full' };
  if (!first) {
    const count = Number(last); // "-500": the last 500 bytes
    if (count === 0 || size === 0) return { kind: 'unsatisfiable' };
    return { kind: 'partial', start: Math.max(0, size - count), end: size - 1 };
  }
  const start = Number(first);
  if (last && Number(last) < start) return { kind: 'full' }; // malformed, so ignored
  if (start >= size) return { kind: 'unsatisfiable' };
  return { kind: 'partial', start, end: last ? Math.min(Number(last), size - 1) : size - 1 };
}
