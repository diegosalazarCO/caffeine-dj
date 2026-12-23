/** A kick drum on every beat at 120 BPM and an organ chord on every other one, the same on every run. */
export function kickAndOrgan(seconds: number, rateHz: number): Float32Array {
  return Float32Array.from({ length: Math.round(seconds * rateHz) }, (_, i) => {
    const t = i / rateHz;
    const sinceBeat = t % 0.5;
    const kick = Math.sin(100 * Math.PI * sinceBeat + 15 * (1 - Math.exp(-30 * sinceBeat)));
    const wave = (hz: number) =>
      [1, 2, 3, 4, 6].reduce((sum, n) => sum + Math.sin(2 * Math.PI * hz * n * t) / n, 0);
    const chord = t % 1 < 0.5 ? wave(220) + wave(261.6) + wave(329.6) : 0;
    return 0.5 * kick * Math.exp(-8 * sinceBeat) + 0.06 * chord;
  });
}
