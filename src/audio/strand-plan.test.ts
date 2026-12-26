import { describe, expect, it } from 'vitest';
import { DRUM_BEATS, ROOMS, type Layer, type Sound } from '../core/jam/loops.ts';
import { frameOf, type Beat, type Clip, type Score, type Stretch } from '../core/jam/score.ts';
import { EDGE_FRAMES, strandsOf } from './strand-plan.ts';

const BEAT = ROOMS.fast.beatFrames;
const TEMPO: readonly Stretch[] = [{ beat: 0, frame: 1000, room: 'fast' }];
const SOUNDS: Readonly<Record<string, Sound>> = {
  loop: { id: 'loop', room: 'fast', beats: 32, lead: 4800, tail: 4800, channels: 2, once: false },
  beat: {
    ...{ id: 'beat', room: 'fast', beats: DRUM_BEATS, lead: 4800, tail: 4800, channels: 2 },
    once: false,
  },
  // A pickup of a beat, and an ending of two.
  sung: {
    ...{ id: 'sung', room: 'fast', beats: 32, channels: 1, once: true },
    ...{ lead: 4800 + BEAT, tail: 4800 + 2 * BEAT },
  },
  // It is heard a quarter of a second before its line, and rings on for as long.
  short: {
    ...{ id: 'short', room: 'fast', beats: 32, channels: 1, once: true },
    ...{ lead: 4800 + 12_000, tail: 4800 + 12_000 },
  },
  other: {
    id: 'other',
    room: 'fast',
    beats: 32,
    lead: 4800 + BEAT,
    tail: 4800,
    channels: 1,
    once: true,
  },
};
const clip = (layer: Layer, sound: string, from: Beat, to: Beat | null, anchor = from): Clip => ({
  ...{ layer, sound, from, to, anchor },
});
const plan = (clips: readonly Clip[], more: Partial<Score> = {}) =>
  strandsOf({ from: 0, tempo: TEMPO, gestures: [], clips, ...more }, (id) => SOUNDS[id]);
const at = (beat: Beat) => frameOf(TEMPO, beat);

describe('strandsOf', () => {
  it('starts a loop one edge early, at the place of the file where the line will be', () => {
    const [joins] = plan([clip('bass', 'loop', 40, 56, 4)]);
    expect(joins).toMatchObject({
      ...{ lineFrame: at(40), readFrame: 4800 + 4 * BEAT, earlyFrames: EDGE_FRAMES.bass },
      ...{ loop: [4800, 4800 + 32 * BEAT], endFrame: at(56) },
    });
    expect(plan([clip('kick', 'beat', 0, null)])[0]!.endFrame).toBe(Infinity);
  });

  it('lets drums of 4 bars join in their own bar, beside a bass of 8', () => {
    // Both have their first beat on 0, and beat 24 is bar 7 of the bass and bar 3 of the kick.
    const [kick, bass] = plan([
      clip('kick', 'beat', 24, null, 0),
      clip('bass', 'loop', 24, null, 0),
    ]);
    expect(kick).toMatchObject({
      ...{ lineFrame: at(24), readFrame: 4800 + 8 * BEAT, loop: [4800, 4800 + 16 * BEAT] },
      earlyFrames: EDGE_FRAMES.kick,
    });
    expect(bass).toMatchObject({ lineFrame: at(24), readFrame: 4800 + 24 * BEAT });
  });

  it('starts each pass of a voice for itself, with its pickup, and lets the last one end', () => {
    const [first, second, ...rest] = plan([clip('voice', 'sung', 0, 64)]);
    expect(rest).toEqual([]);
    expect(first).toMatchObject({ lineFrame: at(0), readFrame: 4800 + BEAT, loop: null });
    expect(first!.earlyFrames).toBe(4800 + BEAT);
    // The next pickup is heard a beat before its line.
    expect(second!.heardFrame).toBe(at(31));
    expect(second!.endFrame).toBe(at(64) + 4800 + 2 * BEAT);
  });

  it('lets a voice say its last word while its next round begins, but not a whole line', () => {
    const [word, next] = plan([clip('voice', 'short', 0, 64)]);
    expect(next!.heardFrame).toBe(at(32) - 12_000);
    expect(word!.endFrame).toBe(at(32) + 4800 + 12_000);
    // Three beats of both at once are no last word.
    const [line] = plan([clip('voice', 'sung', 0, 64)]);
    expect(line!.endFrame).toBe(at(31) + EDGE_FRAMES.voice);
    // Nor is there a last word where it is cut short and begins again.
    const [cut] = plan([clip('voice', 'short', 0, 16), clip('voice', 'short', 16, 48)]);
    expect(cut!.endFrame).toBe(at(16) - 12_000 + EDGE_FRAMES.voice);
  });

  it('ends a voice where the pickup of another one begins', () => {
    const [first, other] = plan([clip('voice', 'sung', 0, 32), clip('voice', 'sung', 40, 72)]);
    expect(first!.endFrame).toBe(at(32) + 4800 + 2 * BEAT);
    const [cut] = plan([clip('voice', 'sung', 0, 32), clip('voice', 'other', 32, 64)]);
    expect(cut!.endFrame).toBe(at(31) + EDGE_FRAMES.voice);
    expect(other!.heardFrame).toBe(at(39));
  });

  it('ends a riff where the pickup of the next voice begins', () => {
    const [riff, voice] = plan([clip('riff', 'loop', 0, 32), clip('voice', 'sung', 32, 64)]);
    expect(voice!.heardFrame).toBe(at(31));
    expect(riff!.endFrame).toBe(at(31) + EDGE_FRAMES.voice);
    // One that is over by then has room enough.
    const over = plan([clip('riff', 'loop', 0, 28), clip('voice', 'sung', 32, 64)]);
    expect(over[0]!.endFrame).toBe(at(28));
  });

  it('lets a voice say its last word over a riff', () => {
    const strands = plan([clip('riff', 'loop', 32, null), clip('voice', 'sung', 0, 32)]);
    expect(strands.map(({ layer, endFrame }) => [layer, endFrame])).toEqual([
      ['riff', Infinity],
      ['voice', at(32) + 4800 + 2 * BEAT],
    ]);
  });

  it('keeps a riff that the score wants together with a voice', () => {
    // The voice has a second pass, and a pickup before it.
    const [riff] = plan([clip('riff', 'loop', 0, 48), clip('voice', 'sung', 0, 64)]);
    expect(riff!.endFrame).toBe(at(48));
  });

  it('cuts the ending of a voice that has to leave earlier', () => {
    expect(plan([clip('voice', 'sung', 0, 20)])).toMatchObject([{ endFrame: at(20) }]);
  });

  it('comes in at the line of the score, in the middle of a pass, without its pickup', () => {
    const [joins] = plan([clip('voice', 'sung', 0, 32)], { from: 10 });
    expect(joins).toMatchObject({ lineFrame: at(10), readFrame: 4800 + BEAT + 10 * BEAT });
    expect(joins!.earlyFrames).toBe(EDGE_FRAMES.voice);
  });

  it('gives a pass the same name from score to score, wherever the score begins', () => {
    const clips = [clip('voice', 'sung', 0, null), clip('riff', 'loop', 4, null)];
    const names = (from: Beat) => plan(clips, { from }).map(({ name }) => name);
    expect(names(10)).toEqual(
      expect.arrayContaining(names(0).filter((name) => !name.endsWith(' 64'))),
    );
    expect(new Set(names(0)).size).toBe(names(0).length);
  });

  it('leaves out what is over, and what is not there', () => {
    const clips = [clip('band', 'loop', 0, 8), clip('riff', 'lost', 8, null)];
    expect(plan(clips, { from: 8 })).toEqual([]);
  });
});
