import { beforeEach, describe, expect, it } from 'vitest';
import { touchOf } from '../touches.ts';
import { fakePack } from './fake-pack.ts';
import { FakePlayer } from './fake-player.ts';
import { LOOP_BEATS, type Layer, type Loop, type PadLayer } from './loops.ts';
import type { Clip, Gesture, Score, Stretch } from './score.ts';

const pack = fakePack();
const loops = (layer: PadLayer): Loop[] =>
  [...pack.loops.values()].filter((loop) => loop.style === 'rock' && loop.layer === layer);
const [drums, otherDrums] = loops('drums');
const [bass] = loops('bass');
const [band] = loops('band');

const BEAT_S = 0.432;
/** The first beat is heard after one second. */
const tempo: readonly Stretch[] = [{ beat: 0, frame: 48_000, room: 'fast' }];
const frame = (beat: number) => 48_000 + beat * 20_736;
const clip = (layer: Layer, { id }: { id: string }, from = 0, to: number | null = null): Clip => ({
  ...{ layer, sound: id, from, to },
  anchor: Math.floor(from / LOOP_BEATS) * LOOP_BEATS,
});
const score = (clips: readonly Clip[], from = 0, gestures: readonly Gesture[] = []): Score => ({
  ...{ from, tempo, clips, gestures },
});
const throwAt = (at: number): Gesture => {
  const { beats, lanes } = touchOf('throw', { beatsPerBar: 4, feel: 'straight' });
  return { at, beats, lanes };
};

let player: FakePlayer;
const load = (...sounds: Loop[]) =>
  Promise.all(sounds.map((sound) => player.load(sound, new ArrayBuffer(4))));
beforeEach(async () => {
  player = new FakePlayer();
  await load(drums!, otherDrums!, bass!, band!);
});

describe('what is heard', () => {
  it('begins with the first beat and goes on until somebody sends another score', () => {
    player.play(score([clip('drums', drums!), clip('bass', bass!, 4, 8)]));
    expect(player.heardAt(frame(0) - 1)).toEqual({});
    expect(player.heardAt(frame(0))).toEqual({ drums: drums!.id });
    expect(player.heardAt(frame(4))).toEqual({ drums: drums!.id, bass: bass!.id });
    expect(player.heardAt(frame(8) - 1)).toEqual({ drums: drums!.id, bass: bass!.id });
    expect(player.heardAt(frame(8))).toEqual({ drums: drums!.id });
    expect(player.heardAt(frame(10_000))).toEqual({ drums: drums!.id });
  });

  it('changes with a new score only from its beat on', () => {
    player.play(score([clip('drums', drums!), clip('bass', bass!, 16)]));
    player.timeS = 1 + 6 * BEAT_S;
    player.play(score([clip('drums', drums!, 0, 12), clip('drums', otherDrums!, 12)], 8));
    expect(player.heardAt(frame(2))).toEqual({ drums: drums!.id });
    expect(player.heardAt(frame(12) - 1)).toEqual({ drums: drums!.id });
    expect(player.heardAt(frame(12))).toEqual({ drums: otherDrums!.id });
    // The bass was planned, and never came.
    expect(player.heardAt(frame(20))).toEqual({ drums: otherDrums!.id });
  });

  it('stops with a score that does not know it any more', () => {
    player.play(score([clip('drums', drums!), clip('band', band!)]));
    player.play(score([clip('band', band!)], 8));
    expect(player.heardAt(frame(8) - 1)).toEqual({ drums: drums!.id, band: band!.id });
    expect(player.heardAt(frame(8))).toEqual({ band: band!.id });
  });

  it('follows the tempo from one room to the other', () => {
    const slow: Stretch = { beat: 32, frame: frame(32), room: 'slow' };
    player.play(score([clip('band', band!)]));
    const next = { ...score([clip('band', band!, 0, 33)], 16), tempo: [...tempo, slow] };
    player.play(next);
    expect(player.heardAt(frame(32) + 27_647)).toEqual({ band: band!.id });
    expect(player.heardAt(frame(32) + 27_648)).toEqual({});
  });

  it('ends at once for a sound that is dropped', () => {
    player.play(score([clip('drums', drums!), clip('band', band!)]));
    player.timeS = 1 + 8 * BEAT_S;
    player.drop(drums!.id);
    expect(player.heardAt(frame(7))).toEqual({ drums: drums!.id, band: band!.id });
    expect(player.heardAt(frame(8))).toEqual({ band: band!.id });
    player.drop('not there at all');
  });
});

describe('a score that a real player could not play', () => {
  it('has a sound that is not loaded', async () => {
    const [riff] = loops('riff');
    const early = score([clip('riff', riff!, 64)]);
    expect(() => player.play(early)).toThrow('is not loaded');
    const loading = load(riff!);
    expect(() => player.play(early)).toThrow('is not loaded');
    await loading;
    player.play(early);
  });

  it('has two sounds in one layer at the same time', () => {
    const both = (to: number | null) => [
      clip('drums', otherDrums!, 8),
      clip('drums', drums!, 0, to),
    ];
    expect(() => player.play(score(both(null)))).toThrow('are both in drums at beat 8');
    expect(() => player.play(score(both(9)))).toThrow('are both in drums at beat 8');
    player.play(score(both(8)));
  });

  it('comes less than 20 ms before it counts', () => {
    player.timeS = 0.981;
    expect(() => player.play(score([clip('drums', drums!)]))).toThrow('too late to carry out');
    player.timeS = 0.98;
    player.play(score([clip('drums', drums!)]));
  });

  it('lets something start in the past', () => {
    player.play(score([clip('drums', drums!, 0, 8)]));
    // The bass never began, the drums have ended, and the loop has another first beat.
    expect(() => player.play(score([clip('bass', bass!, 12)], 16))).toThrow('in the past');
    expect(() => player.play(score([clip('drums', drums!, 0)], 16))).toThrow('in the past');
    const moved = { ...clip('drums', drums!), anchor: -4 };
    expect(() => player.play(score([moved], 4))).toThrow('in the past');
    player.play(score([clip('drums', drums!)], 8));
  });

  it('has a clip that makes no sense', () => {
    const later = { ...clip('drums', drums!, 4), anchor: 8 };
    expect(() => player.play(score([later]))).toThrow('begins before its first beat');
    expect(() => player.play(score([clip('drums', drums!, 4, 4)]))).toThrow('ends before it');
  });

  it('moves the beats that are played already', () => {
    player.play(score([clip('drums', drums!)]));
    const moved = {
      ...score([clip('drums', drums!)], 8),
      tempo: [{ ...tempo[0]!, frame: 48_001 }],
    };
    expect(() => player.play(moved)).toThrow('has moved');
  });
});

describe('a gesture', () => {
  const play = (from: number, ...gestures: Gesture[]) =>
    player.play(score([clip('drums', drums!)], from, gestures));

  const long = { ...throwAt(6), beats: 4 };

  it('stays in every score until it is over, once it has begun', () => {
    play(0, long);
    play(4, long);
    expect(() => play(8)).toThrow('changed after it began');
    expect(() => play(8, throwAt(8))).toThrow('changed after it began');
    expect(() => play(8, { ...long, beats: 3 })).toThrow('changed after it began');
    play(8, long);
    play(10);
    // One that is just over may still be in it.
    play(10, long);
  });

  it('is taken back when a score before it does not have it', () => {
    play(0, long);
    play(4);
    play(8);
    expect(() => play(8, long)).toThrow('in the past');
  });

  it('is not sent before it has to be, or when it should have begun', () => {
    expect(() => play(0, throwAt(8))).toThrow('too early');
    play(0);
    expect(() => play(8, throwAt(7))).toThrow('in the past');
    play(8, throwAt(8), throwAt(15));
  });
});

describe('memory', () => {
  it('holds 115 MB and not one loop more', async () => {
    player = new FakePlayer();
    const stereo = [...pack.loops.values()].filter(
      ({ room, channels }) => room === 'fast' && channels === 2,
    );
    // 21 loops of 5,385,216 bytes are 113.1 MB.
    await load(...stereo.slice(0, 21));
    expect(player.report.bytes).toBe(21 * 5_385_216);
    await expect(load(stereo[21]!)).rejects.toThrow('118.5 MB of decoded loops are too much');
    player.drop(stereo[0]!.id);
    await load(stereo[21]!);
    expect(player.peakBytes).toBe(21 * 5_385_216);
  });

  it('takes no sound twice, no file twice, and no broken file', async () => {
    const [riff] = loops('riff');
    const file = new ArrayBuffer(4);
    await expect(load(drums!)).rejects.toThrow('held already');
    await player.load(riff!, file);
    player.drop(riff!.id);
    await expect(player.load(riff!, file)).rejects.toThrow('empty now');
    const broken = new ArrayBuffer(4);
    player.brokenFiles.add(broken);
    await expect(player.load(riff!, broken)).rejects.toThrow('will not play');
    expect(player.ready).toEqual(new Set([drums, otherDrums, bass, band].map((each) => each!.id)));
  });

  it('is free of a sound that was dropped while it was decoded', async () => {
    const [riff] = loops('riff');
    const loading = load(riff!);
    player.drop(riff!.id);
    await loading;
    expect(player.ready.has(riff!.id)).toBe(false);
  });
});

describe('the end of an evening', () => {
  it('is silent at the frame, and is over 3 s later', async () => {
    player.play(score([clip('drums', drums!), clip('band', band!)]));
    let isGone = false;
    const gone = player.leave(frame(4)).then(() => (isGone = true));
    expect(player.heardAt(frame(4) - 1)).toEqual({ drums: drums!.id, band: band!.id });
    expect(player.heardAt(frame(4))).toEqual({});

    player.timeS = 1 + 4 * BEAT_S + 2.99;
    player.nowFrame();
    await null;
    expect(isGone).toBe(false);
    expect(player.report.bytes).toBeGreaterThan(0);
    expect(() => player.play(score([]))).toThrow('before the last evening is gone');
    await expect(load(loops('riff')[0]!)).rejects.toThrow('before the last evening is gone');

    player.timeS += 0.01;
    player.nowFrame();
    await gone;
    expect(player.report.bytes).toBe(0);
    expect(player.heardAt(frame(3))).toEqual({ drums: drums!.id, band: band!.id });
  });

  it('is followed by one that starts afresh', async () => {
    player.play(score([clip('drums', drums!)]));
    const gone = player.leave(frame(4));
    player.timeS = 60;
    player.nowFrame();
    await gone;
    await load(band!);
    const later = [{ beat: 0, frame: 62 * 48_000, room: 'fast' as const }];
    player.play({ ...score([clip('band', band!)]), tempo: later });
    expect(player.heardAt(frame(3))).toEqual({});
    expect(player.heardAt(62 * 48_000)).toEqual({ band: band!.id });
  });
});

it('shares the clock of a mixer', () => {
  const mixer = { timeS: 0, nowS: () => mixer.timeS };
  player = new FakePlayer(mixer);
  for (const [atS, from] of [
    [0, 0],
    [0.5, 4],
    [3.25, 8],
    [4, 12],
  ] as const) {
    mixer.timeS = atS;
    player.play(score([], from));
  }
  expect(player.nowFrame()).toBe(192_000);
  expect(player.report).toEqual({ late: 0, bytes: 0 });
  expect(player.scores).toHaveLength(4);
});
