import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { bridge } from '../core/bridge.ts';
import { endOf } from '../core/bridge/fake-ends.ts';
import type { Instrument } from '../core/dsp/kit.ts';
import type { Genre } from '../core/genre.ts';
import { KIT_FILES } from '../core/kit-files.ts';
import { instrumentsOf } from '../core/pads.ts';
import { BandSounds } from './band-sounds.ts';
import { Drummer } from './drummer.ts';
import { FakeBuffer, FakeNode, useFakeAudio, type FakeSource } from './fake-audio.ts';

vi.mock('./deck-strip.ts', () => ({
  DeckStrip: class {
    readonly input = new FakeNode();
    readonly output = new FakeNode();
    reset() {}
    follow() {}
  },
}));

/** Low, so that the computed voices take no time. */
const RATE = 4000;
const fileOf = (genre: Genre) => KIT_FILES[genre]!.file;

/** A server for kits, and a decoder. A tape is as long as the longest kit and says at every sample where that is. */
function studio(answer: (file: string, tries: number) => Promise<ArrayBuffer> | ArrayBuffer) {
  const asked: string[] = [];
  const decoding = { now: 0, most: 0, total: 0, tapeS: 60 };
  const kits = {
    read: async (file: string) => {
      asked.push(file);
      return answer(file, asked.filter((other) => other === file).length);
    },
  };
  const decodeAudioData = async (file: ArrayBuffer) => {
    decoding.total++;
    decoding.most = Math.max(decoding.most, ++decoding.now);
    await new Promise((decoded) => setTimeout(decoded, 40));
    decoding.now--;
    if (!file.byteLength) throw new Error('Nothing to decode');
    const tape = new FakeBuffer({
      ...{ numberOfChannels: 2, length: decoding.tapeS * RATE, sampleRate: RATE },
    });
    for (const side of [0, 1])
      tape.getChannelData(side).forEach((_, i, all) => (all[i] = side ? -i : i));
    return tape;
  };
  const ctx = { sampleRate: RATE, currentTime: 0, decodeAudioData } as unknown as AudioContext;
  return { sounds: new BandSounds(ctx, kits), asked, decoding, ctx };
}
const arrives = () => new ArrayBuffer(8);
const fails = () => Promise.reject(new Error('404'));

/** Whether a genre plays its recordings, all of them, or none. Everything that it can play has a sound. */
function isRecorded(sounds: BandSounds, genre: Genre): boolean {
  const kit = KIT_FILES[genre]?.sounds ?? {};
  const inKit = instrumentsOf(genre).flatMap((instrument) => {
    const { isRecorded, takes } = sounds.of(genre, instrument);
    for (const { buffer } of takes) expect(buffer.length).toBeGreaterThan(0);
    // The kick of house is a machine in its recordings too.
    if (!kit[instrument]) expect(isRecorded).toBe(false);
    return kit[instrument] ? [isRecorded] : [];
  });
  expect(new Set(inKit).size).toBeLessThan(2);
  return inKit[0] ?? false;
}

/** The band leads from rock to house. */
const PLAN = bridge(endOf('rock', 140), endOf('house', 100), { seed: 0, routines: [] });
const BEATS_S = Array.from({ length: PLAN.beats + 1 }, (_, beat) => 5 + beat / 2);

let sources: FakeSource[];
beforeEach(() => {
  sources = useFakeAudio();
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => void vi.useRealTimers());

/** With all the waiting in it. */
const done = async (work: Promise<unknown>) => {
  await vi.runAllTimersAsync();
  await work;
};

for (const [why, answer, isAnnounced, played] of [
  ['arrive', arrives, true, ['rock', 'house']],
  ['fail once', (_, tries) => (tries === 1 ? fails() : arrives()), true, ['rock', 'house']],
  ['never arrive', fails, true, []],
  ['are empty', () => new ArrayBuffer(0), true, []],
  ['are half there', (file) => (file === fileOf('rock') ? fails() : arrives()), true, ['house']],
  ['are still on their way', () => new Promise(() => {}), true, []],
  ['were not asked for', arrives, false, []],
] as [string, Parameters<typeof studio>[0], boolean, Genre[]][])
  it(`plays every stroke of a bridge when the kits ${why}`, async () => {
    const { sounds, ctx } = studio(answer);
    if (isAnnounced) void sounds.prepare(['rock', 'house']);
    await vi.runAllTimersAsync();
    new Drummer(ctx).play(PLAN.drums!, BEATS_S, sounds);
    expect(sources).toHaveLength(PLAN.drums!.hits.length);
    for (const { buffer, startS, stopS } of sources) {
      expect(buffer.length).toBeGreaterThan(0);
      expect(stopS).toBeGreaterThan(startS);
    }
    expect(sounds.filesPlayed).toEqual(played.map(fileOf));
  });

it('cuts every recording out of its kit where the table says', async () => {
  const { sounds } = studio(arrives);
  await done(sounds.prepare(['rock']));
  for (const [name, { channels, pan, takes }] of Object.entries(KIT_FILES.rock!.sounds)) {
    const sound = sounds.of('rock', name as Instrument);
    expect(sound).toMatchObject({ isRecorded: true, ...(pan && { pan }) });
    expect(sound.takes).toHaveLength(takes.length);
    for (const [i, { fromS, lengthS, attackS, ...facts }] of takes.entries()) {
      const { buffer, attackS: beatS, ...rest } = sound.takes[i]!;
      expect(rest).toEqual(facts);
      expect(buffer.numberOfChannels).toBe(channels);
      // The place that is on the beat is the same one on the tape. Before it there may be a little silence.
      const [first] = buffer.getChannelData(0);
      expect(first! / RATE + beatS).toBeCloseTo(fromS + attackS, 3);
      expect(first! / RATE).toBeLessThan(fromS);
      expect((first! + buffer.length) / RATE).toBeCloseTo(fromS + lengthS, 3);
      if (channels === 2) expect(buffer.getChannelData(1)[1]).toBe(-first! - 1);
    }
  }
  // In 32 bits, and in one channel where one is enough.
  const seconds = Object.values(KIT_FILES.rock!.sounds).map(
    ({ channels, takes }) => channels * takes.reduce((sum, { lengthS }) => sum + lengthS, 0),
  );
  const wanted = 4 * RATE * seconds.reduce((sum, some) => sum + some);
  expect(sounds.heldBytes / wanted).toBeCloseTo(1, 1);
});

it('plays the recordings of both genres, one kit after the other', async () => {
  const { sounds, asked, decoding } = studio(arrives);
  await done(sounds.prepare(['rock', 'house']));
  expect(asked).toEqual([fileOf('rock'), fileOf('house')]);
  expect(decoding.most).toBe(1);
  expect(sounds.filesPlayed).toEqual([]);
  expect([isRecorded(sounds, 'rock'), isRecorded(sounds, 'house')]).toEqual([true, true]);
  expect(sounds.filesPlayed).toEqual(asked);
});

it('asks once more for a kit that did not arrive, three seconds later', async () => {
  const { sounds, asked } = studio((_, tries) => (tries === 1 ? fails() : arrives()));
  const ready = sounds.prepare(['jazz']);
  await vi.advanceTimersByTimeAsync(2900);
  expect(asked).toHaveLength(1);
  await done(ready);
  expect(asked).toHaveLength(2);
  expect(isRecorded(sounds, 'jazz')).toBe(true);
  expect(console.warn).not.toHaveBeenCalled();
});

for (const [why, answer, tapeS] of [
  ['never arrives', fails, 60],
  ['is empty', () => new ArrayBuffer(0), 60],
  ['ends too soon', arrives, 20],
] as const)
  it(`computes the sounds of a genre whose kit ${why}, and tells only the console`, async () => {
    const { sounds, asked, decoding } = studio(answer);
    decoding.tapeS = tapeS;
    await done(sounds.prepare(['cumbia']));
    expect(asked).toHaveLength(2);
    expect(console.warn).toHaveBeenCalledOnce();
    const madeAhead = sounds.heldBytes;
    expect(isRecorded(sounds, 'cumbia')).toBe(false);
    // Nothing was left for the bridge to do.
    expect(sounds.heldBytes).toBe(madeAhead);
    expect(sounds.filesPlayed).toEqual([]);
  });

for (const [which, answer] of [
  ['both kits', () => new Promise(() => {})],
  ['the first kit', (file) => (file === fileOf('rock') ? new Promise(() => {}) : arrives())],
] as [string, Parameters<typeof studio>[0]][])
  it(`has computed voices ready a little after three seconds when ${which} will not come`, async () => {
    const { sounds } = studio(answer);
    void sounds.prepare(['rock', 'house']);
    await vi.advanceTimersByTimeAsync(2900);
    expect(sounds.heldBytes).toBe(0);
    await vi.advanceTimersByTimeAsync(1100);
    const madeAhead = sounds.heldBytes;
    expect(madeAhead).toBeGreaterThan(0);
    expect([isRecorded(sounds, 'rock'), isRecorded(sounds, 'house')]).toEqual([false, false]);
    // Nothing was left for the bridge to do.
    expect(sounds.heldBytes).toBe(madeAhead);
  });

it('puts a kit that still arrives in the place of its computed voices', async () => {
  let arrive = (_: ArrayBuffer) => {};
  const late = studio((file) =>
    file === fileOf('rock') ? new Promise((resolve) => (arrive = resolve)) : arrives(),
  ).sounds;
  const ready = late.prepare(['rock', 'house']);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(isRecorded(late, 'rock')).toBe(false);
  arrive(arrives());
  await done(ready);
  expect([isRecorded(late, 'rock'), isRecorded(late, 'house')]).toEqual([true, true]);
  // No voice is left over.
  const inTime = studio(arrives).sounds;
  await done(inTime.prepare(['rock', 'house']));
  expect(late.heldBytes).toBe(inTime.heldBytes);
});

it('computes what has no recordings: a genre, or all of them without kits', async () => {
  const { sounds, asked, ctx } = studio(arrives);
  await done(sounds.prepare(['drumAndBass']));
  expect(asked).toEqual([]);
  expect(isRecorded(sounds, 'drumAndBass')).toBe(false);
  const plain = new BandSounds(ctx);
  await done(plain.prepare(['rock']));
  expect(isRecorded(plain, 'rock')).toBe(false);
  expect(console.warn).not.toHaveBeenCalled();
});

it('listens to the latest call only, and does not wait for a kit that nobody wants any more', async () => {
  const answers = new Map<string, (file: ArrayBuffer) => void>();
  const { sounds, decoding } = studio(
    (file) => new Promise((resolve) => void answers.set(file, resolve)),
  );
  const first = sounds.prepare(['rock', 'jazz']);
  const second = sounds.prepare(['house']);
  await vi.runAllTimersAsync();
  answers.get(fileOf('house'))!(arrives());
  await done(second);
  expect(isRecorded(sounds, 'house')).toBe(true);
  // This one took its time. Nobody unpacks it.
  const held = sounds.heldBytes;
  answers.get(fileOf('rock'))!(arrives());
  await done(first);
  expect(answers.has(fileOf('jazz'))).toBe(false);
  expect(sounds.heldBytes).toBe(held);
  expect(decoding.total).toBe(1);
});

it('never unpacks two kits at once, also when the plans change meanwhile', async () => {
  const { sounds, decoding } = studio(arrives);
  const first = sounds.prepare(['rock']);
  await vi.advanceTimersByTimeAsync(20);
  expect(decoding.now).toBe(1);
  await done(Promise.all([first, sounds.prepare(['house'])]));
  expect(decoding.most).toBe(1);
  expect([isRecorded(sounds, 'rock'), isRecorded(sounds, 'house')]).toEqual([false, true]);
});

it('keeps the kit that the next bridge needs too, and drops the other', async () => {
  const { sounds, asked } = studio(arrives);
  await done(sounds.prepare(['rock', 'house']));
  await done(sounds.prepare(['house', 'urban']));
  expect(asked).toEqual([fileOf('rock'), fileOf('house'), fileOf('urban')]);
  expect(isRecorded(sounds, 'house')).toBe(true);
  expect(isRecorded(sounds, 'rock')).toBe(false);
});

it('holds nothing after it has been released, also when a kit arrives then', async () => {
  let arrive = (_: ArrayBuffer) => {};
  const { sounds } = studio((file) =>
    file === fileOf('rock') ? arrives() : new Promise((resolve) => (arrive = resolve)),
  );
  const ready = sounds.prepare(['rock', 'house', 'drumAndBass']);
  await vi.runAllTimersAsync();
  expect(sounds.heldBytes).toBeGreaterThan(0);
  sounds.release();
  expect(sounds.heldBytes).toBe(0);
  arrive(arrives());
  await done(ready);
  expect(sounds.heldBytes).toBe(0);
});

it('makes nothing more once it has been released: no voices, and no cuts of a kit that is still being unpacked', async () => {
  const made = vi.fn();
  vi.stubGlobal(
    'AudioBuffer',
    class extends FakeBuffer {
      constructor(options: AudioBufferOptions) {
        super(options);
        made();
      }
    },
  );
  const { sounds, decoding } = studio(arrives);
  const unpacking = sounds.prepare(['rock']);
  await vi.advanceTimersByTimeAsync(20);
  expect(decoding.now).toBe(1);
  sounds.release();
  await done(unpacking);

  const { sounds: patient } = studio(() => new Promise(() => {}));
  void patient.prepare(['rock']);
  await vi.advanceTimersByTimeAsync(2000);
  patient.release();
  await vi.runAllTimersAsync();
  expect(made).not.toHaveBeenCalled();
});

it('stops in the middle of making voices when it is released', async () => {
  const { sounds } = studio(arrives);
  // Every look at the clock says that it is time for a rest.
  let nowMs = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => (nowMs += 10));
  const ready = sounds.prepare(['drumAndBass']);
  while (!sounds.heldBytes) await vi.advanceTimersByTimeAsync(10);
  sounds.release();
  await done(ready);
  expect(sounds.heldBytes).toBe(0);
  // Undisturbed, it gets to the end.
  await done(sounds.prepare(['drumAndBass']));
  const madeAhead = sounds.heldBytes;
  expect(isRecorded(sounds, 'drumAndBass')).toBe(false);
  expect(sounds.heldBytes).toBe(madeAhead);
});
