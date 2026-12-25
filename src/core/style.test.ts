import { describe, expect, it } from 'vitest';
import { SOUNDS, steadyTrack } from './fake-tracks.ts';
import type { PlanStyle } from './plan.ts';
import { tasteFor, type Habits } from './style.ts';
import { asPart, type Sound } from './track.ts';

const cues = { dropBar: 16 };
const inKey = (camelot: string) => steadyTrack(120, { cues, key: { camelot, confidence: 1 } });
const plain = steadyTrack(120, { cues });

/** How often each style is the first choice, in 2,000 draws. */
function shares(live = plain, next = plain, played: readonly PlanStyle[] = []) {
  const counts = { blend: 0, relay: 0, echo: 0, sweep: 0, glitch: 0, bridge: 0 };
  for (let seed = 0; seed < 2000; seed++)
    counts[tasteFor({ preset: 'auto', seed, played, routines: [] }, live, next).mixes[0]!] +=
      1 / 2000;
  return counts;
}

describe('on auto', () => {
  it('gives every style about the same chance with two songs that suit them all', () => {
    const { bridge, ...others } = shares();
    for (const share of Object.values(others)) expect(share).toBeCloseTo(1 / 5, 1);
    expect(bridge).toBe(0);
  });

  it('never begins with the style of the last mix, and seldom with the one before', () => {
    const { echo, blend, relay } = shares(plain, plain, ['echo', 'blend']);
    expect(echo).toBe(0);
    expect(blend).toBeLessThan(relay / 1.8);
    expect(blend).toBeGreaterThan(0.05);
  });

  it('keeps the last style and what does not suit the songs for when nothing else has room', () => {
    for (let seed = 0; seed < 50; seed++) {
      const taste = tasteFor(
        { preset: 'auto', seed, played: ['relay'], routines: [] },
        plain,
        plain,
      );
      expect(taste.mixes.toSorted()).toEqual(['blend', 'echo', 'glitch', 'sweep']);
      expect(taste.reserve.toSorted()).toEqual(['bridge', 'relay']);
    }
  });

  it('likes to lead from one genre to another with a band, but not in the next two mixes', () => {
    const [rock, house] = [SOUNDS.rock, SOUNDS.house].map((sound) =>
      steadyTrack(120, { cues, sound }),
    );
    expect(shares(rock, house).bridge).toBeCloseTo(8 / 13, 1);
    expect(shares(rock, rock).bridge).toBe(0);
    // Nobody knows what the other one is.
    expect(shares(rock, plain).bridge).toBe(0);
    for (const played of [['bridge'], ['echo', 'bridge']] as const) {
      const { mixes, reserve } = tasteFor(
        { preset: 'auto', seed: 1, played, routines: [] },
        rock!,
        house!,
      );
      expect([...mixes, ...reserve]).not.toContain('bridge');
    }
  });

  it('joins two parts of remixes only with styles that flow, however often', () => {
    const part = asPart(plain);
    for (const played of [[], ['blend'], ['relay', 'blend']] as const) {
      const { blend, relay } = shares(part, part, played);
      expect(blend).toBeCloseTo(1 / 2, 1);
      expect(blend + relay).toBeCloseTo(1, 6);
    }
    // For two parts that cannot overlap, all others are left.
    const { mixes, reserve } = tasteFor(
      { preset: 'auto', seed: 1, played: [], routines: [] },
      part,
      part,
    );
    expect([mixes.length, reserve.length]).toEqual([2, 4]);
    // The way out of a song is no part of a remix.
    expect(shares(plain, part).echo).toBeGreaterThan(0.1);
  });

  it('avoids long blends of keys that clash', () => {
    expect(shares(inKey('8A'), inKey('2A')).blend).toBeLessThan(
      shares(inKey('8A'), inKey('9A')).blend / 2,
    );
  });

  it('builds up only to something', () => {
    const { sweep, glitch, blend } = shares(plain, steadyTrack(120));
    expect(sweep).toBeLessThan(blend / 2);
    expect(glitch).toBeLessThan(blend / 2);
  });

  it('hardly ever breaks a gentle song into pieces', () => {
    const gentle = steadyTrack(120, { cues, sound: { energy: 0.2 } as Sound });
    expect(shares(gentle, plain).glitch).toBeLessThan(0.05);
    expect(shares(plain, gentle).glitch).toBeLessThan(0.05);
  });
});

it('does what the listener chose', () => {
  const taste = (preset: Habits['preset']) =>
    tasteFor({ preset, seed: 5, played: [preset as PlanStyle], routines: [] }, plain, plain);
  expect(taste('sweep')).toEqual({
    mixes: ['sweep'],
    reserve: [],
    cut: 'brakeCut',
    fade: 'safeFade',
    band: { seed: 5, routines: [] },
  });
  expect(taste('echo')).toMatchObject({ mixes: ['echo'], cut: 'echoCut', fade: 'echoFade' });
});

it('tells the band which routines it played last, whatever the listener chose', () => {
  const routines = ['talk', 'chop'] as const;
  for (const preset of ['auto', 'echo', 'blend'] as const)
    expect(tasteFor({ preset, seed: 7, played: [], routines }, plain, plain).band).toEqual({
      ...{ seed: 7, routines },
    });
});
