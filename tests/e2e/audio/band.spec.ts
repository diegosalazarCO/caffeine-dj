// Our own band: whether its recordings are played as the table of the kits and the plan say.
import { attackOf, latenessOf } from '../../../scripts/kit-dsp.ts';
import { listen } from '../../../scripts/listen.ts';
import { decodeChannels } from '../../../shared/ffmpeg.ts';
import { SOUNDS } from '../../../src/core/fake-tracks.ts';
import { bridge } from '../../../src/core/bridge.ts';
import { endOf } from '../../../src/core/bridge/fake-ends.ts';
import { madeAtHz, type Instrument } from '../../../src/core/dsp/kit.ts';
import { GENRES, type Genre } from '../../../src/core/genre.ts';
import { KIT_FILES, type KitSounds, type KitTake } from '../../../src/core/kit-files.ts';
import { gainToDb } from '../../../src/core/lib/decibels.ts';
import { valueAtIndex } from '../../../src/core/lib/series.ts';
import type { Hit, Mix, Plan, Routine } from '../../../src/core/plan.ts';
import { expect, RATE, report, steady, test, track, type Lab } from './lab.ts';
import type { SetReport } from './set.ts';
import { limitedBy, meanAndWorst, peakOf, rms, toneLevel } from './measure.ts';

test.describe.configure({ timeout: 400_000 });

/** In samples. */
const MS = RATE / 1000;
const KITS = GENRES.filter((genre) => KIT_FILES[genre]);

/** Strokes without songs around them, on a beat of one second. */
const planOf = (hits: readonly Hit[]): Plan => ({
  ...{ style: 'bridge', beats: 1, beatMatched: false, outgoing: {}, incoming: {} },
  drums: {
    ...{ aloneBeats: [0, 1], hits, routine: 'swap', lit: [] },
    lanes: { fader: [[0, 1, 'step']] },
  },
});

for (const genre of KITS)
  test(`cuts every recording of ${genre} out where the table says`, async ({
    page,
    lab: _,
  }, info) => {
    const recordings = await page.evaluate((g) => globalThis.harness.recordings(g), genre);
    const { file, sounds } = KIT_FILES[genre]!;
    // `build-kits` has compared this one with the sound that it encoded.
    const [tape] = decodeChannels(`public/kits/${file}`, RATE, 2);
    const lateMs = recordings.flatMap(({ instrument, takes }) =>
      takes.map(({ samples, attackS }, i) => {
        const { fromS, attackS: afterS } = sounds[instrument]!.takes[i]!;
        const wanted = tape!.subarray(Math.round((fromS + afterS - attackS) * RATE));
        return latenessOf(samples, wanted) / MS;
      }),
    );
    report(info, { takes: lateMs.length, ...meanAndWorst(lateMs) });
    expect(lateMs.length).toBe(Object.values(sounds).flatMap(({ takes }) => takes).length);
    expect(Math.abs(meanAndWorst(lateMs).worst)).toBeLessThanOrEqual(1);
  });

/** So quiet that no peak is rounded off. */
const LEVEL = 0.3;

/**
 * Asks for every recording of a kit once, a beat apart, by hands that are not quite in time. The first one is early, when the
 * plan has not begun yet. Notes are a semitone off. Takes of one stroke cannot be told apart here: the ticks of all are as loud.
 * That they take turns is up to the tests of the drummer.
 */
function everyTake(genre: Genre): Hit[] {
  const sounds = Object.entries(KIT_FILES[genre]!.sounds) as [Instrument, KitSounds][];
  const looseS = [-0.004, 0.007, 0, 0.0111];
  return sounds
    .flatMap(([drum, { takes }]) =>
      takes.map(({ isSoft, hz }, at): Omit<Hit, 'beat'> => {
        const isAlike = (other: KitTake) =>
          other.isSoft === isSoft && Math.abs((other.hz ?? 1) / (hz ?? 1) - 1) < 0.02;
        return {
          ...{ drum, kit: genre, gain: LEVEL, take: takes.slice(0, at).filter(isAlike).length },
          ...(isSoft && { isSoft }),
          ...(hz && { note: { hz: hz * 2 ** (1 / 12), beats: 0.8 } }),
        };
      }),
    )
    .map((hit, beat) => ({ ...hit, beat, lateS: looseS[beat % looseS.length]! }));
}

for (const genre of KITS)
  test(`plays recordings of ${genre} on their beat, at their level and in their place`, async ({
    lab,
  }, info) => {
    const hits = everyTake(genre);
    const beatTimesS = hits.map((_, beat) => 2.5 + 0.3 * beat);
    beatTimesS.push(beatTimesS.at(-1)! + 0.3);
    const { channels, kits, heldMB } = await lab.band(`ticks-${genre}`, {
      ...{ plan: planOf(hits), beatTimesS, durationS: beatTimesS.at(-1)!, kits: 'ticks' },
    });
    const sides = channels.slice(2);
    const strokes = hits.map(({ drum, beat, lateS }) => {
      const dueS = beatTimesS[beat]! + lateS!;
      const from = Math.round((dueS - 0.02) * RATE);
      const [left, right] = sides.map((side) => side.subarray(from, from + 40 * MS));
      const [l, r] = [peakOf([left!]), peakOf([right!])];
      const [loud, most] = l > r ? [left!, l] : [right!, r];
      const at = loud.findIndex((x) => Math.abs(x) > most / 2);
      // Where equal power puts a sound that comes out of both sides like this.
      const pan = (4 / Math.PI) * Math.atan2(r, l) - 1;
      const { pan: wanted = 0 } = KIT_FILES[genre]!.sounds[drum]!;
      const levelDb = gainToDb(Math.hypot(l, r) / Math.SQRT2 / LEVEL);
      return { drum, lateMs: (from + at) / MS - 1000 * dueS, levelDb, panOff: pan - wanted };
    });
    const late = meanAndWorst(strokes.map(({ lateMs }) => lateMs));
    const uneven = meanAndWorst(strokes.map(({ lateMs }) => lateMs - late.mean));
    const levelOff = (isNote: boolean) =>
      meanAndWorst(
        strokes.flatMap(({ drum, levelDb }) =>
          (madeAtHz(drum) !== null) === isNote ? [levelDb] : [],
        ),
      ).worst;
    const levels = { strokes: levelOff(false), notes: levelOff(true) };
    const panOff = meanAndWorst(strokes.map((stroke) => stroke.panOff)).worst;
    report(info, { strokes: strokes.length, late, uneven, levels, panOff, heldMB });
    expect(kits).toEqual([KIT_FILES[genre]!.file]);
    // The strip holds all of them back by the same.
    expect(Math.abs(late.mean)).toBeLessThan(1);
    expect(Math.abs(uneven.worst)).toBeLessThan(0.1);
    expect(Math.abs(levels.strokes)).toBeLessThan(0.1);
    // At another speed a browser draws lines between the samples, which takes this much of a tick of 6 kHz.
    expect(Math.abs(levels.notes)).toBeLessThan(1);
    expect(Math.abs(panOff)).toBeLessThan(0.02);
  });

test('ends a note in time, closes a hat with the next one, and comes in late where it would be by now', async ({
  lab,
}, info) => {
  const note = { hz: 87.3, beats: 1 };
  const from = { kit: 'rock', gain: 0.5, take: 0 } as const;
  const hits: Hit[] = [
    { ...from, drum: 'swell', beat: 0 },
    { ...from, drum: 'picked', beat: 1, note, lateS: 0.01 },
    { ...from, drum: 'rockHat', beat: 3 },
    { ...from, drum: 'rockHat', beat: 3.5, gain: 0.1 },
  ];
  // From its beat on, every recording is an endless tone. The swell should have begun long before the plan is sent.
  const { channels } = await lab.band('tones', {
    ...{ plan: planOf(hits), beatTimesS: [2, 2.5, 3, 3.5, 4], durationS: 4.5 },
    ...{ kits: 'tones', sentAtS: 1 },
  });
  const levelsAt = (...timesS: number[]) =>
    timesS.map((atS) => peakOf([channels[2]!.subarray(atS * RATE, (atS + 0.001) * RATE)]));
  const levels = {
    swell: levelsAt(1.998, 2.001),
    // A bass is let go over the last 30 ms, however late it came.
    note: levelsAt(2.508, 2.511, 2.96, 2.985, 3.001),
    // Closed within 30 ms of the next stroke, which goes on.
    hat: levelsAt(3.499, 3.501, 3.74, 3.765, 3.785),
  };
  report(info, levels);
  const wanted = { swell: [0, 0.5], note: [0, 0.5, 0.5, 0.25, 0], hat: [0, 0.5, 0.5, 0.35, 0.1] };
  for (const name of ['swell', 'note', 'hat'] as const)
    for (const [i, level] of wanted[name].entries())
      expect(Math.abs(levels[name][i]! - level), `${name} ${i}`).toBeLessThan(0.03);
});

test('plays the voices it computes at their pitch, and a swell up to its beat', async ({
  lab,
}, info) => {
  const from = { kit: 'drumAndBass', gain: 0.5, take: 0 } as const;
  const tones = [
    { drum: 'sub', hz: 65.41 },
    { drum: 'keys', hz: 311.13 },
  ] as const;
  const hits: Hit[] = [
    { ...from, drum: 'swell', beat: 0 },
    ...tones.map(({ drum, hz }, i) => ({ ...from, drum, beat: 1 + i, note: { hz, beats: 1 } })),
  ];
  const { channels } = await lab.band('computed', {
    ...{ plan: planOf(hits), beatTimesS: [3, 4, 5, 6], durationS: 6, kits: false },
  });
  const between = (fromS: number, toS: number) => channels[2]!.subarray(fromS * RATE, toS * RATE);
  const swell = [2.5, 2.7, 2.9, 3.02].map((fromS) => rms(between(fromS, fromS + 0.1)));
  // Its lowest tone is stronger than what lies a quarter of a tone beside it or an octave below.
  const clear = tones.map(({ hz }, i) => {
    const note = between(4.1 + i, 4.9 + i);
    const [right, ...others] = [0, -0.5, 0.5, -12].map((off) =>
      toneLevel(note, hz * 2 ** (off / 12)),
    );
    return { level: right!, times: right! / Math.max(...others) };
  });
  report(info, { swell, clear });
  expect(swell[0]).toBeLessThan(swell[1]!);
  expect(swell[1]).toBeLessThan(swell[2]!);
  expect(swell[3]).toBeLessThan(0.01 * swell[2]!);
  for (const { level, times } of clear) {
    expect(level).toBeGreaterThan(0.01);
    expect(times).toBeGreaterThan(1.5);
  }
});

/** Between them, the pairs go through every routine. */
const BRIDGES = [
  ['rock', 'hipHop', 'climb'],
  ['rock', 'hipHop', 'chop'],
  ['jazz', 'cumbia', 'hush'],
  ['jazz', 'cumbia', 'circle'],
  ['house', 'urban', 'swap'],
  ['house', 'urban', 'talk'],
  ['house', 'urban', 'hinge'],
] as const satisfies readonly (readonly [Genre, Genre, Routine])[];
const BPM = { rock: 140, hipHop: 92, jazz: 120, cumbia: 100, house: 124, urban: 94 };
/** What plays the second and the fourth beat of a bar. */
const BACKBEAT = new Set<Instrument>(['rockSnare', 'tightSnare', 'clap', 'cowbell', 'pedalHat']);

/** Two songs with this bridge between them. The songs only have to be as fast as it says. */
function bridged(live: Genre, next: Genre, routine: Routine) {
  // The key of the songs below.
  const facts = { key: { tonic: 9, isMajor: false }, isCalm: routine === 'hush' };
  const plan = bridge(
    endOf(live, BPM[live as keyof typeof BPM], facts),
    endOf(next, BPM[next as keyof typeof BPM], facts),
    { seed: 1, routines: [] },
    routine,
  );
  const songLike = (genre: 'rock' | 'house', bpm: number) => ({
    ...steady(bpm),
    ...{ key: { camelot: '8A', confidence: 1 }, sound: SOUNDS[genre] },
  });
  return {
    tracks: [
      track('live', songLike('rock', BPM[live as keyof typeof BPM]), { hats: false }),
      track('next', songLike('house', BPM[next as keyof typeof BPM]), { hats: false }),
    ],
    ...{ durationS: 56, maxSoloBars: 8, preset: 'auto' as const, bridge: plan },
  };
}
const mixOf = ({ commands }: SetReport): Mix => {
  const command = commands.find(({ type }) => type === 'mix');
  if (command?.type !== 'mix' || !command.mix.plan.drums) throw new Error('No bridge');
  return command.mix;
};

/** How late each full stroke of the backbeat is while the band is alone, in milliseconds. */
async function backbeatsMs(lab: Lab, name: string, { plan, beatTimesS, endS }: Mix) {
  const [alone, under] = plan.drums!.aloneBeats;
  const isBackbeat = (beat: number) =>
    Math.abs(beat - Math.round(beat)) < 0.01 && Math.round(beat) % 2 === 1;
  const hits = plan.drums!.hits.filter(
    ({ drum, beat, isSoft }) =>
      BACKBEAT.has(drum) && !isSoft && isBackbeat(beat) && beat > alone && beat < under,
  );
  // Without the others, or a hi-hat a little before it would count as its attack.
  const only = { ...plan, drums: { ...plan.drums!, hits } };
  const { channels } = await lab.band(name, { plan: only, beatTimesS, durationS: endS });
  return hits.map(({ beat, lateS = 0 }) => {
    const dueS = valueAtIndex(beatTimesS, beat) + lateS;
    const from = Math.round((dueS - 0.03) * RATE);
    // By the rule of the build of the kits, on both sides: the first hand of a clap is louder on one of them.
    const around = channels.slice(2).map((side) => side.slice(from, from + 150 * MS));
    return 1000 * attackOf(around) - 30;
  });
}

for (const [live, next, routine] of BRIDGES)
  test(`leads from ${live} to ${next} with recordings, as a ${routine}`, async ({ lab }, info) => {
    const name = `${live}-${next}-${routine}`;
    const set = await lab.set(name, bridged(live, next, routine));
    const mix = mixOf(set);
    const samplePeakDb = gainToDb(peakOf(set.channels));
    const around = listen(set.file, { from: mix.startS - 8, to: mix.endS + 6 });
    const lateMs = await backbeatsMs(lab, `${name}-backbeats`, mix);
    const { plan, beatTimesS, endS } = mix;
    const alone = await lab.band(`${name}-alone`, { plan, beatTimesS, durationS: endS });
    const [fromS, toS] = plan.drums!.aloneBeats.map((beat) => beatTimesS[beat]!);
    const limited = limitedBy(alone.channels.slice(2), fromS!, toS!);
    report(info, { samplePeakDb, around, lateMs, limited, kits: set.kits });
    expect(mix.plan.drums!.routine).toBe(routine);
    expect(set.kits).toEqual([live, next].map((genre) => KIT_FILES[genre]!.file));
    expect(samplePeakDb).toBeLessThanOrEqual(-1);
    expect(around.silences).toEqual([]);
    // More than that, and a snare pulls all others down with it.
    expect(limited.mostDb).toBeLessThanOrEqual(3);
    expect(limited.overOneDb).toBeLessThanOrEqual(0.02);
    expect(lateMs.length).toBeGreaterThanOrEqual(4);
    const inTime = lateMs.filter((ms) => Math.abs(ms) <= 6).length;
    expect(inTime / lateMs.length).toBeGreaterThanOrEqual(0.95);
  });

test('leads on without a gap when no kit can be had', async ({ lab }, info) => {
  const set = await lab.set('no-kits', { ...bridged('rock', 'hipHop', 'swap'), kits: 'nowhere/' });
  const mix = mixOf(set);
  const samplePeakDb = gainToDb(peakOf(set.channels));
  const around = listen(set.file, { from: mix.startS - 8, to: mix.endS + 6 });
  report(info, { samplePeakDb, around, kits: set.kits });
  expect(set.kits).toEqual([]);
  expect(samplePeakDb).toBeLessThanOrEqual(-1);
  expect(around.silences).toEqual([]);
});

test('keeps nothing in memory of the bridges it has played', async ({ page, lab: _ }, info) => {
  const cdp = await page.context().newCDPSession(page);
  /**
   * Megabytes of recordings that something in the page can still reach. Computed voices are not counted, because the page
   * never reads their samples.
   */
  const heldMB = async () => {
    await cdp.send('HeapProfiler.collectGarbage');
    return (await cdp.send('Runtime.getHeapUsage')).backingStorageSize / 1e6;
  };
  const before = await heldMB();
  const after: number[] = [];
  for (const [live, next, routine] of BRIDGES.slice(1, 4)) {
    await page.evaluate(
      (plans) => globalThis.harness.bridges(plans),
      [bridged(live, next, routine).bridge],
    );
    after.push(await heldMB());
  }
  report(info, { before, after });
  // One kit is 9 MB or more.
  for (const left of after) expect(left - before).toBeLessThan(1);
});
