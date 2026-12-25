import { describe, expect, it } from 'vitest';
import type { Deck, DeckId } from './deck.ts';
import { playedTrack, SOUNDS, steadyTrack } from './fake-tracks.ts';
import { seededRandom } from './lib/random.ts';
import { sourceAtBeat } from './grid.ts';
import { laneAt, type Routine } from './plan.ts';
import { tasteFor, type Preset, type Taste } from './style.ts';
import type { TrackAnalysis } from './track.ts';
import {
  automaticMixBars,
  fadesOver,
  isBassLate,
  lufsIn,
  planMix,
  type MixRequest,
} from './transition.ts';

const START_S = 10;
const SILENT = Array(24).fill(-60);

const tasteOf = (preset: Preset, live: TrackAnalysis, next: TrackAnalysis) =>
  tasteFor({ preset, seed: 0, played: [], routines: [] }, live, next);

const onDeck = (analysis: TrackAnalysis, rate = 1): Deck => ({
  id: 'A',
  analysis,
  segments: [{ atS: START_S, sourceS: 0, rate }],
  entryBar: 0,
});

interface Request extends Partial<Omit<MixRequest, 'taste'>> {
  readonly preset?: Preset;
  /** What the DJ would like best, instead of what `preset` says. */
  readonly mixes?: Taste['mixes'];
}

/** Plans a mix from bar 64 of the live track. */
function mixInto(
  live: TrackAnalysis,
  next: TrackAnalysis,
  { preset = 'blend', mixes, ...request }: Request = {},
) {
  const { bpm, beatsPerBar } = live.grid;
  const line = { bar: 64, timeS: START_S + (64 * beatsPerBar * 60) / bpm };
  const deck: DeckId = 'B';
  const taste = { ...tasteOf(preset, live, next), ...(mixes && { mixes }) };
  return planMix(onDeck(live), { deck, analysis: next }, { line, taste, maxBars: 16, ...request });
}

const styleOf = (...args: Parameters<typeof mixInto>) => {
  const { style, beats } = mixInto(...args).mix.plan;
  return [style, beats];
};

describe('the first rule that fits decides', () => {
  const unsure = steadyTrack(120, { confidence: 0.4 });

  it('drops when Build was released with Mix Next pending, whatever the beats are', () => {
    expect(styleOf(steadyTrack(120), unsure, { drop: true })).toEqual(['dropCut', 0]);
  });

  it('fades plainly when either beat is a guess', () => {
    expect(styleOf(steadyTrack(120), unsure)).toEqual(['safeFade', 4]);
    expect(styleOf(unsure, steadyTrack(90))).toEqual(['safeFade', 4]);
  });

  it('cuts when no tempo ratio fits', () => {
    expect(styleOf(steadyTrack(120), steadyTrack(100))).toEqual(['brakeCut', 4]);
  });

  it.each(['blend', 'sweep', 'glitch'] as const)('otherwise plays %s', (preset) => {
    expect(styleOf(steadyTrack(120), steadyTrack(126), { preset, maxBars: 8 })).toEqual([
      preset,
      32,
    ]);
  });
});

describe('room for the mix', () => {
  it('halves it when the live track has under 16 bars left, and cuts under 8', () => {
    expect(styleOf(steadyTrack(120, { bars: 80 }), steadyTrack(120))).toEqual(['blend', 64]);
    expect(styleOf(steadyTrack(120, { bars: 79 }), steadyTrack(120))).toEqual(['blend', 32]);
    expect(styleOf(steadyTrack(120, { bars: 71 }), steadyTrack(120))).toEqual(['brakeCut', 4]);
    // From bar 71 on the beat is a guess.
    const unclear = steadyTrack(120, { cues: { clearUntilBar: 71 } });
    expect(styleOf(unclear, steadyTrack(120))).toEqual(['brakeCut', 4]);
  });

  it('leaves the next track a phrase alone before it has to mix out', () => {
    const next = (bars: number) => steadyTrack(120, { bars });
    expect(styleOf(steadyTrack(120), next(40))).toEqual(['blend', 64]);
    expect(styleOf(steadyTrack(120), next(39))).toEqual(['blend', 32]);
    expect(styleOf(steadyTrack(120), next(23))).toEqual(['brakeCut', 4]);
  });

  it('counts the bars of a half-time track, which pass half as fast', () => {
    // 8 bars of 140 BPM are 4 bars of 70 BPM: 4 to come in, 8 alone, 8 to leave.
    expect(styleOf(steadyTrack(140), steadyTrack(70, { bars: 20 }))).toEqual(['blend', 32]);
    expect(styleOf(steadyTrack(140), steadyTrack(70, { bars: 19 }))).toEqual(['brakeCut', 4]);
  });
});

describe('the next track', () => {
  const cues = { mixInBar: 8, dropBar: 32 };

  it('comes in at its cue, on T0, at the tempo of the live one', () => {
    const { mix, arriving } = mixInto(
      steadyTrack(120),
      steadyTrack(126, { cues, firstDownbeatS: 0.5 }),
    );
    expect(mix.startS).toBe(START_S + 128);
    expect(mix.endS).toBe(START_S + 128 + 32);
    // Its own tempo, not the one it is played at.
    expect(mix.incoming.bpm).toBe(126);
    expect(mix.incoming.segments).toEqual([
      { atS: mix.startS, sourceS: 0.5 + (32 * 60) / 126, rate: expect.closeTo(120 / 126, 9) },
    ]);
    expect(arriving.entryBar).toBe(8 + 16);
  });

  it.each([
    [120, 24],
    [240, 16],
    [60, 28],
  ])('lands its drop on T1 in a sweep, also at %i BPM', (bpm, entryBar) => {
    const { mix, arriving } = mixInto(steadyTrack(120), steadyTrack(bpm, { cues }), {
      preset: 'sweep',
      maxBars: 8,
    });
    expect(mix.incoming.segments[0]!.sourceS).toBeCloseTo((entryBar * 240) / bpm, 9);
    expect(arriving.entryBar).toBe(32);
  });

  it.each([
    ['sweep', 'at the end', 32, 8, 24],
    ['sweep', 'at the end, and starts late for it', 4, 8, -4],
    ['blend', 'in the middle, where the songs change places', 16, 16, 8],
    ['blend', 'in the middle, and starts late for it', 4, 16, -4],
  ] as const)('lands its drop in a %s %s', (preset, _, dropBar, bars, entryBar) => {
    const next = steadyTrack(120, { cues: { mixInBar: dropBar, dropBar } });
    const { mix, arriving } = mixInto(steadyTrack(120), next, { preset, maxBars: bars });
    const [first] = arriving.segments;
    expect(first.atS).toBeCloseTo(mix.startS + 2 * Math.max(0, -entryBar), 9);
    expect(first.sourceS).toBe(2 * Math.max(0, entryBar));
    expect(arriving.entryBar).toBe(entryBar + bars);
  });

  it('is there when the treble of the live one leaves a relay, however early its drop is', () => {
    const next = steadyTrack(160, { cues: { mixInBar: 4, dropBar: 4 } });
    const { mix } = mixInto(steadyTrack(80), next, { preset: 'relay' });
    const quarterS = (mix.endS - mix.startS) / 4;
    expect(mix.incoming.segments[0]!.atS).toBeLessThanOrEqual(mix.startS + quarterS);
  });

  it('starts at its drop and at its own speed after a brake', () => {
    const { mix } = mixInto(steadyTrack(120), steadyTrack(100, { cues }));
    expect(mix.endS).toBe(mix.startS + 2);
    expect(mix.incoming.segments).toEqual([{ atS: mix.endS, sourceS: 32 * 2.4, rate: 1 }]);
    const short = mixInto(steadyTrack(120), steadyTrack(126, { bars: 20 })).mix;
    expect(short.plan.style).toBe('brakeCut');
    expect(short.incoming.segments[0]!.rate).toBe(1);
  });

  it('keeps the tempo of the build in a drop, if it can', () => {
    const rateInto = (bpm: number) =>
      mixInto(steadyTrack(120), steadyTrack(bpm), { drop: true }).mix.incoming.segments[0]!.rate;
    expect(rateInto(126)).toBeCloseTo(120 / 126, 9);
    expect(rateInto(100)).toBe(1);
  });

  it('starts one second into a plain fade, at its own speed', () => {
    const { mix } = mixInto(steadyTrack(120), steadyTrack(123, { confidence: 0 }));
    expect(mix.beatTimesS.map((beatS) => beatS - mix.startS)).toEqual([0, 1, 2, 3, 4]);
    expect(mix.incoming.segments).toEqual([{ atS: mix.startS + 1, sourceS: 0, rate: 1 }]);
    const cued = mixInto(steadyTrack(120), steadyTrack(120, { confidence: 0, cues })).mix;
    expect(cued.incoming.segments[0]!.sourceS).toBe(16);
  });

  it('ignores a cue that leaves less than two phrases', () => {
    const { mix } = mixInto(
      steadyTrack(120),
      steadyTrack(100, { bars: 47, cues: { dropBar: 32 } }),
    );
    expect(mix.incoming.segments[0]!.sourceS).toBe(0);
  });

  it('is brought to the common loudness', () => {
    const { mix } = mixInto(steadyTrack(120), steadyTrack(120, { integratedLufs: -9 }));
    expect(mix.incoming.trimDb).toBe(-5);
  });
});

describe('key', () => {
  const inKey = (camelot: string) => steadyTrack(120, { key: { camelot, confidence: 1 } });

  it('shortens a blend of clashing keys, and nothing else', () => {
    expect(automaticMixBars('blend', inKey('8A'), inKey('9A'))).toBe(16);
    expect(automaticMixBars('blend', inKey('8A'), inKey('2A'))).toBe(8);
    expect(automaticMixBars('blend', inKey('8A'), undefined)).toBe(16);
    expect(automaticMixBars('sweep', inKey('8A'), inKey('9A'))).toBe(8);
  });
});

describe('music played by people', () => {
  it('sends the time of every beat, because they are not even', () => {
    const live = playedTrack(118, seededRandom(7));
    const line = { bar: 64, timeS: START_S + live.grid.beatsS![256]! };
    const { mix } = mixInto(live, steadyTrack(120), { line, maxBars: 8 });
    expect(mix.beatTimesS).toHaveLength(33);
    for (const [beat, beatS] of mix.beatTimesS.entries())
      expect(beatS).toBeCloseTo(START_S + live.grid.beatsS![256 + beat]!, 9);
    expect(mix.incoming.segments.length).toBeGreaterThan(30);
  });

  it('compares the tempo where they meet, not the average of the song', () => {
    // A song that speeds up from 95 to 125 BPM. Its average, 109, is far from 128.
    const beatsS = [0];
    for (let beat = 1; beat <= 512; beat++) beatsS.push(beatsS.at(-1)! + 60 / (95 + beat / 17));
    const live = steadyTrack(109, { beatsS, musicEndS: beatsS.at(-1)! });
    const at = (bar: number) => ({ bar, timeS: START_S + beatsS[bar * 4]! });
    const styleFrom = (bar: number) =>
      mixInto(live, steadyTrack(128), { line: at(bar) }).mix.plan.style;
    expect(styleFrom(8)).toBe('brakeCut');
    expect(styleFrom(108)).toBe('blend');
    // The same song as the next one starts at 95, whatever its average is.
    expect(styleOf(steadyTrack(95), live)).toEqual(['blend', 64]);
    expect(styleOf(steadyTrack(128), live)).toEqual(['brakeCut', 4]);
    const dropped = mixInto(steadyTrack(95), live, { drop: true }).mix.incoming.segments[0]!;
    expect(dropped.rate).toBeCloseTo(0.99, 2);
  });

  it('never overlaps a waltz with four to the floor', () => {
    const waltz = steadyTrack(120, { beatsPerBar: 3 });
    expect(styleOf(steadyTrack(120), waltz)).toEqual(['brakeCut', 4]);
    expect(styleOf(waltz, steadyTrack(120))).toEqual(['brakeCut', 3]);
  });

  it('mixes two waltzes in bars of three', () => {
    const waltz = steadyTrack(120, { beatsPerBar: 3 });
    expect(styleOf(waltz, waltz)).toEqual(['blend', 48]);
    expect(laneAt(mixInto(waltz, waltz).mix.plan, 'incoming', 'low', 24)).toBe(0);
  });

  it('lets a triplet feel ride over a straight beat, and rolls in thirds', () => {
    const triplet = steadyTrack(77, { feel: 'triplet' });
    const rollOf = (live: TrackAnalysis, next: TrackAnalysis) => {
      const { plan } = mixInto(live, next, { preset: 'glitch', maxBars: 8 }).mix;
      return laneAt(plan, 'outgoing', 'roll', 28);
    };
    expect(rollOf(triplet, steadyTrack(80))).toBe(1 / 3);
    expect(rollOf(steadyTrack(80), triplet)).toBe(1 / 2);
  });
});

describe('a bridge', () => {
  const mixes = ['bridge', 'blend'] as const;
  const rock = (bpm: number, options = {}) => steadyTrack(bpm, { sound: SOUNDS.rock, ...options });
  const house = (bpm: number, options = {}) =>
    steadyTrack(bpm, { sound: SOUNDS.house, cues: { dropBar: 16 }, ...options });

  it('is played before what comes after it in the taste, also when the songs would fit together', () => {
    expect(styleOf(rock(120), house(126), { mixes })).toEqual(['bridge', 64]);
    expect(styleOf(rock(120), house(126))).toEqual(['blend', 64]);
    expect(styleOf(rock(120), house(126), { mixes: ['blend', 'bridge'] })).toEqual(['blend', 64]);
  });

  it('takes the place of a cut inside a genre, and is shorter with slow songs', () => {
    expect(styleOf(rock(120), rock(170), { mixes })).toEqual(['bridge', 64]);
    expect(styleOf(rock(120), rock(90), { mixes })).toEqual(['bridge', 48]);
    expect(styleOf(rock(120), rock(90))).toEqual(['brakeCut', 4]);
  });

  it('leaves the other rules alone', () => {
    expect(styleOf(rock(120), house(126), { mixes, drop: true })).toEqual(['dropCut', 0]);
    const unsure = house(120, { confidence: 0.4 });
    expect(styleOf(rock(120), unsure, { mixes })).toEqual(['safeFade', 4]);
  });

  it('needs room in both songs, four beats in a bar, and a song that somebody has listened to', () => {
    const cut = ['brakeCut', 4];
    expect(styleOf(rock(120, { bars: 67 }), house(100), { mixes })).toEqual(cut);
    expect(styleOf(rock(120, { bars: 68 }), house(100), { mixes })).toEqual(['bridge', 48]);
    expect(styleOf(rock(120), rock(100, { bars: 17 }), { mixes })).toEqual(cut);
    expect(styleOf(rock(120), house(100, { beatsPerBar: 3 }), { mixes })).toEqual(cut);
    expect(styleOf(steadyTrack(120), steadyTrack(100), { mixes })).toEqual(cut);
    // One is enough: its beat then plays for both.
    expect(styleOf(steadyTrack(120), rock(100), { mixes })).toEqual(['bridge', 48]);
  });

  it('lands an early drop of the next song on T1, at its own speed', () => {
    const next = house(120, { firstDownbeatS: 0.3 });
    const { mix, arriving } = mixInto(rock(120), next, { mixes });
    expect(arriving.entryBar).toBe(16);
    expect(arriving.segments).toHaveLength(1);
    const [{ atS, sourceS, rate }] = arriving.segments;
    expect(rate).toBe(1);
    expect(atS).toBe(mix.beatTimesS[mix.plan.drums!.aloneBeats[1]]);
    expect(sourceS + mix.endS - atS).toBeCloseTo(sourceAtBeat(next.grid, 64), 9);
  });

  it('leaves one bar later where the song keeps its bass back that long', () => {
    const landsWith = (low: readonly number[]) => {
      const rest = Array(128).fill(-6);
      const levels = { low: [...Array(64).fill(-20), ...low, ...rest], mid: rest, high: rest };
      const next = house(120, { cues: { mixInBar: 64, dropBar: 64 }, levels });
      return mixInto(rock(120), next, { mixes }).arriving.entryBar;
    };
    expect([landsWith([-6]), landsWith([-11]), landsWith([-12])]).toEqual([64, 64, 65]);
  });

  it('does not skip most of a song for a late drop', () => {
    const next = house(120, { cues: { mixInBar: 8, dropBar: 96 } });
    expect(mixInto(rock(120), next, { mixes }).arriving.entryBar).toBe(12);
  });

  it('keeps to the beats of whichever drummer is heard', () => {
    const random = seededRandom(5);
    const live = playedTrack(140, random, { sound: SOUNDS.rock });
    const drummer = playedTrack(114, random, { sound: SOUNDS.house });
    const { mix, arriving } = mixInto(live, drummer, { mixes });
    expect(mix.plan.style).toBe('bridge');
    const { beatTimesS } = mix;
    expect(beatTimesS).toHaveLength(65);
    const [{ atS, sourceS }] = arriving.segments;
    for (let beat = 1; beat <= 16; beat++) {
      const inLive = sourceAtBeat(live.grid, 256 + beat) - sourceAtBeat(live.grid, 256);
      expect(beatTimesS[beat]! - beatTimesS[0]!).toBeCloseTo(inLive, 9);
      const inNext = sourceS + beatTimesS[48 + beat]! - atS;
      expect(inNext).toBeCloseTo(sourceAtBeat(drummer.grid, beat), 9);
    }
    // No beat is much longer or shorter than the one before it.
    const lengths = beatTimesS.slice(1).map((timeS, i) => timeS - beatTimesS[i]!);
    for (const [i, length] of lengths.slice(1).entries())
      expect(Math.abs(Math.log(length / lengths[i]!))).toBeLessThan(0.04);
  });

  const withSeed = (live: TrackAnalysis, next: TrackAnalysis, seed: number) => {
    const band = { seed, routines: [] };
    const taste: Taste = { ...tasteOf('auto', live, next), mixes: ['bridge'], band };
    const { mix } = planMix(
      onDeck(live),
      { deck: 'B', analysis: next },
      { line: { bar: 64, timeS: START_S + (64 * 240) / live.grid.bpm }, taste, maxBars: 8 },
    );
    return mix;
  };

  describe('the band knows of both songs', () => {
    const plansOf = (live: TrackAnalysis, next: TrackAnalysis) =>
      Array.from({ length: 40 }, (_, seed) => withSeed(live, next, seed).plan);
    const routinesOf = (...songs: Parameters<typeof plansOf>) =>
      new Set(plansOf(...songs).map(({ drums }) => drums!.routine));
    const key = { camelot: '8B', confidence: 1 };

    it('whether they are gentle', () => {
      const jazz = steadyTrack(120, { sound: SOUNDS.jazz, key });
      for (const songs of [[jazz, rock(120)] as const, [rock(120), jazz] as const])
        expect(routinesOf(...songs)).toEqual(new Set(['hush', 'talk', 'circle']));
      expect(routinesOf(rock(120), house(120))).not.toContain('hush');
    });

    it('whether the next one has a moment that a build-up can lead to', () => {
      const live = rock(120, { key });
      expect(routinesOf(live, house(120, { key }))).toContain('climb');
      expect(routinesOf(live, house(120, { key, cues: {} }))).not.toContain('climb');
    });

    it('whether the live one fades away', () => {
      const band = Array.from({ length: 68 }, (_, bar) => (bar < 64 ? 0 : -7));
      const levels = { low: band, mid: band, high: band };
      const lanesOf = (live: TrackAnalysis) =>
        new Set(plansOf(live, house(120)).flatMap(({ outgoing }) => Object.keys(outgoing)));
      const key = { camelot: '8A', confidence: 1 };
      expect(lanesOf(rock(120, { bars: 68, key }))).toContain('roll');
      expect(lanesOf(rock(120, { bars: 68, key, levels }))).toEqual(new Set(['fader', 'hpf']));
    });

    it('whether they are in triplets', () => {
      const offBeats = (live: TrackAnalysis) => {
        const hits = plansOf(live, house(120)).flatMap(({ drums }) => drums!.hits);
        const over = hits.filter(({ beat }) => beat < 12).map(({ beat }) => beat % 1);
        return over.filter((part) => Math.abs(part - 1 / 2) < 1e-9).length;
      };
      expect(offBeats(rock(120))).toBeGreaterThan(0);
      expect(offBeats(rock(120, { feel: 'triplet' }))).toBe(0);
    });
  });

  it('has the last tempo some beats before a pulse leads into half or double of it', () => {
    const ofRoutine = (live: TrackAnalysis, next: TrackAnalysis, wanted: Routine) => {
      for (let seed = 0; ; seed++) {
        const mix = withSeed(live, next, seed);
        if (mix.plan.drums!.routine === wanted) return mix;
      }
    };
    const key = { camelot: '8A', confidence: 1 };
    const beatsBefore = (wanted: Routine) => {
      const { plan, beatTimesS } = ofRoutine(rock(87, { key }), house(180, { key }), wanted);
      const turn = 2 * plan.drums!.aloneBeats[0];
      return [3, 2, 1].map((n) => beatTimesS[turn - n + 1]! - beatTimesS[turn - n]!);
    };
    const [moving, ...held] = beatsBefore('hinge');
    for (const beatS of held) expect(beatS).toBeCloseTo(60 / 90, 9);
    expect(moving).toBeGreaterThan(60 / 90 + 0.001);
    expect(beatsBefore('circle')[1]).toBeGreaterThan(60 / 90 + 0.001);
  });
});

it('knows how loud a song is where our band meets it, but follows it only so far', () => {
  const inBars = (...db: readonly number[]) =>
    steadyTrack(120, {
      bars: 24,
      levels: { low: db.flatMap((bar) => Array(8).fill(bar)), mid: SILENT, high: SILENT },
    });
  const song = inBars(-2, 1, -20);
  expect(lufsIn(song, 0)).toBeCloseTo(-16, 2);
  expect(lufsIn(song, 8)).toBeCloseTo(-13, 2);
  expect(lufsIn(song, 16)).toBe(-17);
  expect(lufsIn(inBars(9, 9, 9), 0)).toBe(-11);
  // One bar in which nothing happens is no quiet place, and there may be none before the first bar.
  expect(lufsIn(song, -8)).toBeCloseTo(-14, 9);
  // Nobody has measured its bars, and it cannot be turned up as far as others.
  expect(lufsIn(steadyTrack(120, { integratedLufs: -17, samplePeakDb: -1 }), 0)).toBeCloseTo(
    -15,
    9,
  );
});

it('does not take a missing bar for a late bass', () => {
  expect(isBassLate(steadyTrack(120), 0)).toBe(false);
  expect(isBassLate(steadyTrack(120, { levels: { low: [-20], mid: [0], high: [0] } }), 0)).toBe(
    false,
  );
});

it('knows when a song already fades away, from how loud its bars are', () => {
  const endingAt = (db: number) => {
    const band = Array.from({ length: 64 }, (_, bar) => (bar < 60 ? 0 : db));
    return steadyTrack(120, { bars: 64, levels: { low: band, mid: band, high: band } });
  };
  expect(fadesOver(endingAt(-7), 60, 4)).toBe(true);
  expect(fadesOver(endingAt(-5), 60, 4)).toBe(false);
  expect(fadesOver(endingAt(-7), 56, 4)).toBe(false);
  expect(fadesOver(steadyTrack(120, { bars: 64 }), 60, 4)).toBe(false);
});
