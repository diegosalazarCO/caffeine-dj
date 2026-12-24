import { expect, it } from 'vitest';
import type { Deck } from '../deck.ts';
import { playedTrack } from '../fake-tracks.ts';
import { seededRandom } from '../lib/random.ts';
import { initialState, memory, type Holding } from './state.ts';
import { nextBeatLine } from './timeline.ts';

it('finds the first line in a hold loop, however the drummer drifts', () => {
  const [startBar, endBar] = [32, 40];
  for (let seed = 1; seed <= 40; seed++) {
    const random = seededRandom(seed);
    const analysis = playedTrack(80 + 90 * random(), random, { bars: 48 });
    const beats = analysis.grid.beatsS!.slice(startBar * 4, endBar * 4 + 1);
    const lapS = beats.at(-1)! - beats[0]!;
    const live: Deck = {
      id: 'A',
      analysis,
      entryBar: 0,
      segments: [{ atS: 0, sourceS: beats[0]!, rate: 1 }],
    };
    const state: Holding = {
      ...memory(initialState()),
      phase: 'HOLD_LOOP',
      live,
      build: null,
      mixRequested: false,
      touched: null,
      next: { status: 'loading' },
      loop: { startBar, endBar, jumps: 0 },
    };
    // What is heard: the same 32 beats, lap after lap.
    const heard = [0, 1, 2].flatMap((lap) =>
      beats.slice(0, -1).map((beatS) => lap * lapS + beatS - beats[0]!),
    );
    const downbeats = heard.filter((_, beat) => beat % 4 === 0);
    for (let probe = 0; probe < 20; probe++) {
      const fromS = random() * 1.9 * lapS;
      const first = (lines: number[]) => lines.find((lineS) => lineS >= fromS)!;
      expect(nextBeatLine(state, fromS, 1).timeS).toBeCloseTo(first(heard), 6);
      expect(nextBeatLine(state, fromS, 'bar').timeS).toBeCloseTo(first(downbeats), 6);
    }
  }
});
