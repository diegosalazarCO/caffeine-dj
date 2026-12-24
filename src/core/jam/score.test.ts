import { describe, expect, it } from 'vitest';
import { seededRandom } from '../lib/random.ts';
import { beatOf, frameOf, type Stretch } from './score.ts';

/** Fast from the first beat, slow from bar 16 on, and fast again 12 bars later. */
const tempo: readonly Stretch[] = [
  { beat: 0, frame: 96_001, room: 'fast' },
  { beat: 64, frame: 1_423_105, room: 'slow' },
  { beat: 112, frame: 2_750_209, room: 'fast' },
];

describe('the frame of a beat', () => {
  it('counts in the tempo of its stretch', () => {
    expect(frameOf(tempo, 0)).toBe(96_001);
    expect(frameOf(tempo, 1)).toBe(116_737);
    expect(frameOf(tempo, 63)).toBe(1_402_369);
    expect(frameOf(tempo, 64)).toBe(1_423_105);
    expect(frameOf(tempo, 65)).toBe(1_450_753);
    expect(frameOf(tempo, 113)).toBe(2_770_945);
  });

  it('is where one tempo hands over to the next', () => {
    const until = (index: number) => frameOf(tempo.slice(0, index), tempo[index]!.beat);
    expect(until(1)).toBe(tempo[1]!.frame);
    expect(until(2)).toBe(tempo[2]!.frame);
  });

  it('is counted back before the first stretch', () => {
    expect(frameOf(tempo, -2)).toBe(96_001 - 2 * 20_736);
    expect(beatOf(tempo, 96_001 - 20_736)).toBe(-1);
  });

  it('lies between two beats for half a beat', () => {
    expect(frameOf(tempo, 64.5)).toBe(1_423_105 + 13_824);
    expect(beatOf(tempo, 1_423_105 + 13_824)).toBe(64.5);
  });

  it('is whole and leads back to exactly the same beat, for hours', () => {
    const random = seededRandom(1);
    const night: Stretch[] = [{ beat: 0, frame: 5_761, room: 'slow' }];
    while (night.at(-1)!.beat < 40_000) {
      const { beat: last, room } = night.at(-1)!;
      const beat = last + 4 * (1 + Math.floor(random() * 80));
      night.push({ beat, frame: frameOf(night, beat), room: room === 'slow' ? 'fast' : 'slow' });
    }
    const beats = Array.from({ length: 40_001 }, (_, beat) => beat);
    const wrong = beats.filter((beat) => {
      const frame = frameOf(night, beat);
      return !Number.isInteger(frame) || beatOf(night, frame) !== beat;
    });
    expect(wrong).toEqual([]);
  });

  it('does not exist without a tempo', () => {
    expect(() => frameOf([], 0)).toThrow('without a tempo');
    expect(() => beatOf([], 0)).toThrow('without a tempo');
  });
});
