import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { ANALYSIS_RATE } from '../src/core/analysis.ts';
import { hear } from '../src/core/analysis/ears.ts';
import { kickAndOrgan } from '../src/core/analysis/ears/fake-sound.ts';

// Copied, because Node may hand out a file as a piece of a larger buffer.
const weights = new Uint8Array(readFileSync(new URL('./ears/musicnn.bin', import.meta.url))).buffer;

const hearing = (sound: Float32Array) => hear(sound, weights);

test('hears what the original musicnn hears', () => {
  const heard = hearing(kickAndOrgan(12, ANALYSIS_RATE));

  // From musicnn 0.1.0 under TensorFlow 2.22, with librosa's picture and the resampler of its time.
  const original = {
    electronic: 0.5831,
    electro: 0.2434,
    electronica: 0.1576,
    indie: 0.1187,
    House: 0.0668,
    chillout: 0.0634,
    ambient: 0.0589,
    dance: 0.0568,
    alternative: 0.0448,
    experimental: 0.0386,
  };
  expect(heard.size).toBe(50);
  for (const [name, score] of Object.entries(original))
    expect(heard.get(name), name).toBeCloseTo(score, 3);
  const surest = [...heard].sort((a, b) => b[1] - a[1]).map(([name]) => name);
  expect(surest.slice(0, 10)).toEqual(Object.keys(original));
});

test('takes a sound of any length', () => {
  const silence = hearing(new Float32Array(20 * ANALYSIS_RATE));
  expect(hearing(new Float32Array(0)).get('electronic')).toBeCloseTo(silence.get('electronic')!, 9);
  const short = hearing(kickAndOrgan(0.4, ANALYSIS_RATE));
  expect(short.get('electronic')).toBeGreaterThan(2 * silence.get('electronic')!);
  expect([...short.values()].every((score) => score > 0 && score < 1)).toBe(true);
});
