// The live Remixer: loops in layers, played by the real engine offline. All sounds are made up in `loops.ts`.
import { readFile } from 'node:fs/promises';
import type { Page, TestInfo } from '@playwright/test';
import { ffmpeg } from '../../../shared/ffmpeg.ts';
import { buildPlan } from '../../../src/core/conductor/build.ts';
import {
  DRUM_BEATS,
  isDrum,
  LAYERS,
  LOOP_BEATS,
  ROOMS,
  type Layer,
  type RoomId,
  type SoundId,
} from '../../../src/core/jam/loops.ts';
import {
  frameOf,
  type Beat,
  type Clip,
  type Gesture,
  type Score,
  type Stretch,
} from '../../../src/core/jam/score.ts';
import { gainToDb, powerToDb } from '../../../src/core/lib/decibels.ts';
import { touchOf } from '../../../src/core/touches.ts';
import { expect, keep, RATE, report, test } from './lab.ts';
import type { Load, LoopsOptions, Made, MadeSound } from './loops.ts';
import { difference, peakOf, rms, toneLevel, treblePeaks } from './measure.ts';

test.describe.configure({ timeout: 240_000 });

/** Beat 0 is heard here. */
const START = RATE;
const tempoOf = (room: RoomId): readonly Stretch[] => [{ beat: 0, frame: START, room }];
const FAST = tempoOf('fast');
/** The second room from this beat on. */
const changeOf = (from: RoomId, beat: Beat, to: RoomId): readonly Stretch[] => {
  const first = tempoOf(from);
  return [...first, { beat, frame: frameOf(first, beat), room: to }];
};
const FAST_BEAT = ROOMS.fast.beatFrames;
/** A limit that the decks keep too, see `measure.ts`. */
const CLICK = 3e-4;

function sound(id: SoundId, made: Made, options: Partial<MadeSound> = {}): MadeSound {
  const rest = { room: 'fast' as const, beats: 32, lead: 4800, tail: 4800, channels: 1 as const };
  return { id, ...rest, once: false, gain: 0.5, made, ...options };
}
const tone = (id: SoundId, hz: number, options?: Partial<MadeSound>) =>
  sound(id, { kind: 'tone', hz }, options);
/** As in a pack, the drums go round twice while the others do it once. */
const lengthOf = (layer: Layer): Beat => (isDrum(layer) ? DRUM_BEATS : LOOP_BEATS);
/** One of noise for each layer. */
const hissing = (options: Partial<MadeSound> = {}) =>
  LAYERS.map((layer, i) =>
    sound(
      layer,
      { kind: 'noise', seed: i },
      {
        beats: lengthOf(layer),
        channels: i % 2 ? 1 : 2,
        once: layer === 'voice' || layer === 'fx',
        ...options,
      },
    ),
  );

function clip(layer: Layer, id: SoundId, from: Beat, to: Beat | null = null, anchor = from): Clip {
  return { layer, sound: id, from, to, anchor };
}

function score(clips: readonly Clip[], from: Beat = 0, more: Partial<Score> = {}): Score {
  return { from, tempo: FAST, clips, gestures: [], ...more };
}

type PlayAct = Extract<LoopsOptions['acts'][number], { type: 'play' }>;

/** The moment `S` before a beat, on the grid on which an offline render can stop. */
const before = (beat: Beat, seconds: number, tempo = FAST) =>
  Math.floor((frameOf(tempo, beat) - seconds * RATE) / 128) * (128 / RATE);
const secondsAt = (beat: Beat, tempo = FAST) => frameOf(tempo, beat) / RATE;

const open = async (page: Page) => {
  await page.goto('/caffeine-dj/harness.html');
  await page.waitForFunction(() => 'loops' in globalThis);
};
const render = (page: Page, options: LoopsOptions) =>
  page.evaluate((o) => globalThis.loops.renderLoops(o), options);
const between = (samples: Float32Array, from: Beat, to: Beat, tempo = FAST) =>
  samples.subarray(Math.round(frameOf(tempo, from)), Math.round(frameOf(tempo, to)));
const click = (samples: Float32Array) => Math.max(...treblePeaks(samples));

test.beforeEach(({ page }) => open(page));

test('all layers over 16 rounds are the plain sum of their loops', async ({ page }, info) => {
  const sounds = hissing({ gain: 1 });
  const rounds = 16 * 32;
  const clips = LAYERS.map((layer) => clip(layer, layer, 0, rounds + 32));
  const { worst, peak } = await page.evaluate(
    ([options, fromFrame]) => globalThis.loops.distanceFromSum(options, fromFrame),
    [
      {
        durationS: secondsAt(rounds),
        sounds,
        acts: [{ type: 'play', atS: 0, score: score(clips) }],
      },
      START,
    ] as const,
  );
  report(info, { worst, peak });
  expect(peak).toBeGreaterThan(0.4);
  expect(worst).toBeLessThanOrEqual(1e-6);
});

test('every beat of ten minutes is on its frame, through all five tempos', async ({
  page,
}, info) => {
  const changes = [0, 256, 512, 768, 1024];
  const rooms: readonly RoomId[] = ['fast', 'slow', 'dembow', 'house', 'rush'];
  const tempo: Stretch[] = [];
  for (const [i, beat] of changes.entries())
    tempo.push({ beat, frame: tempo.length ? frameOf(tempo, beat) : START, room: rooms[i]! });
  const sounds = rooms.map((room) =>
    sound(room, { kind: 'ticks' }, { room, beats: DRUM_BEATS, gain: 1 }),
  );
  // As the DJ would: each change is known some bars ahead, and until then the band plays on.
  const acts = changes.map((beat, i): LoopsOptions['acts'][number] => {
    const next = changes[i + 1];
    const clips = [clip('kick', rooms[i]!, beat, next ?? null)];
    if (next) clips.push(clip('kick', rooms[i + 1]!, next));
    const known = tempo.slice(i, i + 2);
    return {
      ...{ type: 'play', atS: i ? before(beat, 1, tempo) : 0 },
      score: score(clips, beat, { tempo: known }),
    };
  });
  const { frames, apart } = await page.evaluate((o) => globalThis.loops.ticksIn(o), {
    ...{ durationS: 600, sounds, acts },
  });
  const beats = frames.map((_, beat) => frameOf(tempo, beat));
  const errors = frames.map((frame, beat) => Math.abs(frame - beats[beat]!));
  report(info, { beats: frames.length, worst: Math.max(...errors), apart });
  expect(frameOf(tempo, frames.length)).toBeGreaterThanOrEqual(600 * RATE);
  expect(Math.max(...errors)).toBeLessThanOrEqual(1);
  // A mono file is as loud on the right as on the left.
  expect(apart).toEqual({ bare: 0, heard: 0 });
});

for (const [name, layer, lowHz, highHz, pickup, ending] of [
  // The body of a kick that rings on and on, which is the worst that can be cut off.
  ['kick', 'kick', 45, 60, 0, 0],
  ['band', 'band', 110, 440, 0, 0],
  ['bass', 'bass', 110, 440, 0, 0],
  // Its next round takes its place, or begins while it ends, after its last beat or right on it.
  ['voice', 'voice', 110, 440, 31_000, 0],
  ['voice with a last word', 'voice', 110, 440, 12_000, 12_000],
  ['voice without one', 'voice', 110, 440, 20_000, 0],
] as const)
  test(`comes, goes round and goes without a click: ${name}`, async ({ page }, info) => {
    const edges = { lead: 4800 + pickup, tail: 4800 + ending };
    const options = { beats: 8, once: layer === 'voice', ...edges };
    const sounds = [tone('low', lowHz, options), tone('high', highHz, options)];
    const c = (id: SoundId, from: Beat, to: Beat | null, anchor?: Beat) =>
      clip(layer, id, from, to, anchor);
    const steps: readonly [untilBeat: Beat, name: string, clips: readonly Clip[]][] = [
      [136, 'sixteen seams', [c('low', 0, 136)]],
      [144, 'the same sound again', [c('low', 136, 142)]],
      [152, 'another one, from its middle', [c('high', 142, 151, 137)]],
      [160, 'and back', [c('low', 151, null, 149)]],
    ];
    const acts: LoopsOptions['acts'] = [
      { type: 'play', atS: 0, score: score(steps.flatMap(([, , clips]) => clips)) },
      // A tap, with the least notice there is.
      { type: 'play', atS: before(163, 0.12), score: score([c('high', 163, null, 160)], 163) },
      { type: 'play', atS: before(166, 0.12), score: score([], 166) },
    ];
    const { heard, bare } = await render(page, { durationS: secondsAt(170), sounds, acts });
    const clicks = {
      start: click(between(heard[0]!, -2, 1)),
      ...Object.fromEntries(
        steps.map(([until, name], i) => [
          name,
          click(between(heard[0]!, i ? steps[i - 1]![0] - 4 : 1, until)),
        ]),
      ),
      taps: click(between(heard[0]!, 160, 169)),
    };
    const silent = peakOf([between(bare[0]!, 166, 170)]);
    report(info, { ...clicks, silent });
    for (const one of Object.values(clicks)) expect(one).toBeLessThan(CLICK);
    expect(silent).toBe(0);
  });

test('a score counts from its line on, as if there had never been another', async ({
  page,
}, info) => {
  const sounds = ['a', 'b', 'c', 'd', 'e', 'f'].map((id, seed) =>
    sound(id, { kind: 'noise', seed }, { beats: 8, gain: 1, once: id === 'e' || id === 'f' }),
  );
  const first = score([
    clip('kick', 'a', 0),
    clip('bass', 'b', 0, 24),
    clip('band', 'c', 0, 16),
    clip('band', 'd', 16),
    clip('voice', 'e', 0, 32),
  ]);
  const second = score(
    [
      clip('kick', 'a', 0),
      clip('bass', 'b', 0, 28),
      clip('band', 'd', 13, null, 8),
      clip('riff', 'c', 16, 24),
      clip('voice', 'f', 16, 24),
    ],
    13,
  );
  const play = (atS: number, what: Score) => ({ type: 'play', atS, score: what }) as const;
  const atS = before(13, 0.15);
  const options = { durationS: secondsAt(40), sounds };
  const over = await render(page, { ...options, acts: [play(0, first), play(atS, second)] });
  const alone = await render(page, { ...options, acts: [play(atS, second)] });
  const [a, b] = [over, alone].map(({ bare }) => between(bare[0]!, 13, 40));
  const apart = difference(a!, b!);
  const worst = peakOf([apart]);
  // While something fades, the last bit of a sum depends on who is added first.
  const beatsApart = [...apart.entries()].flatMap(([i, x]) => (x ? [13 + i / FAST_BEAT] : []));
  // Until then the first one counts, but for the edges just before the line.
  const only = await render(page, { ...options, acts: [play(0, first)] });
  const [early, was] = [over, only].map(({ bare }) => between(bare[0]!, 0, 12.9));
  const worstBefore = peakOf([difference(early!, was!)]);
  report(info, { worst, worstBefore, level: rms(a!), beatsApart: beatsApart.slice(0, 5) });
  expect(rms(a!)).toBeGreaterThan(0.1);
  expect(worst).toBeLessThan(6e-8);
  for (const beat of beatsApart) expect(Math.ceil(beat) - beat).toBeLessThan(0.07);
  expect(worstBefore).toBe(0);
});

/** As loud as the layers of a pack whose songs are at -14 LUFS. Kick, snare and hats are the drums of one song. */
function loudSound(layer: Layer, turn: number): MadeSound {
  const noise = (seed: number): Made => ({ kind: 'noise', seed: 10 * seed + turn });
  const drum = (hz: number, everyBeats: number): Made => ({ kind: 'drum', hz, everyBeats });
  const kinds: Readonly<Record<Layer, readonly [Made, number, Partial<MadeSound>?]>> = {
    kick: [drum(40 + 15 * turn, 1), 0.65],
    snare: [drum(180 + 20 * turn, 2), 0.35],
    hats: [noise(1), 0.25],
    perc: [noise(2), 0.7],
    bass: [{ kind: 'tone', hz: 50 * turn }, 0.18],
    band: [noise(3), 1.7, { channels: 2 }],
    riff: [noise(4), 1.35, { channels: 2 }],
    voice: [noise(5), 1.7, { once: true, lead: 40_000, tail: 40_000 }],
    fx: [noise(6), 1, { once: true, beats: 8 }],
  };
  const [made, gain, options] = kinds[layer];
  return sound(layer, made, { gain, beats: lengthOf(layer), ...options });
}

test('plays on when nobody sends a score for a minute, and never too loud', async ({
  page,
}, info) => {
  const sounds = [1, 2].flatMap((turn) =>
    LAYERS.map((layer) => ({ ...loudSound(layer, turn), id: `${layer}${turn}` })),
  );
  /** Phrases of 8 bars, and everything changes on each line. Written down 12 bars ahead, again and again. */
  const lastTickS = 30;
  const acts = Array.from({ length: lastTickS + 1 }, (_, atS): LoopsOptions['acts'][number] => {
    const nowBeat = Math.max(0, Math.ceil(((atS + 0.12) * RATE - START) / FAST_BEAT));
    const first = Math.floor(nowBeat / 32);
    const last = Math.floor((nowBeat + 48) / 32);
    const clips = Array.from({ length: last - first + 1 }, (_, i) => first + i).flatMap((phrase) =>
      LAYERS.map((layer) =>
        clip(
          layer,
          `${layer}${1 + (phrase % 2)}`,
          phrase * 32,
          phrase < last ? phrase * 32 + 32 : null,
        ),
      ),
    );
    return { type: 'play', atS, score: score(clips, nowBeat) };
  });
  const durationS = lastTickS + 60;
  const { heard, bare, reports } = await render(page, { durationS, sounds, acts });
  const beats = Math.floor(((durationS - 1) * RATE) / FAST_BEAT) - 1;
  const levels = Array.from({ length: beats }, (_, beat) =>
    gainToDb(rms(between(heard[0]!, beat, beat + 1))),
  );
  const levelDb = gainToDb(rms(between(bare[0]!, 0, beats)));
  const [barePeakDb, peakDb] = [bare, heard].map((sides) => gainToDb(peakOf(sides)));
  const quietestDb = Math.min(...levels);
  const { late } = reports.at(-1)!;
  report(info, { beats, quietestDb, levelDb, barePeakDb, peakDb, late });
  expect(levelDb).toBeGreaterThan(-13);
  expect(barePeakDb!).toBeGreaterThan(0);
  expect(peakDb!).toBeLessThanOrEqual(-1);
  expect(quietestDb).toBeGreaterThan(-20);
  expect(late).toBe(0);
});

test('a beat in three parts gives the limiter no more to do than the same beat in one', async ({
  page,
}, info) => {
  const [parts, others] = [
    (['kick', 'snare', 'hats'] as const).map((layer) => loudSound(layer, 1)),
    (['perc', 'bass', 'band', 'riff', 'voice'] as const).map((layer) => loudSound(layer, 1)),
  ];
  const whole = sound(
    'whole',
    { kind: 'sum', parts: parts.map(({ gain, made }) => [gain, made]) },
    { beats: DRUM_BEATS, gain: 1 },
  );
  const play = async (beat: readonly MadeSound[]) => {
    const clips = [...beat, ...others].map(({ id }) =>
      clip(id === 'whole' ? 'kick' : (id as Layer), id, 0),
    );
    const { heard, bare } = await render(page, {
      ...{ durationS: secondsAt(34), sounds: [...beat, ...others] },
      acts: [{ type: 'play', atS: 0, score: score(clips) }],
    });
    // The parts take different times to come in, which is over by then.
    return [bare, heard].map((sides) => between(sides[0]!, 2, 34)) as [Float32Array, Float32Array];
  };
  const [apart, one] = [await play(parts), await play([whole])];
  const [bareError, heardError] = [0, 1].map((i) => peakOf([difference(apart[i]!, one[i]!)]));
  const [barePeakDb, peakDb] = apart.map((samples) => gainToDb(peakOf([samples])));
  report(info, { bareError, heardError, barePeakDb, peakDb });
  // The limiter has to work here, or this would prove nothing.
  expect(barePeakDb!).toBeGreaterThan(2);
  expect(peakDb!).toBeLessThanOrEqual(-1);
  expect(bareError!).toBeLessThan(1e-6);
  expect(heardError!).toBeLessThan(1e-5);
});

/** From one tempo into the other: two bars of the band alone in a riser, and its last beat thrown into the echo. */
function hinge(
  from: RoomId,
  to: RoomId,
  bedAfter: Beat,
): LoopsOptions & { tempo: readonly Stretch[] } {
  const line = 32;
  const tempo = changeOf(from, line, to);
  const metre = { beatsPerBar: 4, feel: ROOMS[from].feel } as const;
  const gestures: readonly Gesture[] = [
    { at: line - 8, ...pick(touchOf('riser', metre)) },
    { at: line - 1, ...pick(touchOf('throw', metre)) },
  ];
  const clips = [
    clip('band', 'old', 0, line),
    clip('kick', 'before', 0, line - 8),
    clip('kick', 'after', line),
    clip('band', 'new', line + bedAfter),
  ];
  return {
    tempo,
    durationS: secondsAt(line + bedAfter + 4, tempo),
    sounds: [
      // Only the band can be heard in the echo of the last beat.
      sound('old', { kind: 'drum', hz: 1500, everyBeats: 1 }, { room: from, channels: 2 }),
      sound('before', { kind: 'drum', hz: 60, everyBeats: 1 }, { room: from }),
      sound('after', { kind: 'drum', hz: 60, everyBeats: 1 }, { room: to, gain: 0 }),
      sound('new', { kind: 'drum', hz: 900, everyBeats: 1 }, { room: to, channels: 2 }),
    ],
    acts: [
      { type: 'play', atS: 0, score: score(clips, 0, { tempo }) },
      {
        ...{ type: 'play', atS: before(line - 8, 1, tempo) },
        score: score(clips, line - 9, { tempo, gestures }),
      },
    ],
  };
}
const pick = ({ beats, lanes }: Pick<Gesture, 'beats' | 'lanes'>) => ({ beats, lanes });

for (const [from, to, grid] of [
  ['fast', 'slow', 1 / 4],
  ['slow', 'fast', 1 / 3],
  ['house', 'dembow', 1 / 4],
  ['dembow', 'house', 1 / 3],
] as const)
  test(`the old band echoes in time with the new tempo: ${from} to ${to}`, async ({
    page,
  }, info) => {
    // Two bars later is the soonest that a new band comes in.
    const { tempo, ...options } = hinge(from, to, 8);
    const { heard } = await render(page, options);
    const line = secondsAt(32, tempo);
    // The strip and the limiter hold everything back, the echo as much as the beat itself.
    const beat = attackOf(heard[0]!, secondsAt(20, tempo));
    const repeats = [0, 1, 2, 3].flatMap((n) => {
      const dueS = secondsAt(31, tempo) + (n + 1) * ROOMS[from].echoS;
      if (dueS < line + 0.01) return [];
      const inBeats = (dueS - line) / (ROOMS[to].beatFrames / RATE);
      return [{ inBeats, lateMs: 1000 * (attackOf(heard[0]!, dueS) - dueS), dueS }];
    });
    const chainMs = 1000 * (beat - secondsAt(20, tempo));
    const errorsMs = repeats.map(({ lateMs }) => lateMs - chainMs);
    const offGrid = repeats.map(({ inBeats }) => inBeats / grid - Math.round(inBeats / grid));
    const last = between(heard[0]!, 40 - 1.05, 40 - 0.05, tempo);
    const quietDb = gainToDb(rms(last) / rms(between(heard[0]!, 10, 11, tempo)));
    report(info, { chainMs, errorsMs, inBeats: repeats.map((one) => one.inBeats), quietDb });
    expect(repeats.length).toBeGreaterThanOrEqual(3);
    for (const error of errorsMs) expect(Math.abs(error)).toBeLessThan(1);
    for (const off of offGrid) expect(Math.abs(off)).toBeLessThan(1e-9);
    expect(quietDb).toBeLessThan(-55);
  });

for (const [from, to] of [
  ['house', 'fast'],
  ['fast', 'house'],
  ['dembow', 'slow'],
  ['slow', 'dembow'],
  ['fast', 'rush'],
  ['rush', 'house'],
] as const)
  test(`the old band echoes no more when the new tempo has another echo: ${from} to ${to}`, async ({
    page,
  }, info) => {
    const { tempo, ...options } = hinge(from, to, 8);
    // The new band throws a beat too, and then rests, so that its echo can be heard.
    const [thrown, rests] = [32 + 11, 32 + 12];
    const [first, second] = options.acts as [PlayAct, PlayAct];
    const clips = first.score.clips.map((one) =>
      one.sound === 'new' ? { ...one, to: rests } : one,
    );
    const { heard } = await render(page, {
      ...{ ...options, durationS: secondsAt(rests + 6, tempo) },
      acts: [
        { ...first, score: { ...first.score, clips } },
        { ...second, score: { ...second.score, clips } },
        {
          ...{ type: 'play', atS: before(thrown - 4, 0, tempo) },
          score: score(clips, thrown - 4, { tempo, gestures: [gesture('throw', thrown)] }),
        },
      ],
    });
    const lineS = secondsAt(32, tempo);
    const loud = rms(between(heard[0]!, 10, 11, tempo));
    const levelDb = (fromS: number, toS: number) =>
      gainToDb(rms(heard[0]!.subarray(Math.round(fromS * RATE), Math.round(toS * RATE))) / loud);
    // The strip and the limiter hold everything back by 8 ms. The new kick is silent, so only the old echo can be heard.
    const oldDb = levelDb(lineS + 0.009, secondsAt(40, tempo) - 0.05);
    const chainMs = 1000 * (attackOf(heard[0]!, secondsAt(41, tempo)) - secondsAt(41, tempo));
    const repeats = [1, 2, 3].map((n) => {
      const dueS = secondsAt(thrown, tempo) + n * ROOMS[to].echoS;
      return {
        errorMs: 1000 * (attackOf(heard[0]!, dueS) - dueS) - chainMs,
        levelDb: levelDb(dueS, dueS + 0.25),
      };
    });
    report(info, { oldDb, repeats });
    expect(oldDb).toBeLessThan(-80);
    for (const [i, { errorMs, levelDb }] of repeats.entries()) {
      expect(Math.abs(errorMs)).toBeLessThan(1);
      // Each one has 0.45 of the one before.
      if (i) expect(levelDb - repeats[i - 1]!.levelDb).toBeCloseTo(gainToDb(0.45), 0);
    }
  });

test('the pad echoes a beat later in whatever tempo plays', async ({ page }, info) => {
  const tempo = changeOf('house', 16, 'dembow');
  // One stroke in two bars, so that its echo can be heard.
  const stroke: Made = { kind: 'drum', hz: 1500, everyBeats: 8 };
  const sounds = (['house', 'dembow'] as const).map((room) =>
    sound(room, stroke, { room, beats: 8, channels: 2 }),
  );
  const { heard } = await render(page, {
    ...{ durationS: secondsAt(30, tempo), sounds },
    acts: [
      {
        ...{ type: 'play', atS: 0 },
        score: score([clip('band', 'house', 0, 16), clip('band', 'dembow', 16)], 0, { tempo }),
      },
      { type: 'pad', atS: before(6, 0, tempo), x: 0, y: 1 },
    ],
  });
  const lateMs = (beat: Beat) => {
    const dueS = secondsAt(beat, tempo);
    return 1000 * (attackOf(heard[0]!, dueS) - dueS);
  };
  const errorsMs = [8, 24].flatMap((beat) => [1, 2].map((n) => lateMs(beat + n) - lateMs(beat)));
  report(info, { errorsMs });
  for (const error of errorsMs) expect(Math.abs(error)).toBeLessThan(1);
});

test('the echo that has to go before another tempo goes without a click', async ({
  page,
}, info) => {
  const tempo = changeOf('dembow', 16, 'slow');
  const sounds = [tone('strings', 1000, { room: 'dembow', beats: 8, channels: 2 })];
  // Its first repeats are at full strength when the line comes.
  const { heard } = await render(page, {
    ...{ durationS: secondsAt(24, tempo), sounds },
    acts: [
      {
        ...{ type: 'play', atS: 0 },
        score: score([clip('band', 'strings', 0, 14)], 0, {
          tempo,
          gestures: [gesture('throw', 13)],
        }),
      },
    ],
  });
  const ringing = between(heard[0]!, 15, 15.4, tempo);
  const ringsDb = gainToDb(toneLevel(ringing, 1000) / 0.5);
  const clicks = click(between(heard[0]!, 14.9, 24, tempo));
  const afterDb = gainToDb(peakOf([between(heard[0]!, 16.05, 24, tempo)]));
  report(info, { ringsDb, clicks, afterDb });
  expect(ringsDb).toBeGreaterThan(-20);
  expect(clicks).toBeLessThan(CLICK);
  expect(afterDb).toBeLessThan(-100);
});

/** When the stroke that is due begins, in seconds: where it first gets a tenth as loud as it will be. */
function attackOf(samples: Float32Array, dueS: number): number {
  const first = Math.round((dueS - 0.02) * RATE);
  const around = samples.subarray(first, first + Math.round(0.06 * RATE));
  const loud = peakOf([around]) / 10;
  return (first + around.findIndex((x) => Math.abs(x) > loud)) / RATE;
}

test('a score that comes too late is played in phase, and counted', async ({ page }, info) => {
  const sounds = ['a', 'b', 'c'].map((id, seed) =>
    sound(id, { kind: 'noise', seed }, { beats: 8, gain: 1 }),
  );
  const [a, b, c] = [clip('kick', 'a', 0), clip('band', 'b', 8), clip('riff', 'c', 8)];
  // A third of a beat after its line.
  const lateS = before(8, -0.15);
  const { bare, reports } = await render(page, {
    ...{ durationS: secondsAt(24), sounds, ready: ['a', 'b'] },
    acts: [
      { type: 'play', atS: 0, score: score([a]) },
      { type: 'play', atS: lateS, score: score([a, b, c], 8) },
      { type: 'load', atS: secondsAt(10), ids: ['c'] },
      // The same clip again, now that its sound is there.
      { type: 'play', atS: secondsAt(11), score: score([a, b, c], 13) },
    ].map((act) => ({
      ...act,
      atS: Math.floor((act.atS * RATE) / 128) * (128 / RATE),
    })) as LoopsOptions['acts'],
  });
  const files = await Promise.all(
    sounds.map((one) => page.evaluate((o) => globalThis.loops.samplesOf(o)[0]!, one)),
  );
  /** What should be heard when these are all in their place. */
  const sumOf = (ids: readonly number[], from: Beat, to: Beat) =>
    between(bare[0]!, from, to).map((_, i) => {
      const at = Math.round(((from % 8) + i / FAST_BEAT) * FAST_BEAT) % (8 * FAST_BEAT);
      return ids.reduce((sum, id) => sum + files[id]![4800 + at]!, 0);
    });
  const errorIn = (ids: readonly number[], from: Beat, to: Beat) =>
    peakOf([difference(between(bare[0]!, from, to), sumOf(ids, from, to))]);
  // It starts 20 ms after the score and fades in for 5 ms.
  const soonest = 8 + ((lateS + 0.0251) * RATE - frameOf(FAST, 8)) / FAST_BEAT;
  const errors = {
    before: errorIn([0], 0, soonest - 0.0052 * (RATE / FAST_BEAT) - 0.001),
    late: errorIn([0, 1], soonest, 12.98),
    joined: errorIn([0, 1, 2], 13, 24),
  };
  const late = reports.map((one) => one.late);
  report(info, { errors, late, bytes: reports.map(({ bytes }) => bytes) });
  expect(errors).toEqual({ before: 0, late: 0, joined: 0 });
  // One came late, and one was not there. That it comes at all is not another fault.
  expect(late).toEqual([0, 2, 2, 2]);
});

/** Which of two tones goes into the strip in each half beat from 12 to 24: the low one, the high one, or both. */
const singersIn = (bare: Float32Array) =>
  Array.from({ length: 24 }, (_, half) => {
    const part = between(bare, 12.1 + half / 2, 12.45 + half / 2);
    const [low, high] = [440, 1250].map((hz) => toneLevel(part, hz) > 0.05);
    return low && high ? 'X' : low ? 'o' : high ? 'n' : '-';
  }).join('');

for (const [name, first, tap, line] of [
  [
    'makes room',
    [clip('riff', 'riff', 0, 16), clip('voice', 'sung', 16, 32)],
    null,
    'oooonnnnnnnnnnnnnnnnnnnn',
  ],
  [
    'makes room after a tap',
    [clip('riff', 'riff', 0)],
    [clip('voice', 'sung', 16, 32)],
    'oooonnnnnnnnnnnnnnnnnnnn',
  ],
  // The last word is not cut.
  [
    'waits for nothing after it',
    [clip('voice', 'sung', 0, 16), clip('riff', 'riff', 16)],
    null,
    'nnnnnnnnXXXXoooooooooooo',
  ],
] as const)
  test(`a riff beside a voice ${name}`, async ({ page }, info) => {
    // The pickup and the ending of the voice have two beats each.
    const margin = 4800 + 2 * FAST_BEAT;
    const sounds = [
      tone('riff', 440, { beats: 8 }),
      tone('sung', 1250, { beats: 16, once: true, lead: margin, tail: margin }),
    ];
    const acts: LoopsOptions['acts'][number][] = [{ type: 'play', atS: 0, score: score(first) }];
    if (tap) acts.push({ type: 'play', atS: before(13, 0.2), score: score(tap, 16) });
    const { heard, bare } = await render(page, { durationS: secondsAt(25), sounds, acts });
    const [singers, clicks] = [singersIn(bare[0]!), click(between(heard[0]!, 11, 24.5))];
    report(info, { singers, clicks });
    expect(singers).toBe(line);
    expect(clicks).toBeLessThan(CLICK);
  });

test.describe('a score that comes in the middle of a pickup', () => {
  const pickup = 2 * FAST_BEAT;
  const long = { beats: 16, once: true, lead: 4800 + pickup, tail: 4800 + pickup };
  const sounds = [tone('old', 440, long), tone('new', 1250, long)];
  const old = clip('voice', 'old', 0, 16);
  const first = [old, clip('voice', 'new', 16, 32)];
  const singers = async (page: Page, clips: readonly Clip[] | null) => {
    const acts: LoopsOptions['acts'][number][] = [{ type: 'play', atS: 0, score: score(first) }];
    // On beat 14 the pickup has begun, and the old voice has made room for it.
    if (clips) acts.push({ type: 'play', atS: before(15, 0.2), score: score(clips, 15) });
    const { heard, bare, reports } = await render(page, { durationS: secondsAt(25), sounds, acts });
    const clicks = click(between(heard[0]!, 11, 24.5));
    return { line: singersIn(bare[0]!), click: clicks, late: reports.at(-1)!.late };
  };

  for (const [name, clips, line] of [
    ['none', null, 'oooonnnnnnnnnnnnnnnnnnnn'],
    ['the same', first, 'oooonnnnnnnnnnnnnnnnnnnn'],
    ['the new voice only', first.slice(1), 'oooonnnnnnnnnnnnnnnnnnnn'],
    ['no voice at all', [], 'oooonn------------------'],
    // From beat 18 on its own pickup is heard.
    ['the new voice a bar later', [clip('voice', 'new', 20, 36)], 'oooonn------nnnnnnnnnnnn'],
    // It comes back where it would be by now, and has its ending again.
    ['the old voice after all', [old], 'oooonnoooooo------------'],
  ] as const)
    test(name, async ({ page }, info) => {
      const heard = await singers(page, clips);
      report(info, heard);
      expect(heard.line).toBe(line);
      expect(heard.click).toBeLessThan(CLICK);
      expect(heard.late).toBe(0);
    });
});

test('a sound that is dropped is never heard, or is gone in 30 ms', async ({ page }, info) => {
  const sounds = [
    tone('low', 110, { beats: 8, room: 'fast' }),
    tone('high', 440, { beats: 8 }),
    tone('sung', 700, { beats: 8, once: true, lead: 4800 + FAST_BEAT, tail: 4800 + FAST_BEAT }),
  ];
  const clips = [clip('bass', 'low', 0), clip('band', 'high', 8), clip('voice', 'sung', 8, 24)];
  const droppedS = before(6, 0);
  const options = { durationS: secondsAt(20), sounds };
  const { heard, bare, reports } = await render(page, {
    ...options,
    acts: [
      { type: 'play', atS: 0, score: score(clips) },
      // Both are scheduled already, and the pickup of the voice begins on beat 7.
      { type: 'drop', atS: droppedS, ids: ['high', 'sung'] },
      { type: 'drop', atS: before(12, 0), ids: ['low', 'never there'] },
    ],
  });
  const goneS = before(12, 0) + 0.03;
  const alone = await render(page, {
    ...options,
    acts: [{ type: 'play', atS: 0, score: score(clips.slice(0, 1)) }],
  });
  const others = peakOf([difference(bare[0]!, alone.bare[0]!).subarray(0, frameOf(FAST, 11))]);
  const after = peakOf([bare[0]!.subarray(Math.round(goneS * RATE))]);
  const clicks = click(between(heard[0]!, 1, 19));
  const bytes = reports.map((one) => one.bytes);
  report(info, { others, after, clicks, bytes });
  expect(others).toBe(0);
  expect(toneLevel(between(bare[0]!, 7, 11), 110)).toBeGreaterThan(0.4);
  expect(after).toBe(0);
  expect(clicks).toBeLessThan(CLICK);
  expect(bytes[1]).toBeLessThan(bytes[0]! / 2);
  expect(bytes[2]).toBe(0);
});

const gesture = (style: 'throw' | 'stutter' | 'riser', at: Beat): Gesture => ({
  at,
  ...touchOf(style, { beatsPerBar: 4, feel: 'straight' }),
});

test('what is called off before it begins leaves no trace', async ({ page }, info) => {
  const sounds = [
    sound('hiss', { kind: 'noise', seed: 1 }, { beats: 8 }),
    tone('strings', 1000, { beats: 8, channels: 2 }),
  ];
  const clips = [clip('hats', 'hiss', 0), clip('band', 'strings', 0)];
  // The first throw ends where the riser and the second throw would have begun.
  const [begun, last] = [gesture('throw', 7), gesture('throw', 23)];
  const off = [gesture('riser', 8), gesture('throw', 8), gesture('stutter', 14)];
  const other = [gesture('stutter', 13), gesture('throw', 15)];
  const play = (atS: number, from: Beat, gestures: readonly Gesture[]) =>
    ({ type: 'play', atS, score: score(clips, from, { gestures }) }) as const;
  const options = { durationS: secondsAt(32), sounds };
  const changed = await render(page, {
    ...options,
    acts: [
      play(0, 0, [begun, ...off, last]),
      play(before(7.5, 0), 8, [begun, ...other, last]),
      play(before(9, 0), 10, [...other, last]),
    ],
  });
  const plain = await render(page, { ...options, acts: [play(0, 0, [begun, ...other, last])] });
  const never = await render(page, { ...options, acts: [play(0, 0, [begun, ...off, last])] });
  const apart = (one: typeof plain) => peakOf([difference(one.heard[0]!, plain.heard[0]!)]);
  const [error, change] = [apart(changed), apart(never)];
  report(info, { error, change });
  expect(change).toBeGreaterThan(0.1);
  expect(error).toBeLessThan(1e-6);
});

for (const [name, room, gestures] of [
  ['', 'fast', []],
  [', also with a throw on its way', 'fast', [gesture('throw', 15)]],
  [', also with a longer echo', 'house', []],
  [', also where a throw ends', 'house', [gesture('throw', 11)]],
] as const)
  test(`the end: the drums stop, the band goes into the echo, and after 3 s nothing is left${name}`, async ({
    page,
  }, info) => {
    const tempo = tempoOf(room);
    const sounds = [
      tone('kick', 60, { room, beats: 8 }),
      tone('strings', 1000, { room, beats: 8, channels: 2 }),
      tone('later', 440, { room, beats: 8 }),
    ];
    const clips = [clip('kick', 'kick', 0), clip('band', 'strings', 0), clip('riff', 'later', 24)];
    const line = 12;
    const { heard, bare, reports, leftAtS } = await render(page, {
      ...{ durationS: secondsAt(line, tempo) + 5, sounds },
      acts: [
        { type: 'play', atS: 0, score: score(clips, 0, { tempo, gestures }) },
        { type: 'leave', atS: before(line, 0.2, tempo), atFrame: frameOf(tempo, line) },
        { type: 'drop', atS: secondsAt(line, tempo) + 3.1, ids: [] },
      ],
    });
    const lineS = secondsAt(line, tempo);
    const levelAt = (samples: Float32Array, afterS: number, hz: number) =>
      gainToDb(
        toneLevel(samples.subarray((lineS + afterS) * RATE, (lineS + afterS + 0.2) * RATE), hz) /
          0.5,
      );
    const kickDb = levelAt(bare[0]!, 0.01, 60);
    // While the band fades, and then one value for each repeat.
    const echoDb = [0, 1, 2, 3, 4, 5].map((n) =>
      levelAt(heard[0]!, 0.1 + n * ROOMS[room].echoS, 1000),
    );
    const restDb = gainToDb(peakOf([heard[0]!.subarray((lineS + 2.9) * RATE)]));
    const clicks = click(heard[0]!.subarray((lineS - 1) * RATE));
    const leftS = leftAtS.map((atS) => atS - lineS);
    report(info, {
      kickDb,
      echoDb,
      restDb,
      clicks,
      leftS,
      bytes: reports.map(({ bytes }) => bytes),
    });
    expect(kickDb).toBeLessThan(-60);
    expect(echoDb[1]).toBeGreaterThan(-8);
    for (let n = 2; n < echoDb.length; n++) expect(echoDb[n]).toBeLessThan(echoDb[n - 1]! - 6);
    expect(restDb).toBeLessThan(-120);
    expect(clicks).toBeLessThan(CLICK);
    expect(leftS).toEqual([expect.closeTo(3, 1)]);
    expect(reports.at(-1)!.bytes).toBe(0);
  });

test('the next evening hears nothing of the last one', async ({ page }, info) => {
  const tempo = tempoOf('house');
  const sounds = [
    tone('strings', 1000, { room: 'house', beats: 8, channels: 2 }),
    tone('later', 60, { room: 'house', beats: 8 }),
  ];
  const line = 12;
  const lineS = secondsAt(line, tempo);
  // It gets the same strip, and begins only after all that could still be in its echo.
  const start: Stretch = { beat: 0, frame: Math.round((lineS + 4) * RATE), room: 'house' };
  const { heard } = await render(page, {
    ...{ durationS: lineS + 6, sounds, ready: ['strings'] },
    acts: [
      { type: 'play', atS: 0, score: score([clip('band', 'strings', 0)], 0, { tempo }) },
      { type: 'leave', atS: before(line, 0.2, tempo), atFrame: frameOf(tempo, line) },
      { type: 'load', atS: before(line, -3.05, tempo), ids: ['later'] },
      {
        ...{ type: 'play', atS: before(line, -3.1, tempo) },
        score: score([clip('kick', 'later', 0)], 0, { tempo: [start] }),
      },
    ],
  });
  const oldDb = gainToDb(
    peakOf([heard[0]!.subarray(Math.round((lineS + 3) * RATE), start.frame - 0.01 * RATE)]),
  );
  const newDb = gainToDb(rms(heard[0]!.subarray(start.frame + RATE)));
  report(info, { oldDb, newDb });
  expect(newDb).toBeGreaterThan(-12);
  expect(oldDb).toBeLessThan(-100);
});

for (const [name, afterS] of [
  ['before the last one stops', -0.1],
  ['while the last one rings', 0.2],
] as const)
  test(`another evening begins ${name}`, async ({ page }, info) => {
    const sounds = [
      sound('old', { kind: 'noise', seed: 1 }, { beats: 8, gain: 1 }),
      sound('new', { kind: 'noise', seed: 2 }, { beats: 8, gain: 1, room: 'slow' }),
      tone('strings', 1000, { beats: 8 }),
    ];
    const line = 12;
    const startFrame = frameOf(FAST, line) + afterS * RATE;
    // Beats are counted anew.
    const slow: readonly Stretch[] = [{ beat: 0, frame: startFrame, room: 'slow' }];
    const { heard, bare, reports, leftAtS } = await render(page, {
      ...{ durationS: startFrame / RATE + 6, sounds, ready: ['old', 'strings'] },
      acts: [
        {
          ...{ type: 'play', atS: 0 },
          score: score([clip('hats', 'old', 0), clip('band', 'strings', 0)]),
        },
        { type: 'leave', atS: before(line, 0.35), atFrame: frameOf(FAST, line) },
        { type: 'load', atS: before(line, 0.3), ids: ['new'] },
        {
          ...{ type: 'play', atS: before(line, 0.25) },
          score: score([clip('hats', 'new', 0)], 0, { tempo: slow }),
        },
      ],
    });
    const file = await page.evaluate((o) => globalThis.loops.samplesOf(o)[0]!, sounds[1]!);
    const body = file.subarray(4800, 4800 + 8 * ROOMS.slow.beatFrames);
    // From its first line on nothing but the new one goes into a strip.
    const wrong = peakOf([bare[0]!.subarray(startFrame).map((x, i) => x - body[i % body.length]!)]);
    const echo = heard[0]!.subarray(startFrame + 0.27 * RATE, startFrame + 0.42 * RATE);
    const ringsDb = gainToDb(toneLevel(echo, 1000) / 0.5);
    const { late, bytes } = reports.at(-1)!;
    report(info, { wrong, ringsDb, late, bytes, leftAtS });
    expect(wrong).toBe(0);
    if (afterS > 0) expect(ringsDb).toBeGreaterThan(-20);
    expect(late).toBe(0);
    expect(leftAtS).toHaveLength(1);
  });

test('the effects of the listener and the figure hear the loops', async ({ page }, info) => {
  // Together they leave the limiter alone.
  const gain = 0.4;
  const sounds = [
    tone('low', 220, { beats: 8, gain }),
    tone('high', 4000, { beats: 8, gain, channels: 2 }),
  ];
  const clips = [clip('bass', 'low', 0), clip('band', 'high', 0)];
  const atBeat = (beat: Beat) => secondsAt(beat);
  const build = buildPlan(
    Array.from({ length: 17 }, (_, i) => atBeat(16 + i)),
    atBeat(36),
    'straight',
  );
  const { heard, ears } = await render(page, {
    ...{ durationS: atBeat(44), sounds },
    acts: [
      { type: 'play', atS: 0, score: score(clips) },
      { type: 'pad', atS: atBeat(4), x: -1, y: 0 },
      { type: 'pad', atS: atBeat(8), x: 0, y: 0 },
      { type: 'run', atS: atBeat(15), command: { type: 'startBuild', build } },
      { type: 'run', atS: atBeat(31), command: { type: 'endBuild', atS: atBeat(32) } },
    ],
  });
  const levelsDb = (from: Beat, to: Beat) =>
    [220, 4000].map((hz) => gainToDb(toneLevel(between(heard[0]!, from, to), hz) / gain));
  const [open, muffled] = [levelsDb(1, 3), levelsDb(5, 7)];
  const [built, after] = [levelsDb(31, 31.9), levelsDb(34, 36)];
  // Four looks a second.
  const earDb = powerToDb(ears[Math.round(atBeat(12) * 4)]!);
  report(info, { open, muffled, built, after, silentEar: ears[2], earDb });
  for (const level of [...open, ...after]) expect(Math.abs(level)).toBeLessThan(0.3);
  expect(muffled[1]).toBeLessThan(-40);
  expect(built[0]).toBeLessThan(-12);
  // The power of both tones, and nothing before the first beat.
  expect(Math.abs(earDb - powerToDb(2 * gain ** 2))).toBeLessThan(1);
  expect(ears[2]).toBeLessThan(1e-9);
});

test.describe('real files, Opus in WebM', () => {
  /** What the Mac would write. */
  const encoded = async (page: Page, info: TestInfo, one: MadeSound): Promise<MadeSound> => {
    const sides = await page.evaluate((o) => globalThis.loops.samplesOf(o), one);
    const wav = await keep(info, one.id, sides);
    const file = info.outputPath(`${one.id}.webm`);
    const kbps = one.channels === 2 ? 104 : 72;
    ffmpeg(['-y', '-i', wav, '-c:a', 'libopus', '-b:a', `${kbps}k`, file]);
    return { ...one, file: (await readFile(file)).toString('base64') };
  };

  test('are long enough, and all of them a little early', async ({ page }, info) => {
    const early: Record<string, unknown> = {};
    for (const [id, options] of Object.entries({
      loop: {},
      stereo: { channels: 2 },
      slow: { room: 'slow' },
      drums: { room: 'house', beats: DRUM_BEATS },
      sung: { once: true, lead: 46_272, tail: 46_272 },
    } satisfies Record<string, Partial<MadeSound>>)) {
      const made = sound(id, { kind: 'drum', hz: 1000, everyBeats: 1 }, options);
      const file = await encoded(page, info, made);
      const { frames, early: earlyFrames } = await page.evaluate(
        (o) => globalThis.loops.decoded(o),
        file,
      );
      const whole = made.lead + made.beats * ROOMS[made.room].beatFrames + made.tail;
      const { why, bytes, fileBytes } = await page.evaluate(
        (o) => globalThis.loops.refusal(o),
        file,
      );
      early[id] = { cut: whole - frames, early: earlyFrames, bytes, fileBytes };
      expect(why).toBeNull();
      // The margin of 4,800 frames is there for this. Safari cuts nothing.
      expect(whole - frames).toBeLessThan(480);
    }
    report(info, early);
    const shifts = Object.values(early).map((one) => (one as { early: number }).early);
    expect(Math.max(...shifts) - Math.min(...shifts)).toBeLessThanOrEqual(1);
  });

  test('go round without a click', async ({ page }, info) => {
    const sounds = [
      await encoded(page, info, tone('mono', 220)),
      await encoded(page, info, tone('stereo', 330, { channels: 2 })),
    ];
    const clicks: Record<string, number> = {};
    for (const { id } of sounds) {
      const { heard } = await render(page, {
        ...{ durationS: secondsAt(100), sounds, ready: [id] },
        acts: [{ type: 'play', atS: 0, score: score([clip('band', id, 0)]) }],
      });
      clicks[id] = click(between(heard[0]!, 1, 100));
    }
    report(info, clicks);
    for (const one of Object.values(clicks)) expect(one).toBeLessThan(CLICK);
  });

  test('a file that is too short is refused, and nothing of it is held', async ({ page }) => {
    const one = tone('short', 220, { beats: 8 });
    const needed = one.lead + 8 * FAST_BEAT;
    const refusal = (frames: number) =>
      page.evaluate(([o, n]) => globalThis.loops.refusal(o, n), [one, frames] as const);
    expect(await refusal(needed - 1)).toMatchObject({ why: 'This loop is too short', bytes: 0 });
    expect(await refusal(needed)).toMatchObject({ why: null, bytes: needed * 4 });
    const broken = { ...one, file: 'bm90IGEgc291bmQ=' };
    const { why, bytes } = await page.evaluate((o) => globalThis.loops.refusal(o), broken);
    expect([why, bytes]).toEqual(['This file will not play', 0]);
  });
});

test('loops cost no more than two songs', async ({ page }, info) => {
  const sounds = hissing();
  const all = score(LAYERS.map((layer) => clip(layer, layer, 0, 1024)));
  const kinds: readonly Load[] = ['nothing', 'nothing again', 'loops', 'one song', 'two songs'];
  const [seconds, turns] = [30, 3];
  const took: Record<string, number[]> = {};
  // In turns, because other programs run on this machine too.
  for (let turn = 0; turn < turns; turn++)
    for (const kind of kinds) {
      const { tookMs, isHeard } = await page.evaluate(
        ([k, s, what, d]) => globalThis.loops.renderMs(k, s, what, d),
        [kind, sounds, all, seconds] as const,
      );
      expect(isHeard, kind).toBe(!kind.startsWith('nothing'));
      (took[kind] ??= []).push(tookMs);
    }
  const fastest = Object.fromEntries(kinds.map((kind) => [kind, Math.min(...took[kind]!)]));
  report(info, { seconds, fastest, took });
  // Mostly they cost less, but on a busy machine the same render takes a tenth longer or shorter each time.
  expect(fastest['loops']!).toBeLessThan(1.25 * fastest['two songs']!);
});

test('in real time, with taps at the last moment and a pause', async ({ page }, info) => {
  const zero: readonly Stretch[] = [{ beat: 0, frame: 0, room: 'fast' }];
  const beatS = FAST_BEAT / RATE;
  const sounds = [
    sound('ticks', { kind: 'ticks' }, { beats: 8, gain: 1 }),
    tone('low', 110, { beats: 8, gain: 0.3 }),
    tone('high', 220, { beats: 8, gain: 0.3 }),
  ];
  const ticks = clip('kick', 'ticks', 0);
  // Between two ticks, which are clicks themselves.
  const pauseAt = 18.3;
  // Each tap swaps the drone on the next beat, 0.12 s ahead. In between, the same score comes again and again.
  const swaps = [0, 5, 9, 14, 22, 27];
  const at = (beat: Beat) => {
    const i = swaps.findLastIndex((swap) => swap <= beat);
    return score([ticks, clip('band', i % 2 ? 'high' : 'low', swaps[i]!)], beat, { tempo: zero });
  };
  const acts = Array.from({ length: 30 }, (_, beat) => ({
    ...{ type: 'play' as const, atS: beat ? beat * beatS - 0.125 : -0.4, score: at(beat) },
  }));
  const playing = page.evaluate((o) => globalThis.loops.live(o), {
    ...{ durationS: 31 * beatS, pauseAtS: pauseAt * beatS, sounds, acts },
  });
  await expect(page.locator('body')).toHaveAttribute('data-ready', '');
  await page.locator('body').click();
  const { channels, report: played, movedFrames } = await playing;
  const [bare, heard] = channels;
  await keep(info, 'live-loops', channels);
  // The drones alone never jump like this.
  const frames = [...bare!.entries()].flatMap(([i, x]) =>
    x - (bare![i - 1] ?? 0) > 0.8 ? [i] : [],
  );
  const worst = Math.max(...frames.map((frame, beat) => Math.abs(frame - beat * FAST_BEAT)));
  const pauseClick = click(between(heard!, pauseAt - 0.2, pauseAt + 0.5, zero));
  report(info, { ticks: frames.length, worst, pauseClick, played, movedFrames });
  expect(frames.length).toBe(31);
  expect(worst).toBe(0);
  expect(played.late).toBe(0);
  // The clock stood still, and so did the loops.
  expect(movedFrames).toBe(0);
  expect(pauseClick).toBeLessThan(CLICK);
});
