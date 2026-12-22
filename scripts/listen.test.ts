import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { encodeWav } from '../shared/wav.ts';
import { listen } from './listen.ts';

const RATE = 48_000;
const dir = mkdtempSync(join(tmpdir(), 'listen-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** Kick drums at the given times over a quiet pad. */
function render(name: string, seconds: number, kicks: number[], gain = (_t: number) => 1): string {
  const samples = Float32Array.from({ length: seconds * RATE }, (_, i) => {
    const t = i / RATE;
    let x = 0.05 * Math.sin(2 * Math.PI * 220 * t);
    for (const kick of kicks) {
      const age = t - kick;
      if (age >= 0 && age < 0.3) x += 0.6 * Math.exp(-age * 18) * Math.sin(2 * Math.PI * 60 * age);
    }
    return x * gain(t);
  });
  const file = join(dir, `${name}.wav`);
  writeFileSync(file, encodeWav([samples], RATE));
  return file;
}

const beat = 60 / 124;
const grid = Array.from({ length: 60 }, (_, i) => 0.1 + i * beat);

describe('listen', () => {
  it('finds nothing wrong with a steady track', () => {
    const report = listen(render('steady', 20, grid), { bpm: 124, firstBeat: 0.1 });
    expect(report.durationS).toBeCloseTo(20, 0);
    expect(report.silences).toEqual([]);
    expect(report.loudnessDip.lu).toBeGreaterThan(-1);
    expect(report.beats!.found).toBeGreaterThan(0.95);
    expect(Math.abs(report.beats!.offsetMs)).toBeLessThan(8);
    expect(report.beats!.spreadMs).toBeLessThan(5);
  });

  it('hears beats drift off the grid', () => {
    const late = grid.map((t, i) => t + (i % 2) * 0.03);
    const report = listen(render('wobble', 20, late), { bpm: 124, firstBeat: 0.1 });
    expect(report.beats!.spreadMs).toBeGreaterThan(20);
  });

  it('finds a dropout and where it is', () => {
    const file = render('dropout', 20, grid, (t) => (t > 10 && t < 10.4 ? 0 : 1));
    const [gap] = listen(file).silences;
    expect(gap!.startS).toBeCloseTo(10, 1);
    expect(gap!.endS).toBeCloseTo(10.4, 1);
  });

  it('finds a loudness dip and keeps file time inside an excerpt', () => {
    const file = render('dip', 24, grid, (t) => (t > 12 && t < 16 ? 0.4 : 1));
    const report = listen(file, { from: 4 });
    expect(report.loudnessDip.lu).toBeLessThan(-6);
    expect(report.loudnessDip.atS).toBeGreaterThan(14);
    expect(report.loudnessDip.atS).toBeLessThan(17);
  });
});
