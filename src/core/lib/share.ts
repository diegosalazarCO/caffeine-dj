/** Keeps a number between 0 and 1, for a share of something. */
export const asShare = (value: number): number => Math.min(1, Math.max(0, value));

/** `share` of the way from `a` to `b`. */
export const partWay = (a: number, b: number, share: number): number => a + (b - a) * share;

/** 0 up to `from` and 1 after `to`, with a soft start and a soft end between them. */
export function smoothStep(from: number, to: number, value: number): number {
  const t = asShare((value - from) / (to - from));
  return t * t * (3 - 2 * t);
}
