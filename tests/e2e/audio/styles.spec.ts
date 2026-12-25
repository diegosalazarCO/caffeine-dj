// The echo of a deck: the handovers that are made of it, and the touches inside a song.
import { listen } from '../../../scripts/listen.ts';
import { playedTrack } from '../../../src/core/fake-tracks.ts';
import { seededRandom } from '../../../src/core/lib/random.ts';
import { sourceAtBeat } from '../../../src/core/grid.ts';
import { gainToDb } from '../../../src/core/lib/decibels.ts';
import { tasteFor, type Preset } from '../../../src/core/style.ts';
import { chooseTouch, type TouchStyle } from '../../../src/core/touches.ts';
import type { TrackAnalysis } from '../../../src/core/track.ts';
import { expect, RATE, report, steady, test, track, type Lab } from './lab.ts';
import { attacksIn, difference, peakOf, rms, treblePeaks } from './measure.ts';

test.describe.configure({ timeout: 400_000 });

const LIMITER_S = 0.005;
/** As in `set.spec.ts`: clearly weaker than the attack of a kick. */
const NO_CLICK = 3e-4;
const seconds = (samples: Float32Array, from: number, to: number) =>
  samples.subarray(Math.round(from * RATE), Math.round(to * RATE));
const mixesOf = ({ commands }: Awaited<ReturnType<Lab['set']>>) =>
  commands.flatMap((command) => (command.type === 'mix' ? [command.mix] : []));

const noBeat = (bpm: number): TrackAnalysis => {
  const analysis = steady(bpm);
  return { ...analysis, grid: { ...analysis.grid, confidence: 0 } };
};

const firstSeed = (suits: (seed: number) => boolean) => {
  for (let seed = 0; ; seed++) if (suits(seed)) return seed;
};
/** Only the DJ itself does this one. */
const sinking = { live: steady(124), next: noBeat(128) };
const sinkSeed = firstSeed((seed) => {
  const habits = { preset: 'auto', seed, played: [], routines: [] } as const;
  return tasteFor(habits, sinking.live, sinking.next).fade === 'sinkFade';
});

interface Handover {
  readonly style: string;
  readonly preset: Preset;
  readonly seed?: number;
  readonly live: TrackAnalysis;
  readonly next: TrackAnalysis;
}

const HANDOVERS: readonly Handover[] = [
  { style: 'relay', preset: 'relay', live: steady(124), next: steady(128) },
  { style: 'echo', preset: 'echo', live: steady(124), next: steady(128) },
  { style: 'echoCut', preset: 'echo', live: steady(124), next: steady(150) },
  { style: 'echoFade', preset: 'echo', live: steady(124), next: noBeat(128) },
  { style: 'sinkFade', preset: 'auto', seed: sinkSeed, ...sinking },
];

for (const { style, preset, seed, live, next } of HANDOVERS)
  test(`hands over in a ${style} without a click, a gap or a weak first kick`, async ({
    lab,
  }, info) => {
    const options = { durationS: 56, maxSoloBars: 8, preset, ...(seed !== undefined && { seed }) };
    const pair = (live2: object, next2: object) => [
      track('live', live, live2),
      track('next', next, next2),
    ];
    const drones = pair({ droneHz: 220 }, { droneHz: 311 });
    const drone = await lab.set(`${style}-drone`, { ...options, tracks: drones });
    const click = Math.max(...treblePeaks(seconds(drone.channels[0]!, 1, 55)));
    const set = await lab.set(style, { ...options, tracks: pair({}, {}) });
    const [mix] = mixesOf(set);
    const samplePeakDb = gainToDb(peakOf(set.channels));
    // The set goes on with other styles, which have their own tests.
    const { silences, loudnessBump } = listen(set.file, { from: 0.6, to: mix!.endS + 8 });
    // Without its bass, the made-up song itself rests for up to 0.09 s between two kicks.
    const gaps = silences.filter(({ startS, endS }) => endS - startS > 0.1);
    // Where the bass of the next song comes in.
    const [bassBeat] = mix!.plan.incoming.low?.at(-1) ?? [mix!.plan.beats];
    const heardBpm = next.grid.bpm * mix!.incoming.segments.at(-1)!.rate;
    const kicksDb = [0, 1, 2, 3].map((beat) => {
      const atS = mix!.beatTimesS[bassBeat]! + LIMITER_S + (beat * 60) / heardBpm;
      return gainToDb(rms(seconds(set.channels[0]!, atS, atS + 0.15)));
    });
    report(info, { style: mix!.plan.style, click, samplePeakDb, silences, loudnessBump, kicksDb });
    expect(mix!.plan.style).toBe(style);
    expect(click).toBeLessThan(NO_CLICK);
    expect(samplePeakDb).toBeLessThanOrEqual(-1);
    expect(gaps).toEqual([]);
    expect(loudnessBump.lu).toBeLessThan(2);
    if (!mix!.plan.style.endsWith('Fade'))
      for (const level of kicksDb) expect(Math.abs(level - kicksDb[3]!)).toBeLessThan(1);
  });

test('the repeats come three quarters of a beat apart, get weaker, and ring on under the next song', async ({
  lab,
}, info) => {
  // Its only kick in the last bar is on beat 33, the second one. The next song is silent after its first.
  const tracks = [
    track('100', steady(100), { onlyKickEvery: 11 }),
    track('150', steady(150), { onlyKickEvery: 64 }),
  ];
  const set = await lab.set('echo-out', { tracks, durationS: 27, maxSoloBars: 8, preset: 'echo' });
  const [mix] = mixesOf(set);
  const kickS = mix!.beatTimesS[1]!;
  const repeats = attacksIn(set.channels[0]!, kickS - 0.05, mix!.endS + 2.5, 1.2e-5).filter(
    // The first kick of the next song.
    ({ atS }) => Math.abs(atS - LIMITER_S - mix!.endS) > 0.03,
  );
  const beats = repeats.map(({ atS }) => ((atS - LIMITER_S - kickS) * 100) / 60);
  report(info, { style: mix!.plan.style, beats, peaks: repeats.map(({ peak }) => peak) });
  expect(mix!.plan.style).toBe('echoCut');
  // The kick itself, two repeats in the last bar, one on T1, and more after it.
  expect(repeats.length).toBeGreaterThanOrEqual(5);
  for (const beat of beats)
    expect(Math.abs(beat / 0.75 - Math.round(beat / 0.75))).toBeLessThan(0.02);
  for (const [i, { peak }] of repeats.entries())
    if (i > 1) expect(peak).toBeLessThan(repeats[i - 1]!.peak);
  expect(beats.at(-1)).toBeGreaterThan(4);
});

const LIFT_BAR = 16;
const song = (options: object = {}) =>
  track('124', { ...steady(124), cues: { liftBars: [LIFT_BAR] } }, options);
/** With this one the DJ begins with the touch in question. */
const seedFor = (style: TouchStyle) =>
  firstSeed(
    (seed) => chooseTouch(steady(124), null, seededRandom(seed + LIFT_BAR)).style === style,
  );

for (const style of ['throw', 'bassOut', 'riser', 'stutter'] as const)
  test(`a ${style} leads into the lift without a click, and lets go on its downbeat`, async ({
    lab,
  }, info) => {
    const options = { durationS: 38, maxSoloBars: Infinity };
    const auto = { ...options, preset: 'auto', seed: seedFor(style) } as const;
    const drone = await lab.set(`${style}-drone`, { ...auto, tracks: [song({ droneHz: 220 })] });
    const click = Math.max(...treblePeaks(seconds(drone.channels[0]!, 1, 38)));
    const set = await lab.set(style, { ...auto, tracks: [song()] });
    const plain = await lab.set(`${style}-plain`, { ...options, tracks: [song()] });
    const touches = set.commands.filter((command) => command.type === 'touch');
    const [{ beatTimesS, touch }] = touches as [(typeof touches)[0] & { type: 'touch' }];
    const [startS, endS] = [beatTimesS[0]!, beatTimesS.at(-1)!];
    /** How far the song is from itself without the touch. */
    const changeDb = (fromS: number, toS: number) => {
      const [a, b] = [set, plain].map(({ channels }) =>
        seconds(channels[0]!, fromS + LIMITER_S, toS + LIMITER_S),
      );
      return gainToDb(rms(difference(a!, b!)) / rms(b!));
    };
    const change = {
      before: changeDb(startS - 2, startS - 0.01),
      during: changeDb(startS, endS),
      after: changeDb(endS + 0.05, endS + 0.45),
      later: changeDb(endS + 5, endS + 6),
    };
    const samplePeakDb = gainToDb(peakOf(set.channels));
    report(info, { style: touch.style, endS, click, change, samplePeakDb });
    expect(touches).toHaveLength(1);
    expect(touch.style).toBe(style);
    expect(click).toBeLessThan(NO_CLICK);
    expect(samplePeakDb).toBeLessThanOrEqual(-1);
    expect(change.before).toBeLessThan(-60);
    // A throw leaves the song as it is and adds an echo of its upper half, of which this song has little.
    expect(change.during).toBeGreaterThan(style === 'throw' ? -35 : -3);
    // Whatever is left there is the echo.
    expect(change.after).toBeLessThan(-20);
    if (style === 'throw') expect(change.after).toBeGreaterThan(-35);
    expect(change.later).toBeLessThan(-50);
  });

/** Each touch, and a mix that moves the same controls. */
const NEIGHBOURS = [
  ['throw', 'relay', 440],
  ['bassOut', 'relay', 110],
  ['riser', 'sweep', 110],
  ['stutter', 'glitch', 220],
] as const;

for (const [style, preset, droneHz] of NEIGHBOURS)
  test(`a ${preset} that begins where a ${style} ends does not click`, async ({ lab }, info) => {
    // A drummer's beats are not all as long, so the echo has to change its pace.
    const played = playedTrack(124, seededRandom(39), {
      ...{ bars: 64, wander: 0.05, cues: { liftBars: [LIFT_BAR] } },
    });
    const liftS = sourceAtBeat(played.grid, 4 * LIFT_BAR);
    const set = await lab.set(`${style}-then-${preset}`, {
      ...{ durationS: liftS + 20, maxSoloBars: Infinity, preset: 'auto', seed: seedFor(style) },
      tracks: [track('live', played, { droneHz }), track('next', steady(124), { droneHz: 311 })],
      gestures: [
        { atS: liftS - 1, type: 'preset', preset },
        { atS: liftS - 0.9, type: 'mixNext' },
      ],
    });
    const [touch, mix] = set.commands.filter(({ type }) => type === 'touch' || type === 'mix');
    if (touch?.type !== 'touch' || mix?.type !== 'mix') throw new Error('No mix after a touch');
    const { startS, plan, echoS } = mix.mix;
    const click = Math.max(...treblePeaks(seconds(set.channels[0]!, 1, liftS + 19)));
    const retimedMs = 1000 * Math.abs(echoS - touch.echoS);
    report(info, { touch: touch.touch.style, mix: plan.style, retimedMs, click });
    expect([touch.touch.style, plan.style]).toEqual([style, preset]);
    expect(startS).toBeCloseTo(touch.beatTimesS.at(-1)!, 6);
    if (preset === 'relay') expect(retimedMs).toBeGreaterThan(0.3);
    expect(click).toBeLessThan(NO_CLICK);
  });

test('a drop in the middle of a touch leaves nothing of the old bass behind', async ({
  lab,
}, info) => {
  const beatS = 60 / 124;
  const liftS = 0.4 + 4 * LIFT_BAR * beatS;
  const set = await lab.set('drop-in-touch', {
    ...{ durationS: liftS + 2, maxSoloBars: Infinity, preset: 'auto', seed: seedFor('bassOut') },
    // Silent after its first kick.
    tracks: [song(), track('next', steady(124), { onlyKickEvery: 256 })],
    gestures: [
      { atS: liftS - 8.5 * beatS, type: 'buildDown' },
      { atS: liftS - 8.3 * beatS, type: 'mixNext' },
      { atS: liftS - 5 * beatS, type: 'buildUp' },
    ],
  });
  const [touch, mix] = set.commands.filter(({ type }) => type === 'touch' || type === 'mix');
  if (touch?.type !== 'touch' || mix?.type !== 'mix') throw new Error('No drop after a touch');
  const { startS, plan } = mix.mix;
  const restDb = gainToDb(rms(seconds(set.channels[0]!, startS + 0.35, startS + 1.5)));
  report(info, { touch: touch.touch.style, style: plan.style, startS, restDb });
  expect(touch.touch.style).toBe('bassOut');
  expect(plan.style).toBe('dropCut');
  // In the touch, after its bass has gone into the echo.
  expect(startS).toBeGreaterThan(touch.beatTimesS[0]!);
  expect(startS).toBeLessThan(touch.beatTimesS.at(-1)!);
  expect(restDb).toBeLessThan(-60);
});
