import { beforeEach, expect, it, vi } from 'vitest';
import type { DrumPart, Hit } from '../core/plan.ts';
import type { BandSound, BandSounds, Take } from './band-sounds.ts';
import { Drummer } from './drummer.ts';
import { FakeBuffer, FakeNode, useFakeAudio, type FakeSource } from './fake-audio.ts';

vi.mock('./deck-strip.ts', () => ({
  DeckStrip: class {
    readonly input = new FakeNode();
    readonly output = this.input;
    reset() {}
    follow() {}
  },
}));

const RATE = 48_000;
/** Two seconds of silence, a beat every half second, and then faster. */
const BEATS_S = [2, 2.5, 3, 3.5, 4, 4.4, 4.8, 5.2, 5.6];

let sources: FakeSource[];
beforeEach(() => (sources = useFakeAudio()));

const take = (facts: Partial<Take> = {}): Take => ({
  buffer: new FakeBuffer({ length: 2 * RATE, sampleRate: RATE }) as unknown as AudioBuffer,
  ...{ attackS: 0, gain: 1 },
  ...facts,
});
const recorded = (takes: readonly Take[], pan?: number): BandSound => ({
  ...{ isRecorded: true, takes },
  ...(pan && { pan }),
});
const hit = (facts: Partial<Hit> = {}): Hit => ({
  ...{ drum: 'rockSnare', kit: 'rock', beat: 0, gain: 1, take: 0 },
  ...facts,
});

function play(hits: readonly Hit[], soundOf: (hit: Hit) => BandSound, nowS = 0): FakeSource[] {
  const part = { hits, lanes: {} } as unknown as DrumPart;
  const sounds = {
    of: (kit: string, drum: string) =>
      soundOf(hits.find((each) => each.kit === kit && each.drum === drum)!),
  } as unknown as BandSounds;
  new Drummer({ currentTime: nowS, sampleRate: RATE } as BaseAudioContext).play(
    part,
    BEATS_S,
    sounds,
  );
  return sources;
}
/** Which of the takes were played. */
const numbersOf = (played: readonly FakeSource[], takes: readonly Take[]) =>
  played.map((stroke) => takes.findIndex(({ buffer }) => Object.is(buffer, stroke.buffer)));

it('begins so early that the stroke is on its beat, as loose as the hand is', () => {
  const swell = take({ attackS: 1.25, gain: 1.5 });
  const [first, second] = play(
    [hit({ beat: 1, gain: 0.5, lateS: 0.01 }), hit({ beat: 4.5, gain: 0.5, lateS: -0.004 })],
    () => recorded([swell]),
  );
  expect(first).toMatchObject({ startS: expect.closeTo(2.5 + 0.01 - 1.25), offsetS: 0, rate: 1 });
  expect(second!.startS).toBeCloseTo(4.2 - 0.004 - 1.25);
  for (const at of [0, 3, 9]) expect(first!.level.at(at)).toBe(0.75);
});

it('comes in where a sound would be by now when it should have begun already', () => {
  const [late] = play([hit({ beat: 1 })], () => recorded([take({ attackS: 1.25 })]), 2);
  expect(late!.startS).toBeCloseTo(2.01);
  expect(late!.offsetS).toBeCloseTo(2.01 - 1.25);
  // In the middle of a sound, so not at once.
  expect(late!.level.at(2.01)).toBe(0);
  expect(late!.level.at(2.012)).toBeCloseTo(1); // An octave higher it runs twice as fast, and is twice as far by then.
  sources.length = 0;
  const note = { hz: 110, beats: 4 };
  const [fast] = play(
    [hit({ drum: 'picked', beat: 1, note })],
    () => recorded([take({ attackS: 1.25, hz: 55 })]),
    2,
  );
  expect(fast).toMatchObject({ rate: 2, startS: expect.closeTo(2.01) });
  expect(fast!.offsetS).toBeCloseTo(2 * (2.01 - (2.5 - 1.25 / 2)));
});

it('takes one recording after the other, and soft ones for soft strokes', () => {
  const takes = [take(), take(), take({ isSoft: true })];
  const strokes = [0, 1, 2, 13].map((number, beat) => hit({ beat, take: number }));
  const gentle = [4, 5].map((number, i) => hit({ beat: 5 + i, take: number, isSoft: true }));
  const played = play([...strokes, ...gentle], () => recorded(takes));
  expect(numbersOf(played, takes)).toEqual([0, 1, 0, 1, 2, 2]);
  // One that has no soft recordings only turns down.
  sources.length = 0;
  const hard = takes.slice(0, 2);
  const [stroke] = play([hit({ isSoft: true, take: 1 })], () => recorded(hard));
  expect(numbersOf([stroke!], hard)).toEqual([1]);
});

it('plays a note from the nearest pitch, and all recordings of that in turn', () => {
  // As in the kits: two takes of one string, some cents apart, and a string five semitones higher.
  const takes = [82.41, 82.26, 110].map((hz) => take({ hz, attackS: 0.002 }));
  const note = { hz: 87.31, beats: 1 };
  const played = play(
    [0, 1, 2, 3].map((number) => hit({ drum: 'picked', beat: number, take: number, note })),
    () => recorded(takes),
  );
  expect(numbersOf(played, takes)).toEqual([0, 1, 0, 1]);
  for (const [i, { rate, startS }] of played.entries()) {
    expect(rate).toBeCloseTo(note.hz / [82.41, 82.26][i % 2]!, 6);
    // Played faster, it gets to its beat sooner.
    expect(startS).toBeCloseTo(BEATS_S[i]! - 0.002 / rate, 4);
    expect(startS * RATE).toBeCloseTo(Math.round(startS * RATE), 6);
  }
});

it('lets a note go so that it is silent when the next one begins', () => {
  const fadeOf = (drum: Hit['drum'], beats: number, isRecorded = true) => {
    sources.length = 0;
    const note = { hz: 220, beats };
    const sound = { isRecorded, takes: [take({ hz: 220 })] };
    const [stroke] = play([hit({ drum, beat: 1, note, lateS: 0.008 })], () => sound);
    const endS = 2.5 + beats / 2;
    // The hand was late, but the end is not.
    expect(stroke!.stopS).toBeCloseTo(endS);
    expect(stroke!.level.at(2.508)).toBe(0);
    expect(stroke!.level.at(endS)).toBe(0);
    const heldMs = Array.from({ length: 1000 * beats }, (_, ms) => ms).filter(
      (ms) => stroke!.level.at(2.5 + ms / 1000) > 0.999,
    );
    return { inMs: heldMs[0]! - 8, outMs: 1000 * (endS - 2.5) - heldMs.at(-1)! };
  };
  expect(fadeOf('upright', 2)).toEqual({ inMs: 2, outMs: 30 });
  expect(fadeOf('keys', 2)).toEqual({ inMs: 2, outMs: 60 });
  expect(fadeOf('keys', 2, false)).toEqual({ inMs: 8, outMs: 8 });
  // A short note fades over its second half.
  expect(fadeOf('horn', 0.2).outMs).toBeCloseTo(46, 0);
});

it('closes a hat with the next stroke of that pair, and leaves those of the other drummer alone', () => {
  const [open, pedal, closed, other, snare] = play(
    [
      hit({ drum: 'openHat', gain: 0.8, beat: 0 }),
      hit({ drum: 'pedalHat', beat: 0 }),
      hit({ drum: 'hat', beat: 1, lateS: 0.005 }),
      hit({ drum: 'hat', kit: 'house', beat: 1.5 }),
      hit({ beat: 2 }),
    ],
    () => recorded([take()]),
  );
  for (const [stroke, gain] of [[open!, 0.8] as const, [pedal!, 1] as const]) {
    expect(stroke.level.at(2.505)).toBe(gain);
    expect(stroke.level.at(2.52)).toBeCloseTo(gain / 2);
    expect(stroke.level.at(2.535)).toBe(0);
    expect(stroke.stopS).toBeCloseTo(2.535);
  }
  for (const stroke of [closed!, other!, snare!]) {
    expect(stroke.stopS).toBe(Infinity);
    expect(stroke.level.at(9)).toBe(1);
  }
});

it('puts every player in one place, and never plays to one ear only', () => {
  const pans = { rockKick: undefined, scrape: -0.3, tick: -0.3, cowbell: 0.35 } as const;
  const drums = Object.keys(pans) as (keyof typeof pans)[];
  const hits = [...drums, ...drums].map((drum, beat) => hit({ drum, beat, take: beat }));
  const played = play(hits, ({ drum }) => recorded([take()], pans[drum as keyof typeof pans]));
  const places = new Set(played.map(({ place }) => place));
  expect([...places].map(({ options }) => options['pan'])).toEqual([undefined, -0.3, 0.35]);
  // The middle of a panner is 3 dB down.
  expect(played.slice(0, 2).map(({ level }) => level.at(9))).toEqual([1, Math.SQRT2]);
  // A worklet leaves the right side silent when it is given one channel.
  expect(played[0]!.place.options).toMatchObject({
    ...{ channelCount: 2, channelCountMode: 'explicit' },
  });
});

it('rounds off the peaks of all of them together, and changes nothing below', () => {
  const [stroke] = play([hit()], () => recorded([take()]));
  let shaper = stroke!.place;
  while (!shaper.options['curve']) shaper = shaper.target!;
  const curve = shaper.options['curve'] as Float32Array;
  // Full scale is a quarter of the way out, and what goes in is made that much smaller.
  const shaped = (sample: number) =>
    curve[Math.round(((sample / 4 + 1) / 2) * (curve.length - 1))]!;
  expect(shaped(0)).toBe(0);
  for (const sample of [-0.375, 0.125, 0.375]) expect(shaped(sample)).toBeCloseTo(sample, 6);
  expect(shaped(1)).toBeLessThan(0.8);
  expect(shaped(-4)).toBeCloseTo(-0.8, 3);
});
