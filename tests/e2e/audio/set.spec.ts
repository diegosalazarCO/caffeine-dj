// Whole sets, played by the real Session through the real mixer.
import { listen } from '../../../scripts/listen.ts';
import { playedTrack, seededRandom, SOUNDS } from '../../../src/core/fake-tracks.ts';
import { gainToDb, powerToDb } from '../../../src/core/lib/decibels.ts';
import type { Mix } from '../../../src/core/plan.ts';
import { expect, RATE, report, steady, test, track, type Lab } from './lab.ts';
import {
  attacksIn,
  difference,
  kickErrorsMs,
  kicksOf,
  meanAndWorst,
  peakOf,
  rms,
  treblePeaks,
  turnsOf,
} from './measure.ts';
import { perform } from './tracks.ts';

test.describe.configure({ timeout: 400_000 });

const LIMITER_S = 0.005;
/** Clearly weaker than the attack of a kick, on the scale of `treblePeaks`. */
const NO_CLICK = 3e-4;
const seconds = (samples: Float32Array, from: number, to: number) =>
  samples.subarray(Math.round(from * RATE), Math.round(to * RATE));
const mixesOf = ({ commands }: Awaited<ReturnType<Lab['set']>>): Mix[] =>
  commands.flatMap((command) => (command.type === 'mix' ? [command.mix] : []));

const TWO = [track('124', steady(124)), track('128', steady(128))];
const DRONES = [
  track('124', steady(124), { droneHz: 220 }),
  track('128', steady(128), { droneHz: 311 }),
];
const quiet = (tracks: typeof TWO) =>
  tracks.map((each) => ({ ...each, music: { ...each.music, hats: false } }));

test('plays six tracks from 150 BPM to a human drummer, in time and without a gap', async ({
  lab,
}, info) => {
  const tracks = [
    ...[150, 145, 136, 125, 122].map((bpm) => track(String(bpm), steady(bpm))),
    track('drummer', playedTrack(118, seededRandom(4), { bars: 56, firstDownbeatS: 0.4 })),
  ];
  const durationS = 262;
  const set = await lab.set('six-tracks', { tracks, durationS, maxSoloBars: 16, bareDecks: true });
  const { channels, file } = set;
  const mixes = mixesOf(set);
  report(info, { renderS: set.renderS, mixes: set.mixes });
  expect(set.renderS).toBeLessThan(durationS);
  expect(mixes.map(({ plan }) => plan.style)).toEqual([
    ...['blend', 'blend', 'brakeCut', 'blend', 'blend'],
  ]);
  // The drummer is followed beat by beat.
  expect(mixes[4]!.incoming.segments.length).toBe(65);

  const samplePeakDb = gainToDb(peakOf(channels.slice(0, 2)));
  const whole = listen(file, { from: 0.6 });
  report(info, { samplePeakDb, whole });
  expect(samplePeakDb).toBeLessThanOrEqual(-1);
  expect(whole.loudnessBump.lu).toBeLessThan(2);
  // Only the tape stop may end in silence, and only just before the next track.
  const cut = mixes[2]!;
  const gaps = whole.silences.filter(({ startS, endS }) => {
    const planned = startS > cut.endS - 0.15 && endS < cut.endS + 0.02;
    return !planned;
  });
  expect(gaps).toEqual([]);

  // Every kick of every track, on the bare decks.
  const turns = turnsOf(
    set.commands,
    tracks.map(({ analysis }) => analysis!),
    durationS,
  );
  const kicks = turns.map((turn) => kicksOf(turn));
  const errors = turns.map((turn, i) => {
    const bare = channels[turn.deck.id === 'A' ? 2 : 3]!;
    return kickErrorsMs(bare, perform(tracks[i]!.music, RATE)[0]!, kicks[i]!);
  });
  for (const [i, list] of errors.entries()) {
    const { mean, worst } = meanAndWorst(list);
    report(info, { track: tracks[i]!.id, kicks: list.length, mean, worst });
    expect(Math.abs(worst)).toBeLessThan(5);
    expect(Math.abs(mean)).toBeLessThan(1);
  }

  // The two decks against each other, wherever a listener hears both.
  for (const [i, mix] of mixes.entries()) {
    if (!mix.plan.beatMatched) continue;
    const heardMs = (turn: number, beatS: number) => {
      const at = kicks[turn]!.findIndex(({ heardS }) => Math.abs(heardS - beatS) < 0.02);
      return at < 0 ? null : 1000 * kicks[turn]![at]!.heardS + errors[turn]![at]!;
    };
    const apart = mix.beatTimesS.flatMap((beatS) => {
      const [live, next] = [heardMs(i, beatS), heardMs(i + 1, beatS)];
      return live === null || next === null ? [] : [next - live];
    });
    const { mean, worst } = meanAndWorst(apart);
    report(info, { mix: set.mixes[i]!, beats: apart.length, mean, worst });
    expect(apart.length).toBeGreaterThanOrEqual(mix.plan.beats - 1);
    expect(Math.abs(worst)).toBeLessThan(5);
    expect(Math.abs(mean)).toBeLessThan(1);
  }
});

test('changes decks without a click in a blend, a brake cut and a plain fade', async ({
  lab,
}, info) => {
  const steady125 = steady(125);
  const noBeat = { ...steady125, grid: { ...steady125.grid, confidence: 0 } };
  const tracks = [
    ...DRONES,
    track('150', steady(150), { droneHz: 247 }),
    track('no beat', noBeat, { droneHz: 185 }),
  ];
  const durationS = 84;
  const set = await lab.set('drones', { tracks, durationS, maxSoloBars: 8 });
  const click = Math.max(...treblePeaks(seconds(set.channels[0]!, 1, durationS)));
  const { silences } = listen(set.file, { from: 0.6 });
  report(info, { mixes: set.mixes, click, silences });
  expect(set.mixes.map(({ style }) => style)).toEqual(['blend', 'brakeCut', 'safeFade']);
  expect(click).toBeLessThan(NO_CLICK);
});

for (const preset of ['sweep', 'glitch'] as const)
  test(`changes decks in a ${preset} without a click and with the first kick whole`, async ({
    lab,
  }, info) => {
    const options = { durationS: 36, maxSoloBars: 8, preset };
    const drone = await lab.set(`${preset}-drone`, { ...options, tracks: DRONES });
    const click = Math.max(...treblePeaks(seconds(drone.channels[0]!, 1, 36)));
    const set = await lab.set(preset, { ...options, tracks: quiet(TWO) });
    const [mix] = mixesOf(set);
    const samplePeakDb = gainToDb(peakOf(set.channels));
    const { silences } = listen(set.file, { from: 0.6 });
    const energiesDb = [0, 1, 2, 3].map((beat) => {
      const atS = mix!.endS + LIMITER_S + (beat * 60) / 124;
      return gainToDb(rms(seconds(set.channels[0]!, atS, atS + 0.15)));
    });
    report(info, { style: mix!.plan.style, click, samplePeakDb, silences, energiesDb });
    expect(mix!.plan.style).toBe(preset);
    expect(click).toBeLessThan(NO_CLICK);
    expect(samplePeakDb).toBeLessThanOrEqual(-1);
    expect(silences).toEqual([]);
    for (const level of energiesDb) expect(Math.abs(level - energiesDb[3]!)).toBeLessThan(0.5);
    if (preset !== 'glitch') return;

    // The last two bars: a beat, a half, a quarter and an eighth, always from the same kick.
    const { beatTimesS, endS } = mix!;
    const rollS = beatTimesS[24]!;
    const beatS = 60 / 124;
    const heard = attacksIn(set.channels[0]!, rollS - 0.01, endS - 0.01, 2e-4);
    const lines = [
      ...[0, 1, 2, 3],
      ...[0, 1, 2, 3].map((n) => 4 + n / 2),
      ...[0, 1, 2, 3].map((n) => 6 + n / 4),
      ...[0, 1, 2, 3, 4, 5, 6, 7].map((n) => 7 + n / 8),
    ];
    const lateMs = heard.map(({ atS }, i) => (atS - LIMITER_S - rollS - lines[i]! * beatS) * 1000);
    report(info, { rolls: heard.length, late: meanAndWorst(lateMs) });
    expect(heard.length).toBe(lines.length);
    expect(Math.abs(meanAndWorst(lateMs).worst)).toBeLessThan(2);
  });

test('Build tightens the roll, and comes back to the music on the downbeat', async ({
  lab,
}, info) => {
  const gestures = [
    { atS: 4.1, type: 'buildDown' },
    { atS: 8.3, type: 'buildUp' },
    // This one is never let go, and has to end by itself.
    { atS: 12.2, type: 'buildDown' },
  ] as const;
  const options = { durationS: 26, maxSoloBars: 32 };
  const drone = await lab.set('build-drone', { ...options, tracks: DRONES, gestures });
  const click = Math.max(...treblePeaks(seconds(drone.channels[0]!, 1, 26)));

  const built = await lab.set('build', { ...options, tracks: quiet(TWO), gestures });
  const plain = await lab.set('no-build', { ...options, tracks: quiet(TWO) });
  const builds = built.commands.flatMap((command) =>
    command.type === 'startBuild' ? [command.build] : [],
  );
  const released = built.commands.find((command) => command.type === 'endBuild')!;
  const ends = [released.atS, builds[1]!.endS];
  const leftOverDb = ends.map((endS) => {
    // The high-pass needs a moment to forget, but the kick on the downbeat has to be there.
    const [a, b] = [built, plain].map(({ channels }) =>
      seconds(channels[0]!, endS + LIMITER_S, endS + LIMITER_S + 0.4),
    );
    return gainToDb(rms(difference(a!, b!)) / rms(b!));
  });
  const { startS } = builds[1]!;
  const attacks = [0, 4, 8, 12].map((beat) => {
    const fromS = startS + LIMITER_S + (beat * 60) / 124 - 0.01;
    return attacksIn(built.channels[0]!, fromS, fromS + 240 / 124, 2e-4).length;
  });
  const samplePeakDb = gainToDb(peakOf(built.channels));
  report(info, { click, ends, leftOverDb, attacks, samplePeakDb });
  expect(click).toBeLessThan(NO_CLICK);
  expect(attacks).toEqual([4, 8, 16, 32]);
  for (const level of leftOverDb) expect(level).toBeLessThan(-20);
  expect(samplePeakDb).toBeLessThanOrEqual(-1);
});

test('Build and Mix Next drop into the next track on a downbeat', async ({ lab }, info) => {
  const gestures = [
    { atS: 4.1, type: 'buildDown' },
    { atS: 5, type: 'mixNext' },
    { atS: 10.3, type: 'buildUp' },
  ] as const;
  const options = { durationS: 18, maxSoloBars: 32, gestures };
  const drone = await lab.set('drop-drone', { ...options, tracks: DRONES });
  const set = await lab.set('drop', { ...options, tracks: quiet(TWO) });
  const [mix] = mixesOf(set);
  const click = Math.max(...treblePeaks(seconds(drone.channels[0]!, 1, 18)));
  const levels = [0, 4].map((beat) => {
    const atS = mix!.endS + LIMITER_S + (beat * 60) / 124;
    return gainToDb(rms(seconds(set.channels[0]!, atS, atS + 0.15)));
  });
  const { silences } = listen(set.file, { from: 0.6 });
  report(info, { style: mix!.plan.style, atS: mix!.endS, click, levels, silences });
  expect(mix!.plan.style).toBe('dropCut');
  expect(silences).toEqual([]);
  expect(click).toBeLessThan(NO_CLICK);
  expect(Math.abs(levels[0]! - levels[1]!)).toBeLessThan(1);
});

test('repeats the last phrase while the next track is late, and mixes out of it', async ({
  lab,
}, info) => {
  const tracks = (options: object) => [
    track('124', steady(124, 16), options),
    track('128', steady(128), { ...options, arrivesAtS: 36 }),
  ];
  const options = { durationS: 66, maxSoloBars: 32 };
  const drone = await lab.set('hold-drone', { ...options, tracks: tracks({ droneHz: 220 }) });
  const set = await lab.set('hold', { ...options, tracks: tracks({ hats: false }) });
  const [mix] = mixesOf(set);
  const start = set.commands[0]!;
  const firstBeat = (start.type === 'play' ? start.start.segments[0]!.atS : NaN) + 0.1 + LIMITER_S;
  const heard = listen(set.file, { bpm: 124, firstBeat, from: 0.6, to: mix!.endS });
  const click = Math.max(...treblePeaks(seconds(drone.channels[0]!, 1, 66)));
  report(info, { commands: set.commands.map(({ type }) => type), mix: set.mixes, heard, click });
  // The track is 31 s long. It went round, and nobody could tell where.
  expect(set.commands.map(({ type }) => type).slice(0, 4)).toEqual([
    ...['play', 'loop', 'endLoop', 'mix'],
  ]);
  expect(mix!.startS).toBeGreaterThan(36);
  expect(heard.silences).toEqual([]);
  expect(heard.beats!.found).toBeGreaterThan(0.95);
  expect(heard.beats!.spreadMs).toBeLessThan(10);
  expect(Math.abs(heard.beats!.offsetMs)).toBeLessThan(5);
  expect(click).toBeLessThan(NO_CLICK);
});

test('the echo keeps the tempo that is heard, before and after a mix', async ({ lab }, info) => {
  // One kick a bar leaves room for the repeats.
  const tracks = [
    track('100', steady(100), { onlyKickEvery: 4 }),
    track('106', steady(106), { onlyKickEvery: 4 }),
  ];
  const { channels, commands, ...set } = await lab.set('echo', {
    ...{ tracks, durationS: 48, maxSoloBars: 8, preset: 'sweep' as const },
    gestures: [
      { atS: 1, type: 'pad', x: 0, y: 1 },
      { atS: 12, type: 'padUp' },
      { atS: 40, type: 'pad', x: 0, y: 1 },
    ],
  });
  const gaps = ([fromS, toS]: readonly [number, number]) => {
    const attacks = attacksIn(channels[0]!, fromS, toS, 6e-5);
    return attacks.slice(1).map(({ atS }, i) => atS - attacks[i]!.atS);
  };
  const changes = commands.filter((command) => command.type === 'changeTempo');
  const before = gaps([5.2, 11.9]);
  const after = gaps([42.2, 47.9]);
  report(info, { mixes: set.mixes, changes: changes.length, before, after });
  // The second track still plays at the tempo of the first.
  for (const gap of [...before, ...after]) expect(Math.abs(gap - 0.6)).toBeLessThan(0.0015);
  expect(before.length).toBeGreaterThan(8);
  expect(after.length).toBeGreaterThan(6);
});

test('analyses an unknown track, and skips a broken file with a plain message', async ({
  lab,
}, info) => {
  const { analysis: _, ...unknown } = track('unknown', steady(124));
  const { music: __, ...broken } = track('broken', steady(126));
  const set = await lab.set('files', {
    // The page itself is not a song.
    tracks: [unknown, { ...broken, url: 'harness.html' }, track('128', steady(128))],
    ...{ durationS: 22, maxSoloBars: 8, preset: 'sweep' },
  });
  report(info, { analysed: set.analysed, problems: set.problems, mixes: set.mixes });
  expect(set.problems).toEqual({ broken: 'This file will not play' });
  expect(set.mixes.map(({ from, to }) => [from, to])).toEqual([['unknown', '128']]);
  const [mono] = set.analysed;
  expect(mono!.sampleRate).toBe(22_050);
  expect(mono!.seconds).toBeCloseTo(unknown.music.analysis.musicEndS + 0.1, 3);
  expect(mono!.peak).toBeGreaterThan(0.5);
});

test('leads from rock to house with a band of its own, on every beat and without a hole', async ({
  lab,
}, info) => {
  const songLike = (genre: 'rock' | 'house', bpm: number, camelot: string) => ({
    ...steady(bpm),
    ...{ key: { camelot, confidence: 1 }, sound: SOUNDS[genre] },
  });
  const tracks = [
    track('140', songLike('rock', 140, '8A'), { hats: false }),
    track('100', songLike('house', 100, '7A'), { hats: false }),
  ];
  const options = { tracks, durationS: 100, maxSoloBars: 16, preset: 'auto' } as const;
  const set = await lab.set('bridge', options);
  const [mix] = mixesOf(set);
  expect(mix!.plan.style).toBe('bridge');
  const { beatTimesS, startS, endS, plan } = mix!;

  const samplePeakDb = gainToDb(peakOf(set.channels));
  const around = listen(set.file, { from: startS - 10, to: endS + 10 });
  report(info, { samplePeakDb, around, mixes: set.mixes });
  expect(samplePeakDb).toBeLessThanOrEqual(-1);
  expect(around.silences).toEqual([]);

  // Snares and claps have the treble that nothing else here has. The strip and the limiter are always late by the same.
  const [aloneS, underS] = plan.drums!.aloneBeats.map((beat) => beatTimesS[beat]!);
  const strokes = plan.drums!.hits.filter(({ drum }) => drum === 'rockSnare' || drum === 'clap');
  const snares = strokes
    .filter(({ gain, beat }) => gain > 0.4 && beat % 2 === 1)
    .map(({ beat }) => beatTimesS[beat]!)
    .filter((atS) => atS > aloneS! && atS < underS!);
  expect(snares.length).toBeGreaterThanOrEqual(10);
  // The hiss of a snare can be strongest a little later, so this looks for where it begins.
  const lateMs = snares.map((atS) => {
    const peaks = treblePeaks(seconds(set.channels[0]!, atS - 0.03, atS + 0.03), 0.0005);
    return peaks.findIndex((peak) => peak > Math.max(...peaks) / 2) / 2 - 30;
  });
  const { mean } = meanAndWorst(lateMs);
  const { worst } = meanAndWorst(lateMs.map((ms) => ms - mean));
  report(info, { lateMs, mean, worst });
  expect(mean).toBeGreaterThan(1000 * LIMITER_S - 1);
  expect(mean).toBeLessThan(1000 * LIMITER_S + 4);
  expect(Math.abs(worst)).toBeLessThan(2);

  // Both decks are silent now, and the interface hears the band on each of them.
  const loudness = (deck: 'A' | 'B', fromS: number, toS: number) => {
    const during = set.heard.filter(({ atS }) => atS > fromS && atS < toS);
    return powerToDb(during.reduce((sum, powers) => sum + powers[deck], 0) / during.length);
  };
  const song = loudness('A', startS - 8, startS);
  const band = { A: loudness('A', aloneS!, underS!), B: loudness('B', aloneS!, underS!) };
  report(info, { song, band });
  for (const deck of ['A', 'B'] as const) expect(Math.abs(band[deck] - song)).toBeLessThan(6);
});
