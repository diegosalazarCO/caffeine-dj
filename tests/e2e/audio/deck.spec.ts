import { sourceAt, timeOfBeat, type Deck, type Segment } from '../../../src/core/deck.ts';
import { playedTrack } from '../../../src/core/fake-tracks.ts';
import { seededRandom } from '../../../src/core/lib/random.ts';
import { sourceAtBeat } from '../../../src/core/grid.ts';
import { gainToDb } from '../../../src/core/lib/decibels.ts';
import { planMix } from '../../../src/core/transition.ts';
import { expect, RATE, report, steady, test, track } from './lab.ts';
import {
  difference,
  kickErrorsMs,
  largestJump,
  meanAndWorst,
  peakOf,
  rms,
  toneLevel,
  treblePeaks,
} from './measure.ts';

test.describe.configure({ timeout: 120_000 });

/** A deck that is new, or has just stopped, needs 0.4 s before its first beat comes out whole. */
const LEAD_S = 0.5;
const TRACK_124 = track('124', steady(124, 20)).music;
const TRACK_128 = track('128', steady(128, 20)).music;

test('plays a track in chunks exactly like one buffer, and frees what it played', async ({
  lab,
}, info) => {
  const options = {
    source: track('long', steady(124, 32)).music,
    // Crosses chunk borders at two speeds, jumps ahead and then back again.
    segments: [
      { atS: 0.3, sourceS: 0, rate: 1.03 },
      { atS: 10, sourceS: 9.991, rate: 0.95 },
      { atS: 16, sourceS: 54, rate: 1 },
      { atS: 24, sourceS: 20, rate: 1 },
    ],
    durationS: 28,
  };
  // At 22 s the playhead is at 60 s. 48 s stay for loops, so one chunk of 8 s can go.
  const chunked = await lab.deck({ ...options, freeAtS: 22 });
  const whole = await lab.deck({ ...options, chunkS: 100 });
  for (const c of [0, 1])
    expect(largestJump(difference(chunked.channels[c]!, whole.channels[c]!))).toBe(0);
  expect(peakOf(whole.channels)).toBeGreaterThan(0.5);
  expect(chunked.loadedS).toBe(whole.heldS);
  expect(chunked.loadedS - chunked.heldS).toBe(8);
  report(info, { loadedS: chunked.loadedS, heldS: chunked.heldS });
});

test('changes nothing at normal speed', async ({ lab }, info) => {
  const [source] = await lab.samplesOf(TRACK_124);
  const { channels } = await lab.deck({
    source: TRACK_124,
    segments: [{ atS: 0.5, sourceS: 0, rate: 1 }],
    durationS: 12,
  });
  const heard = channels[0]!.subarray(1 * RATE, 11 * RATE);
  const original = source!.subarray(0.5 * RATE, 10.5 * RATE);
  const errorDb = gainToDb(rms(difference(heard, original)) / rms(original));
  report(info, { errorDb });
  expect(errorDb).toBeLessThan(-100);
});

test('changes speed but not pitch', async ({ lab }, info) => {
  const { channels } = await lab.deck({
    source: { toneHz: 440, durationS: 20 },
    segments: [{ atS: 0.3, sourceS: 0, rate: 1.05 }],
    durationS: 12,
  });
  // The source has one channel, and both ears get it.
  expect(peakOf([difference(channels[0]!, channels[1]!)])).toBeLessThan(0.001);
  const heard = channels[0]!.subarray(1 * RATE, 11 * RATE);
  // Over 10 seconds a tone 0.1 Hz away already counts as another one.
  const levels = Object.fromEntries(
    [439.8, 439.9, 440, 440.1, 440.2, 462].map((hz) => [hz, toneLevel(heard, hz)]),
  );
  report(info, { levels });
  expect(levels[440]).toBeGreaterThan(0.49);
  expect(levels[439.9]).toBeLessThan(0.01);
  expect(levels[440.1]).toBeLessThan(0.01);
  expect(levels[462]).toBeLessThan(0.01);
});

test('takes another track, with its first beat intact', async ({ lab }, info) => {
  const [second] = await lab.samplesOf(TRACK_128);
  const segment = { atS: 5.4, sourceS: 0.1, rate: 1 };
  const { channels } = await lab.deck({
    source: TRACK_124,
    segments: [{ atS: LEAD_S, sourceS: 0, rate: 1 }],
    swap: { atS: 5, source: TRACK_128, segment },
    durationS: 10,
  });
  const heard = channels[0]!.subarray(segment.atS * RATE, 9 * RATE);
  const from = Math.round(segment.sourceS * RATE);
  const original = second!.subarray(from, from + heard.length);
  const errorDb = gainToDb(rms(difference(heard, original)) / rms(original));
  report(info, { errorDb });
  expect(errorDb).toBeLessThan(-40);
});

test('holds only the last track it was given', async ({ page, lab: _ }) => {
  const { loads, unload } = await page.evaluate(([a, b]) => globalThis.harness.overtake(a, b), [
    { toneHz: 440, durationS: 100 },
    { toneHz: 440, durationS: 30 },
  ] as const);
  expect(loads).toEqual({ outcomes: ['rejected', 'fulfilled'], heldS: 30 });
  expect(unload).toEqual({ outcomes: ['rejected', 'fulfilled'], heldS: 0 });
});

test('refuses a track it would play at the wrong pitch', async ({ page, lab: _ }) => {
  const load = (rate: number) => page.evaluate((r) => globalThis.harness.loadAtRate(r), rate);
  expect(await load(44_100)).toContain('sample rate');
  expect(await load(RATE)).toBeNull();
});

test('follows two drummers beat by beat through 129 speeds queued in advance', async ({
  lab,
}, info) => {
  // The next track plays at double time, and every one of its beats is pinned.
  const random = seededRandom(7);
  const live: Deck = {
    id: 'A',
    analysis: playedTrack(78, random, { bars: 40, wander: 0.015 }),
    segments: [{ atS: 0, sourceS: 0, rate: 1 }],
    entryBar: 0,
  };
  const next = playedTrack(152, random, { bars: 64, wander: 0.015 });
  const line = { bar: 0, timeS: timeOfBeat(live, 0) };
  const { mix, arriving } = planMix(
    { ...live, segments: [{ atS: LEAD_S, sourceS: 0.4, rate: 1 }] },
    { deck: 'B', analysis: next },
    {
      line,
      taste: {
        ...{ mixes: ['blend'], reserve: [], cut: 'brakeCut', fade: 'safeFade' },
        band: { seed: 0, routines: [] },
      },
      maxBars: 16,
    },
  );
  const { segments } = mix.incoming;
  expect(mix.plan.beatMatched).toBe(true);
  expect(segments.length).toBe(129);

  const music = track('drummer', next).music;
  const [source] = await lab.samplesOf(music);
  const durationS = mix.endS + 4;
  const { channels } = await lab.deck({ source: music, segments, durationS });
  const kicks = Array.from({ length: 128 }, (_, beat) => {
    const heardS = timeOfBeat(arriving, beat);
    const { rate } = segments.findLast(({ atS }) => atS <= heardS + 1e-6)!;
    return { heardS, trackS: sourceAt(arriving, heardS), rate };
  });
  // The core put these beats on the live drummer's: two for each of hers.
  for (const [beat, timeS] of mix.beatTimesS.entries())
    expect(timeOfBeat(arriving, 2 * beat)).toBeCloseTo(timeS, 6);
  const errors = meanAndWorst(kickErrorsMs(channels[0]!, source!, kicks));
  const rates = segments.map(({ rate }) => rate);
  report(info, { ...errors, slowest: Math.min(...rates), fastest: Math.max(...rates) });
  expect(Math.abs(errors.worst)).toBeLessThan(5);
  expect(Math.abs(errors.mean)).toBeLessThan(1);
});

test('repeats a loop on the beat and without a click', async ({ lab }, info) => {
  const { analysis } = TRACK_124;
  const bar = (n: number) => sourceAtBeat(analysis.grid, n * 4);
  const start: Segment = { atS: LEAD_S, sourceS: bar(1), rate: 1.04 };
  const render = async (music: typeof TRACK_124) =>
    lab.deck({
      source: music,
      segments: [start],
      loop: { fromS: bar(1), toS: bar(3) },
      durationS: 16,
    });
  const [source] = await lab.samplesOf(TRACK_124);
  const { channels } = await render(TRACK_124);
  const beatS = 60 / 124 / start.rate;
  const kicks = Array.from({ length: 28 }, (_, beat) => ({
    heardS: start.atS + beat * beatS,
    trackS: sourceAtBeat(analysis.grid, 4 + (beat % 8)),
    rate: start.rate,
  }));
  const errors = meanAndWorst(kickErrorsMs(channels[0]!, source!, kicks));
  const drone = await render({ ...TRACK_124, droneHz: 220 });
  const click = Math.max(...treblePeaks(drone.channels[0]!.subarray(RATE)));
  report(info, { ...errors, click });
  expect(Math.abs(errors.worst)).toBeLessThan(5);
  expect(Math.abs(errors.mean)).toBeLessThan(1);
  expect(click).toBeLessThan(3e-4);
});
