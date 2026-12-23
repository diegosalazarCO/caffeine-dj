export function dbToGain(db: number): number {
  return 10 ** (db / 20);
}

/** Minus infinity for silence. */
export function gainToDb(gain: number): number {
  return 20 * Math.log10(Math.abs(gain));
}
