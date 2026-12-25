import { expect, it } from 'vitest';
import { SOUNDS, steadyTrack } from '../fake-tracks.ts';
import type { Routine } from '../plan.ts';
import { tasteFor, type Taste } from '../style.ts';
import { cruisingOn } from './fake-state.ts';
import { lockMix } from './lock.ts';

const key = { camelot: '8A', confidence: 1 };
const live = steadyTrack(120, { sound: SOUNDS.rock, key });
const next = { deck: 'B', analysis: steadyTrack(124, { sound: SOUNDS.house, key }) } as const;

/** What the set remembers of the band after a mix in this style, and what the band played in it. */
function after(mixes: Taste['mixes'], routines: readonly Routine[], seed: number) {
  const state = cruisingOn(live, { routines, seed });
  const taste = { ...tasteFor(state, live, next.analysis), mixes };
  const request = { line: { bar: 64, timeS: 128 }, maxBars: 8, taste } as const;
  const [locked] = lockMix(state, next, request);
  if (locked.phase !== 'PHASE_LOCKING') throw new Error('nothing was sent');
  return { remembered: locked.routines, played: locked.mix.plan.drums?.routine };
}

it('remembers the last two routines of the band, the latest first', () => {
  for (let seed = 0; seed < 20; seed++) {
    const { remembered, played } = after(['bridge'], ['circle', 'hush'], seed);
    expect(played).not.toBe('circle');
    expect(remembered).toEqual([played, 'circle']);
  }
});

it('still remembers them after a mix without the band', () => {
  const { remembered, played } = after(['blend'], ['circle', 'hush'], 0);
  expect(played).toBeUndefined();
  expect(remembered).toEqual(['circle', 'hush']);
});
