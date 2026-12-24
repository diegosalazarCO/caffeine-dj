import { describe, expect, it } from 'vitest';
import { PlayedEvening } from './fake-evening.ts';
import { fakePack } from './fake-pack.ts';
import { PAD_LAYERS } from './loops.ts';

const pack = fakePack();

/** Up to the first score. */
async function begin(seed: number): Promise<PlayedEvening> {
  const evening = new PlayedEvening({ pack, seed, nights: [] });
  while (!evening.start()) {
    evening.nowS += 0.1;
    await evening.fetch();
  }
  return evening;
}

describe('a session that nobody touches', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])(
    'plays for half an hour without a gap, night %i',
    async (seed) => {
      const evening = await begin(seed);
      const startedS = evening.nowS;
      let silent = 0;
      while (evening.nowS < startedS + 1800) {
        evening.goOn(0.5, 0.5);
        await evening.fetch();
        const heard = evening.player.heardAt(evening.nowFrame);
        if (evening.nowS > startedS + 1 && !PAD_LAYERS.some((layer) => heard[layer])) silent++;
      }
      expect(silent).toBeLessThan(30);
      expect(evening.state.chapters.length).toBeGreaterThan(9);
    },
  );
});
