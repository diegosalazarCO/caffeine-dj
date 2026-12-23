import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { encodeWav } from '../shared/wav.ts';
import { steadyTrack } from '../src/core/fake-tracks.ts';
import { beatErrors } from './grid-check.ts';

const RATE = 48_000;
const dir = mkdtempSync(join(tmpdir(), 'grid-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** Bright clicks over a hum. */
function render(name: string, seconds: number, clicks: readonly number[]): string {
  const samples = Float32Array.from({ length: seconds * RATE }, (_, i) => {
    let x = 0.2 * Math.sin((2 * Math.PI * 80 * i) / RATE);
    for (const click of clicks) {
      const age = i / RATE - click;
      if (age >= 0 && age < 0.05)
        x += 0.4 * Math.exp(-age * 90) * Math.sin(2 * Math.PI * 4000 * age);
    }
    return x;
  });
  const file = join(dir, `${name}.wav`);
  writeFileSync(file, encodeWav([samples], RATE));
  return file;
}

const track = steadyTrack(120, { bars: 10, firstDownbeatS: 0.1 });
const beats = Array.from({ length: 40 }, (_, beat) => 0.1 + beat / 2);
const errors = (file: string) => beatErrors(file, track, 10).map(({ medianMs }) => medianMs);

it('finds a grid that is right', () => {
  for (const errorMs of errors(render('right', 21, beats))) expect(errorMs).toBeLessThan(2);
});

it('sees where a grid slips halfway, and by how much', () => {
  const slips = beats.map((beatS) => (beatS < 10 ? beatS : beatS + 0.025));
  const [before, after] = errors(render('slips', 21, slips));
  expect(before).toBeLessThan(2);
  expect(after).toBeGreaterThan(23);
  expect(after).toBeLessThan(27);
});

it('is not fooled by a held chord', () => {
  const file = render(
    'held',
    21,
    beats.filter((_, beat) => beat < 20 || beat > 32),
  );
  for (const errorMs of errors(file)) expect(errorMs).toBeLessThan(2);
});
