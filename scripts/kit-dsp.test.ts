import { describe, expect, it } from 'vitest';
import { seededRandom } from '../src/core/lib/random.ts';
import { latenessOf, RATE } from './kit-dsp.ts';

describe('how late a recording is', () => {
  const random = seededRandom(1);
  const sound = Float32Array.from({ length: RATE / 4 }, () => random() - 0.5);
  const later = (samples: number) =>
    Float32Array.from({ length: sound.length }, (_, i) => sound[i - samples] ?? 0);

  it.each([0, 1, 24, -7, -90])('is counted in samples: %i', (samples) => {
    expect(latenessOf(later(samples), sound)).toBe(samples);
    // It may also be louder.
    expect(
      latenessOf(
        later(samples).map((x) => 3 * x),
        sound,
      ),
    ).toBe(samples);
  });

  it('does not take a note that grows for its own louder waves', () => {
    const grows = Float32Array.from(
      { length: RATE / 4 },
      (_, i) => (i / RATE) ** 2 * Math.sin((2 * Math.PI * 1000 * i) / RATE),
    );
    expect(latenessOf(grows, grows)).toBe(0);
  });

  it('is as much as can be when there is none, and never nothing', () => {
    for (const heard of [new Float32Array(0), new Float32Array(RATE)])
      expect(Math.abs(latenessOf(heard, sound))).toBe(96);
    // The table may also promise more than there is.
    expect(Math.abs(latenessOf(sound, new Float32Array(0)))).toBe(96);
  });
});
