import { describe, expect, it } from 'vitest';
import { steadyTrack } from './fake-tracks.ts';
import { dipOf } from './foresight.ts';
import type { MixStyle, OverlapStyle } from './plan.ts';
import type { TrackAnalysis } from './track.ts';
import { planMix } from './transition.ts';

const START_BAR = 64;
const BARS = 128;

/** A song at 120 BPM that is so many dB louder or quieter in some bars. */
function song(
  db: (bar: number) => number = () => 0,
  bands = { low: -5, mid: -5, high: -5 },
): TrackAnalysis {
  const of = (level: number) => Array.from({ length: BARS }, (_, bar) => level + db(bar));
  const levels = { low: of(bands.low), mid: of(bands.mid), high: of(bands.high) };
  return steadyTrack(120, { bars: BARS, levels });
}

/** 8 bars from bar 64 of the first song on, over the beginning of the second one. */
function mixed(
  live: TrackAnalysis,
  next: TrackAnalysis,
  mixes: readonly MixStyle[],
  reserve: readonly MixStyle[] = [],
  bar = START_BAR,
) {
  const start = { atS: 0, sourceS: 0, rate: 1 };
  const deck = { id: 'A', analysis: live, segments: [start], entryBar: 0 } as const;
  const line = { bar, timeS: 2 * bar };
  const band = { seed: 0, routines: [] };
  const taste = { mixes, reserve, cut: 'brakeCut', fade: 'safeFade', band } as const;
  const planned = planMix(deck, { deck: 'B', analysis: next }, { line, maxBars: 8, taste });
  return { style: planned.mix.plan.style, dipLu: dipOf(planned.mix, deck, planned.arriving) };
}

const breaksOff = song((bar) => (bar === START_BAR + 6 || bar === START_BAR + 7 ? -30 : 0));
const startsQuietly = song((bar) => (bar < 8 ? -8 : 0));
const almostOnlyBass = song(() => 0, { low: 0, mid: -15, high: -20 });

it('knows how far the music sinks in the first bars of a set', () => {
  // As loud as ever from bar 0 on, but both songs leave a hole in the middle of the mix.
  const hole = (from: number) => song((bar) => (bar === from || bar === from + 1 ? -20 : 0));
  const dipAt = (bar: number) => mixed(hole(bar + 4), hole(4), ['blend'], [], bar).dipLu!;
  expect(dipAt(START_BAR)).toBeLessThan(-5);
  for (const bar of [4, 8]) expect(dipAt(bar)).toBeCloseTo(dipAt(START_BAR), 1);
});

describe('the depth of a mix', () => {
  const dips = (live: TrackAnalysis, next: TrackAnalysis) => {
    const of = (style: OverlapStyle) => mixed(live, next, [style]).dipLu!;
    return {
      ...{ blend: of('blend'), relay: of('relay') },
      ...{ echo: of('echo'), sweep: of('sweep'), glitch: of('glitch') },
    };
  };

  it('is nothing to speak of between two songs that stay as loud as they are', () => {
    for (const dipLu of Object.values(dips(song(), song()))) expect(dipLu).toBeGreaterThan(-1);
  });

  it('shows where each style fails', () => {
    // These give the music to the next song before that has begun in earnest.
    const early = dips(song(), startsQuietly);
    expect(Math.max(early.blend, early.relay)).toBeLessThan(-7);
    expect(Math.min(early.echo, early.sweep, early.glitch)).toBeGreaterThan(-1);
    // And these leave it to a live song that has nothing to say any more.
    const late = dips(breaksOff, song());
    expect(Math.max(late.echo, late.sweep, late.glitch)).toBeLessThan(-7);
    expect(Math.min(late.blend, late.relay)).toBeGreaterThan(-1);
    // The high-pass takes all that there is.
    const { sweep, ...others } = dips(almostOnlyBass, song());
    expect(sweep).toBeLessThan(-6);
    expect(Math.min(...Object.values(others))).toBeGreaterThan(-3);
  });

  it('is that of the bar which a roll repeats, whatever the live song does after it', () => {
    // The roll of a glitch begins two bars before the end.
    expect(dips(breaksOff, song()).glitch).toBeLessThan(-7);
    const breaksOffLater = song((bar) => (bar === START_BAR + 7 ? -30 : 0));
    expect(dips(breaksOffLater, song()).glitch).toBeGreaterThan(-1);
  });

  it('is unknown without the levels of both songs', () => {
    expect(mixed(song(), steadyTrack(120), ['blend']).dipLu).toBeUndefined();
    expect(mixed(steadyTrack(120), song(), ['blend']).dipLu).toBeUndefined();
  });
});

describe('the choice of a style', () => {
  it('goes on to the next one that has room when the music would sink', () => {
    expect(mixed(breaksOff, song(), ['relay', 'echo']).style).toBe('relay');
    expect(mixed(breaksOff, song(), ['echo', 'relay']).style).toBe('relay');
  });

  it('takes the least evil when it would sink in all of them, before anything in reserve', () => {
    expect(mixed(breaksOff, song(), ['glitch', 'echo', 'sweep'], ['blend']).style).toBe('echo');
  });

  it('keeps to the taste when nobody knows how loud the songs are', () => {
    expect(mixed(breaksOff, steadyTrack(120), ['echo', 'relay']).style).toBe('echo');
  });
});
