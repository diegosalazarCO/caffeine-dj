import { expect, it } from 'vitest';
import { bridge } from './bridge.ts';
import { PAIRS, pairOf } from './bridge/fake-ends.ts';
import type { Instrument } from './dsp/kit.ts';
import { GENRES, type Genre } from './genre.ts';
import { KIT_FILES } from './kit-files.ts';
import { instrumentsOf } from './pads.ts';

/** A machine makes these, and so do we. Drum and bass has no kit at all. */
const COMPUTED: Partial<Record<Genre, readonly Instrument[]>> = {
  house: ['clubKick', 'synth'],
  urban: ['deepKick', 'sub'],
};

it('has a recording of everything that the band may play, except what a machine makes', () => {
  const missing = GENRES.flatMap((genre) => {
    const kit = KIT_FILES[genre];
    const without = instrumentsOf(genre).filter((instrument) => !kit?.sounds[instrument]);
    return kit && without.length ? [[genre, without.toSorted()]] : [];
  });
  expect(Object.fromEntries(missing)).toEqual(COMPUTED);
  expect(GENRES.filter((genre) => !KIT_FILES[genre])).toEqual(['drumAndBass']);
});

it('has a recording near every note, or it would sound like a toy', () => {
  // Half an octave, and how far a recording may be from the note that its name promises.
  const reach = 6.1;
  const tooFar = new Set<string>();
  for (const [from, to] of PAIRS)
    for (let seed = 0; seed < 12; seed++) {
      const { hits } = bridge(...pairOf(from, to, seed), { seed, routines: [] }).drums!;
      for (const { kit, drum, note } of hits) {
        const takes = KIT_FILES[kit]?.sounds[drum]?.takes;
        if (!note || !takes) continue;
        const away = Math.min(...takes.map(({ hz }) => Math.abs(12 * Math.log2(hz! / note.hz))));
        if (away > reach) tooFar.add(`${kit} ${drum} ${note.hz.toFixed(1)} Hz: ${away.toFixed(2)}`);
      }
    }
  expect([...tooFar]).toEqual([]);
});
