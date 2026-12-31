// The analyser on made-up songs that a machine plays: every beat, bar and chord of them is known.
import { describe, expect, it } from 'vitest';
import { analyseMusic, ANALYSIS_RATE } from './analysis.ts';
import { steadyBeats, type Style } from './analysis/fake-songs.ts';
import { analyse, errorsS, type StyleName } from './analysis/heard-songs.ts';
import { hasClearBeat, type BeatGrid } from './track.ts';

/** Whole bars from a true bar line to the first downbeat found. */
function barsAway(grid: BeatGrid, firstS: number, bpm: number): number {
  return ((grid.firstDownbeatS - firstS) * bpm) / 60 / grid.beatsPerBar;
}

describe('music made by a machine', () => {
  it.each<[StyleName, number]>([
    ['hipHop', 87],
    ['reggaeton', 95],
    ['house', 124],
    ['trap', 140],
    ['drumAndBass', 174],
  ])('finds the tempo, the beat and the bar of %s at %i BPM', (style, bpm) => {
    const beatsS = steadyBeats(bpm, Math.round(bpm / 6), { from: 0.8 });
    const facts = analyse(style, beatsS);
    const { grid } = facts;
    const times = grid.bpm / bpm;
    expect([0.5, 1, 2].some((octave) => Math.abs(times - octave) * bpm < 0.02)).toBe(true);
    expect(Math.max(...errorsS(facts, beatsS))).toBeLessThan(0.005);
    if (times === 1) expect(barsAway(grid, 0.8, bpm) % 1).toBeCloseTo(0, 2);
    expect(grid).toMatchObject({ beatsPerBar: 4, feel: 'straight' });
    expect(grid.beatsS).toBeUndefined();
    expect(hasClearBeat(facts)).toBe(true);
  });

  it('keeps a tempo that is not a whole number', () => {
    const { grid } = analyse('house', steadyBeats(121.37, 24));
    expect(Math.abs(grid.bpm - 121.37)).toBeLessThan(0.02);
  });

  it('counts a waltz in three', () => {
    const beatsS = steadyBeats(132, 32, { beatsPerBar: 3 });
    const { grid } = analyse('waltz', beatsS);
    expect(grid.beatsPerBar).toBe(3);
    expect(Math.abs(barsAway(grid, 0.5, 132) % 1)).toBeCloseTo(0, 2);
  });

  it.each<[StyleName, number]>([
    ['sixEight', 64],
    ['shuffle', 112],
  ])('hears that the beats of %s are split in three', (style, bpm) => {
    const { grid } = analyse(style, steadyBeats(bpm, 16));
    expect(Math.abs(grid.bpm - bpm)).toBeLessThan(0.02);
    expect(grid).toMatchObject({ beatsPerBar: 4, feel: 'triplet' });
  });

  // Six even notes to a bar can be heard as three beats or, at two thirds of the tempo, as two.
  it('is not fooled by fast rock in three', () => {
    const notes = [0, 0.5, 1, 1.5, 2, 2.5];
    const drums = { kick: [0], snare: [2], hat: notes };
    const style: Style = { beatsPerBar: 3, drums, bass: notes, keys: notes };
    const { grid } = analyse('waltz', steadyBeats(184, 72, { beatsPerBar: 3 }), { style });
    expect([92, 184]).toContain(grid.bpm);
    expect(grid.beatsPerBar).toBe(3);
  });

  it('starts counting in the quiet intro, before the drums', () => {
    const beatsS = steadyBeats(120, 24, { from: 1.1 });
    const sections = [{ bars: 8, drums: false, bass: false }, { bars: 16 }];
    const { grid } = analyse('pop', beatsS, { sections });
    expect(grid.firstDownbeatS).toBeCloseTo(1.1, 2);
  });

  it('is not fooled by notes before the first bar', () => {
    const beatsS = steadyBeats(110, 20, { from: 2 });
    const { grid } = analyse('rock', beatsS, { pickupBeats: 1 });
    expect(barsAway(grid, 2, 110) % 1).toBeCloseTo(0, 2);
  });

  it('takes the first beat for the one when nothing else tells', () => {
    const clicks = new Float32Array(30 * ANALYSIS_RATE);
    for (let atS = 0.25; atS < 29; atS += 0.5) clicks[Math.round(atS * ANALYSIS_RATE)] = 0.8;
    const { grid } = analyseMusic(clicks);
    expect(grid.bpm).toBe(120);
    expect(Math.abs(grid.firstDownbeatS - 0.25)).toBeLessThan(0.005);
  });

  it('keeps the grid through a break without drums', () => {
    const beatsS = steadyBeats(128, 32);
    const sections = [{ bars: 12 }, { bars: 8, drums: false, gain: 0.5 }, { bars: 12 }];
    const facts = analyse('house', beatsS, { sections });
    expect(facts.grid.bpm).toBe(128);
    expect(Math.max(...errorsS(facts, beatsS))).toBeLessThan(0.005);
  });

  it.each([0.04, 0.2])('stays on the beat after an edit took out %d s', (cutS) => {
    const cutAt = 24 * 4;
    const beatsS = steadyBeats(124, 56).map((atS, i) => (i < cutAt ? atS : atS - cutS));
    const facts = analyse('house', beatsS);
    expect(facts.grid.byMachine).toBe(true);
    const farFromCut = errorsS(facts, beatsS).filter((_, i) => Math.abs(i - cutAt) > 8);
    expect(Math.max(...farFromCut)).toBeLessThan(0.005);
    expect(hasClearBeat(facts)).toBe(true);
  });

  it('keeps the first bar of a song that starts at once and has an edit', () => {
    const beatsS = steadyBeats(124, 56, { from: 0 }).map((atS, i) =>
      i < 24 * 4 ? atS : atS - 0.2,
    );
    const { grid } = analyse('house', beatsS);
    expect(grid.byMachine).toBe(true);
    expect(grid.firstDownbeatS).toBeCloseTo(0, 2);
  });
});
