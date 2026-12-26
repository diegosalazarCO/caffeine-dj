import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  bytesOf,
  ROOMS,
  SAMPLE_RATE,
  type Layer,
  type RoomId,
  type Sound,
} from '../core/jam/loops.ts';
import { frameOf, type Clip, type Gesture, type Score } from '../core/jam/score.ts';
import type { Engine } from './engine.ts';
import { LoopRig } from './loop-rig.ts';

/** Every sound that was ever started, and every strip that was ever made. */
const { sources, strips, clock } = vi.hoisted(() => ({
  sources: [] as {
    loopStart?: number;
    loopEnd?: number;
    startS: number;
    offsetS: number;
    stopS: number;
  }[],
  strips: [] as {
    isConnected: boolean;
    followed: number;
    moves: [number, number][];
    echoesS: (number | undefined)[];
  }[],
  clock: { arrive: () => {} },
}));

vi.mock('./deck-strip.ts', () => ({
  DeckStrip: class {
    isConnected = false;
    followed = 0;
    readonly input = { context: {} };
    readonly output = {
      connect: () => void (this.isConnected = true),
      disconnect: () => void (this.isConnected = false),
    };
    constructor() {
      strips.push(this);
    }
    reset() {}
    /** From when to when, without what was taken back. */
    moves: [number, number][] = [];
    /** Of each of these moves. */
    echoesS: (number | undefined)[] = [];
    follow(_: unknown, beatTimesS: readonly number[], echoS?: number) {
      this.followed++;
      const move: [number, number] = [beatTimesS[0]!, beatTimesS.at(-1)!];
      this.moves.push(move);
      this.echoesS.push(echoS);
      return () => {
        if (this.moves.at(-1) !== move) throw new Error('a strip only takes back the last one');
        this.moves.pop();
        this.echoesS.pop();
      };
    }
  },
}));
vi.mock('./clock.ts', () => ({
  clockReaches: () => new Promise<void>((resolve) => (clock.arrive = resolve)),
}));
vi.mock('./decode.ts', () => ({
  decode: async (_: unknown, file: ArrayBuffer) => {
    if (!file.byteLength) throw new Error('This file will not play');
    const side = new Float32Array(file.byteLength / 4);
    return { length: side.length, numberOfChannels: 1, getChannelData: () => side };
  },
}));

const param = {
  setValueAtTime() {},
  linearRampToValueAtTime() {},
  cancelScheduledValues() {},
};
vi.stubGlobal(
  'AudioBufferSourceNode',
  class {
    startS = 0;
    offsetS = 0;
    stopS = Infinity;
    constructor(_: unknown, options: object) {
      Object.assign(this, options);
      sources.push(this);
    }
    connect = <T>(to: T) => to;
    start(startS: number, offsetS: number) {
      Object.assign(this, { startS, offsetS });
    }
    stop(stopS: number) {
      this.stopS = stopS;
    }
  },
);
vi.stubGlobal(
  'GainNode',
  class {
    gain = param;
    connect = <T>(to: T) => to;
  },
);

const BEAT = ROOMS.fast.beatFrames;
const loop = (id: string): Sound => ({
  ...{ id, room: 'fast', beats: 8, lead: 4800, tail: 4800, channels: 1, once: false },
});
const fileOf = (sound: Sound) => new ArrayBuffer(bytesOf(sound));
const clip = (layer: Layer, sound: string, from = 0): Clip => ({
  ...{ layer, sound, from, to: null, anchor: from },
});
const score = (clips: readonly Clip[], from = 0, gestures: readonly Gesture[] = []): Score => ({
  ...{ from, clips, gestures, tempo: [{ beat: 0, frame: SAMPLE_RATE, room: 'fast' }] },
});

const setBeat = vi.fn();
function openRig() {
  const ctx = { currentTime: 0 };
  const engine = { drummer: { output: {} }, rack: { pad: { setBeat } } } as unknown as Engine;
  const rig = new LoopRig(ctx as BaseAudioContext, async () => engine);
  const at = (beat: number) => void (ctx.currentTime = 1 + (beat * BEAT) / SAMPLE_RATE);
  return { rig, at };
}

beforeEach(() => {
  sources.length = strips.length = 0;
  setBeat.mockClear();
});

it('starts a loop a hair after its frame and goes round in whole frames', async () => {
  const { rig } = openRig();
  await rig.load(loop('a'), fileOf(loop('a')));
  rig.play(score([clip('band', 'a')]));
  const [source] = sources;
  expect(source!.startS * SAMPLE_RATE).toBeCloseTo(SAMPLE_RATE - 240 + 1 / 4096, 6);
  expect(source!.offsetS * SAMPLE_RATE).toBe(4800 - 240);
  expect(source!.loopStart! * SAMPLE_RATE).toBe(4800);
  expect(source!.loopEnd! * SAMPLE_RATE).toBe(4800 + 8 * BEAT);
});

it('schedules nothing for a score that it has already, whatever its line', async () => {
  const { rig, at } = openRig();
  await rig.load(loop('a'), fileOf(loop('a')));
  const clips = [clip('band', 'a'), clip('kick', 'a', 8)];
  const gestures = [{ at: 2, beats: 4, lanes: { hpf: [[0, 200, 'linear']] } }] as const;
  rig.play(score(clips, 0, gestures));
  const followed = strips[0]!.followed;
  rig.play(score(clips, 0, gestures));
  at(3);
  rig.play(score(clips, 4, gestures));
  expect(sources).toHaveLength(2);
  expect(strips[0]!.followed).toBe(followed);
  expect(setBeat).toHaveBeenCalledOnce();
  expect(rig.report.late).toBe(0);
});

it('leaves a gesture alone that is over when the next score begins, however late that was sent', async () => {
  const { rig, at } = openRig();
  await rig.load(loop('a'), fileOf(loop('a')));
  const lanes = { hpf: [[0, 200, 'linear']] } as const;
  const clips = [clip('band', 'a')];
  rig.play(score(clips, 0, [{ at: 7, beats: 1, lanes }]));
  at(6.85);
  rig.play(score(clips, 8));
  // The first one opens the fader.
  expect(strips[0]!.moves).toHaveLength(2);
});

it('takes back a gesture right on the line of the next score', async () => {
  const { rig, at } = openRig();
  await rig.load(loop('a'), fileOf(loop('a')));
  const lanes = { hpf: [[0, 200, 'linear']] } as const;
  const clips = [clip('band', 'a')];
  for (let beat = 4; beat < 24; beat++) {
    rig.play(score(clips, beat - 1, [{ at: beat, beats: 1, lanes }]));
    expect(strips[0]!.moves).toHaveLength(2);
    at(beat - 1);
    rig.play(score(clips, beat));
    expect(strips[0]!.moves).toHaveLength(1);
  }
});

it('takes back what has not begun, and puts it in order again', async () => {
  const { rig, at } = openRig();
  await rig.load(loop('a'), fileOf(loop('a')));
  const lanes = { hpf: [[0, 200, 'linear']] } as const;
  const gesture = (beat: number, beats: number): Gesture => ({ at: beat, beats, lanes });
  const play = (from: number, ...gestures: Gesture[]) => {
    rig.play(score([clip('band', 'a')], from, gestures));
    const beatOf = (atS: number) => Math.round(((atS - 1) * SAMPLE_RATE) / BEAT);
    // The first one opens the fader.
    return strips[0]!.moves.slice(1).map((move) => move.map(beatOf));
  };
  expect(play(0, gesture(2, 4), gesture(7, 1))).toEqual([
    [2, 6],
    [7, 8],
  ]);
  expect(play(0, gesture(7, 1))).toEqual([[7, 8]]);
  // One that comes in between has to be told first.
  expect(play(0, gesture(7, 1), gesture(2, 4))).toEqual([
    [2, 6],
    [7, 8],
  ]);
  at(3);
  // The first one plays, so it stays whatever the score says.
  expect(play(4)).toEqual([[2, 6]]);
  expect(play(4, gesture(2, 4), gesture(7, 1))).toEqual([
    [2, 6],
    [7, 8],
  ]);
  void rig.leave(SAMPLE_RATE + 7 * BEAT);
  expect(strips[0]!.moves).toHaveLength(3);
});

it('ends a riff that the new score leaves out where the pickup of its voice begins', async () => {
  const { rig, at } = openRig();
  const sung: Sound = { ...loop('sung'), once: true, lead: 4800 + 2 * BEAT };
  await Promise.all([loop('a'), sung].map((sound) => rig.load(sound, fileOf(sound))));
  rig.play(score([clip('riff', 'a')]));
  at(5);
  rig.play(score([clip('voice', 'sung', 8)], 8));
  // It is heard from beat 6 on, and takes 30 ms to come in.
  expect(sources[0]!.stopS * SAMPLE_RATE - SAMPLE_RATE).toBeCloseTo(6 * BEAT + 1440, 2);
});

it.each([
  ['sung', 'lets a voice say its last word also when its next round is told later', 9600 + 4800],
  ['other', 'ends a voice where the pickup of another one begins that is told later', 1440 - 9600],
])('%s: %s', async (next, _, endFrame) => {
  const { rig, at } = openRig();
  const edges = { once: true, lead: 4800 + 9600, tail: 4800 + 9600 };
  const sounds = ['sung', 'other'].map((id) => ({ ...loop(id), ...edges }));
  await Promise.all(sounds.map((sound) => rig.load(sound, fileOf(sound))));
  rig.play(score([{ ...clip('voice', 'sung'), to: 8 }]));
  at(7);
  rig.play(score([{ ...clip('voice', next, 8), to: 16 }], 8));
  expect(sources[0]!.stopS * SAMPLE_RATE - SAMPLE_RATE - 8 * BEAT).toBeCloseTo(endFrame, 2);
});

it('goes by the end that a voice has now, and not by the one that was planned first', async () => {
  const { rig, at } = openRig();
  const sung = { ...loop('sung'), once: true, lead: 4800 + 2 * BEAT, tail: 4800 + 2 * BEAT };
  await rig.load(sung, fileOf(sung));
  const first = clip('voice', 'sung');
  // It is told to stop early, then to finish, and then to sing once more.
  rig.play(score([{ ...first, to: 6 }]));
  at(1);
  rig.play(score([{ ...first, to: 8 }]));
  at(4);
  rig.play(score([{ ...clip('voice', 'sung', 8), to: 16 }], 8));
  expect(sources[0]!.stopS * SAMPLE_RATE - SAMPLE_RATE).toBeCloseTo(6 * BEAT + 1440, 2);
});

it('counts once what is not there or comes too late, and plays it as soon as it can', async () => {
  const { rig, at } = openRig();
  await rig.load(loop('a'), fileOf(loop('a')));
  const clips = [clip('kick', 'a'), clip('band', 'b')];
  rig.play(score(clips));
  rig.play(score(clips));
  expect(rig.report.late).toBe(1);
  await rig.load(loop('b'), fileOf(loop('b')));
  at(2.5);
  rig.play(score(clips, 3));
  expect(sources).toHaveLength(2);
  // Its line is beat 3, so it is there in time.
  expect(rig.report.late).toBe(1);
  at(4.1);
  rig.play(score([...clips, clip('riff', 'a', 4)], 4));
  expect(rig.report.late).toBe(2);
  // 20 ms from now, and as far into the file as it would be by then.
  const riff = sources[2]!;
  const inBeats = (frames: number) => frames / BEAT;
  expect(inBeats(riff.startS * SAMPLE_RATE - SAMPLE_RATE)).toBeCloseTo(4.1 + 960 / BEAT, 3);
  expect(inBeats(riff.offsetS * SAMPLE_RATE - 4800)).toBeCloseTo(0.1 + 960 / BEAT, 3);
});

it('decodes a sound once, however often it is asked for', async () => {
  const { rig } = openRig();
  const first = rig.load(loop('a'), fileOf(loop('a')));
  expect(rig.load(loop('a'), new ArrayBuffer(0))).toBe(first);
  await first;
  expect(rig.report.bytes).toBe(bytesOf(loop('a')));
});

it('holds nothing of a file that will not play, and takes another one', async () => {
  const { rig } = openRig();
  const short = new ArrayBuffer(4 * (4800 + 8 * BEAT - 1));
  await expect(rig.load(loop('a'), new ArrayBuffer(0))).rejects.toThrow('will not play');
  await expect(rig.load(loop('a'), short)).rejects.toThrow('too short');
  expect(rig.report.bytes).toBe(0);
  await rig.load(loop('a'), fileOf(loop('a')));
  expect(rig.report.bytes).toBe(bytesOf(loop('a')));
});

it('keeps the second load of a sound that was dropped during the first', async () => {
  const { rig } = openRig();
  const first = rig.load(loop('a'), new ArrayBuffer(0));
  rig.drop('a');
  const second = rig.load(loop('a'), fileOf(loop('a')));
  await expect(first).rejects.toThrow('will not play');
  await second;
  rig.play(score([clip('band', 'a')]));
  expect(sources).toHaveLength(1);
  expect(rig.report.late).toBe(0);
});

it('lets the next evening begin while the last one still rings', async () => {
  const { rig, at } = openRig();
  await rig.load(loop('a'), fileOf(loop('a')));
  rig.play(score([clip('band', 'a')]));
  at(7);
  const left = rig.leave(SAMPLE_RATE + 8 * BEAT);
  // Decoded sounds are held until nothing of them is heard.
  expect(rig.report.bytes).toBe(bytesOf(loop('a')));
  await rig.load(loop('b'), fileOf(loop('b')));
  rig.play(score([clip('band', 'a', 9), clip('kick', 'b', 9)], 9));
  // The new evening has nothing of the old one.
  expect(rig.report).toMatchObject({ late: 1 });
  expect(sources).toHaveLength(2);
  expect(strips.map(({ isConnected }) => isConnected)).toEqual([true, true]);
  clock.arrive();
  await left;
  expect(strips.map(({ isConnected }) => isConnected)).toEqual([false, true]);
  expect(rig.report.bytes).toBe(bytesOf(loop('b')));
});

it('has nothing to say goodbye to before the first score', async () => {
  const { rig } = openRig();
  await rig.leave(0);
  rig.play(score([clip('band', 'a')]));
  expect(rig.report.late).toBe(1);
  expect(strips).toEqual([]);
});

it('tells the echo each tempo once, and again where a change comes earlier or not at all', async () => {
  const { rig, at } = openRig();
  await rig.load(loop('a'), fileOf(loop('a')));
  const first = { beat: 0, frame: SAMPLE_RATE, room: 'fast' } as const;
  const change = (beat: number) =>
    ({ beat, frame: SAMPLE_RATE + beat * BEAT, room: 'slow' }) as const;
  const play = (from: number, tempo: Score['tempo']) => {
    setBeat.mockClear();
    rig.play({ ...score([clip('band', 'a')], from), tempo });
    return setBeat.mock.calls.map(([beatS, atS]) => [
      beatS === BEAT / SAMPLE_RATE ? 'fast' : 'slow',
      Math.round((atS * SAMPLE_RATE - SAMPLE_RATE) / BEAT),
    ]);
  };
  const [fast, slow] = ['fast', 'slow'];
  expect(play(0, [first])).toEqual([[fast, 0]]);
  at(2);
  // However far ahead it is: no other score may follow.
  expect(play(3, [first, change(20)])).toEqual([[slow, 20]]);
  expect(play(3, [first, change(20)])).toEqual([]);
  // Earlier: what was told for later is taken back with it, so that is told again.
  expect(play(3, [first, change(6)])).toEqual([
    [slow, 6],
    [slow, 20],
  ]);
  expect(play(3, [first])).toEqual([
    [fast, 6],
    [fast, 20],
  ]);
});

it('lets the pad echo after a beat of whatever room plays', async () => {
  for (const [room, beatS] of [
    ['slow', 0.576],
    ['fast', 0.432],
    ['dembow', 0.64],
    ['house', 0.48],
  ] as const) {
    const { rig } = openRig();
    await rig.load(loop('a'), fileOf(loop('a')));
    const tempo = [{ beat: 0, frame: SAMPLE_RATE, room }];
    rig.play({ ...score([clip('band', 'a')]), tempo });
    expect(setBeat).toHaveBeenLastCalledWith(beatS, 1);
  }
});

describe('the echo of the strip', () => {
  const throwAt = (beat: number): Gesture => ({
    ...{ at: beat, beats: 1 },
    lanes: { echoFb: [[0, 0.45, 'step']] },
  });
  /** 32 beats in this room, and then the other one. */
  const change = (from: RoomId, to: RoomId): Score['tempo'] => {
    const first = { beat: 0, frame: SAMPLE_RATE, room: from };
    return [first, { beat: 32, frame: frameOf([first], 32), room: to }];
  };
  const play = async (tempo: Score['tempo'], gestures: readonly Gesture[]) => {
    const { rig } = openRig();
    await rig.load(loop('a'), fileOf(loop('a')));
    rig.play({ ...score([clip('band', 'a')], 0, gestures), tempo });
    const { moves, echoesS } = strips.at(-1)!;
    // The first one opens the fader.
    const told = () => moves.slice(1).map(([fromS], i) => [fromS, echoesS[i + 1]]);
    return { rig, told, secondsAt: (beat: number) => frameOf(tempo, beat) / SAMPLE_RATE };
  };

  it('is that of the room in which each gesture begins', async () => {
    const { told, secondsAt } = await play(change('dembow', 'house'), [throwAt(31), throwAt(35)]);
    expect(told()).toEqual([
      [secondsAt(31), 0.48],
      [secondsAt(35), 0.48],
    ]);
    const other = await play(change('slow', 'fast'), [throwAt(31)]);
    expect(other.told()).toEqual([[other.secondsAt(31), 0.432]]);
  });

  it('is gone on the first beat of a room that has another one', async () => {
    const { told, secondsAt } = await play(change('house', 'fast'), [throwAt(31), throwAt(35)]);
    expect(told()).toEqual([
      [secondsAt(31), 0.48],
      [secondsAt(32) - 0.03, 0.48],
      [secondsAt(35), 0.432],
    ]);
  });

  it('stays when the other room does not come after all', async () => {
    const tempo = change('house', 'fast');
    const { rig, told, secondsAt } = await play(tempo, [throwAt(31)]);
    rig.play({ ...score([clip('band', 'a')], 4, [throwAt(31)]), tempo: tempo.slice(0, 1) });
    expect(told()).toEqual([[secondsAt(31), 0.48]]);
  });

  it('is that of the last line at the end, also right where the room changes', async () => {
    for (const [beat, echoS] of [
      [20, 0.48],
      [32, 0.432],
      [40, 0.432],
    ] as const) {
      const { rig, told, secondsAt } = await play(change('house', 'fast'), [throwAt(44)]);
      void rig.leave(frameOf(change('house', 'fast'), beat));
      expect(told().at(-1)).toEqual([secondsAt(beat), echoS]);
      // What would hide the band in the echo is taken back.
      expect(told()).toHaveLength(beat > 32 ? 2 : 1);
    }
  });
});
