export function dbToGain(db: number): number {
  return 10 ** (db / 20);
}

/** Minus infinity for silence. */
export function gainToDb(gain: number): number {
  return 20 * Math.log10(Math.abs(gain));
}

/** Power goes with the square of a gain, so ten times the power is 10 dB and not 20. */
export function dbToPower(db: number): number {
  return 10 ** (db / 10);
}

/** Minus infinity for silence. */
export function powerToDb(power: number): number {
  return 10 * Math.log10(power);
}
