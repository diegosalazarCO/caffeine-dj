import { describe, expect, it } from 'vitest';
import { analyseMusic, ANALYSIS_RATE, type MusicFacts } from './analysis.ts';
import {
  renderSong,
  renderSpeech,
  steadyBeats,
  STYLES,
  type FakeSong,
  type Style,
} from './analysis/fake-songs.ts';
import { playedTrack } from './fake-tracks.ts';
import { seededRandom } from './lib/random.ts';
import { sourceAtBeat } from './grid.ts';
import { quantile } from './lib/stats.ts';
import { hasClearBeat, type BeatGrid } from './track.ts';

type StyleName = keyof typeof STYLES;

function analyse(style: StyleName, beatsS: readonly number[], song: Partial<FakeSong> = {}) {
  const { beatsPerBar = 4 }: Style = STYLES[style];
  const sections = [{ bars: (beatsS.length - 1) / beatsPerBar }];
  return analyseMusic(
    renderSong({ style: STYLES[style], beatsS, sections, tonic: 9, minor: true, ...song }),
  );
}

/** Seconds from every found beat to the nearest true one. */
function errorsS({ grid, musicEndS }: MusicFacts, beatsS: readonly number[]): number[] {
  const errors: number[] = [];
  for (let beat = 0, near = 0; sourceAtBeat(grid, beat) < musicEndS - 1; beat++) {
    const atS = sourceAtBeat(grid, beat);
    if (atS < beatsS[0]! - 0.1) continue;
    while (Math.abs(beatsS[near + 1]! - atS) < Math.abs(beatsS[near]! - atS)) near++;
    errors.push(Math.abs(atS - beatsS[near]!));
  }
  return errors;
}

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

describe('music played by people', () => {
  it.each<[StyleName, number, number]>([
    ['rock', 118, 0.02],
    ['swing', 140, 0.01],
    ['ballad', 77, 0.015],
    ['guitarAndVoice', 96, 0.01],
  ])('maps every beat of %s at about %i BPM', (style, bpm, wander) => {
    const drummer = { wander, looseS: 0.005, bars: Math.round(bpm / 5), firstDownbeatS: 0.9 };
    const beatsS = playedTrack(bpm, seededRandom(bpm), drummer).grid.beatsS!;
    const facts = analyse(style, beatsS);
    const map = facts.grid.beatsS!;
    expect(map[0]).toBe(facts.grid.firstDownbeatS);
    expect(map.every((atS, i) => i === 0 || atS > map[i - 1]!)).toBe(true);
    expect(map.every((atS) => Math.abs(atS * 1000 - Math.round(atS * 1000)) < 1e-6)).toBe(true);
    expect(facts.musicEndS - map.at(-1)!).toBeLessThan(1);
    expect(map.at(-1)).toBeLessThanOrEqual(facts.musicEndS);
    const averageBpm = (60 * (map.length - 1)) / (map.at(-1)! - map[0]!);
    expect(facts.grid.bpm).toBeCloseTo(averageBpm, 9);
    const errors = errorsS(facts, beatsS);
    expect(quantile(errors, 0.5)).toBeLessThan(0.008);
    expect(quantile(errors, 0.9)).toBeLessThan(0.025);
    expect(hasClearBeat(facts)).toBe(true);
  });

  it('hears the click behind a drummer who plays around it', () => {
    const clickS = steadyBeats(118, 48);
    const random = seededRandom(1);
    let lateS = 0;
    const playedS = clickS.map((atS) => {
      lateS = 0.85 * lateS + 0.006 * (2 * random() - 1);
      return atS + lateS;
    });
    const facts = analyse('rock', playedS, { looseS: 0.01 });
    expect(facts.grid).toMatchObject({ bpm: 118 });
    expect(facts.grid.beatsS).toBeUndefined();
    expect(Math.max(...errorsS(facts, clickS))).toBeLessThan(0.012);
  });

  it('doubts a map that slides by half a beat in a break', () => {
    const wandering = playedTrack(120, seededRandom(3), { wander: 0.015, bars: 48 }).grid.beatsS!;
    const sections = [{ bars: 16 }, { bars: 8, drums: false, bass: false }, { bars: 24 }];
    const confidenceWith = (keys: readonly number[]) => {
      const style: Style = { drums: STYLES.rock.drums, bass: [0, 1, 2, 3], keys };
      return analyse('rock', wandering, { style, sections }).grid.confidence;
    };
    expect(confidenceWith([0.5, 1.5, 2.5, 3.5])).toBeLessThan(0.8 * confidenceWith([0, 1, 2, 3]));
  });

  it('trusts a band that ends its song without drums, and leaves before nobody can be sure', () => {
    const drummer = { wander: 0.015, looseS: 0.005, bars: 64 };
    const beatsS = playedTrack(118, seededRandom(3), drummer).grid.beatsS!;
    const sections = [{ bars: 52 }, { bars: 12, drums: false, bass: false, chords: false }];
    const facts = analyse('pop', beatsS, { sections });
    expect(hasClearBeat(facts)).toBe(true);
    expect(facts.cues).toEqual({ mixInBar: 0, mixOutBar: 32, outroBar: 52, clearUntilBar: 48 });
  });

  it('follows a band into a faster second half', () => {
    const slow = steadyBeats(100, 12);
    const beatsS = [...slow, ...steadyBeats(108, 12, { from: slow.at(-1)! }).slice(1)];
    const facts = analyse('motown', beatsS);
    expect(facts.grid.beatsS).toBeDefined();
    expect(quantile(errorsS(facts, beatsS), 0.9)).toBeLessThan(0.02);
  });
});

describe('what has no beat', () => {
  const random = seededRandom(5);
  const lengthS = 30;
  const noise = Float32Array.from({ length: lengthS * ANALYSIS_RATE }, () => 0.2 * random() - 0.1);

  it('admits it for noise, and names no key', () => {
    const facts = analyseMusic(noise);
    expect(hasClearBeat(facts)).toBe(false);
    expect(facts.key).toBeUndefined();
  });

  it('admits it for speech', () => {
    expect(hasClearBeat(analyseMusic(renderSpeech(lengthS, random)))).toBe(false);
  });

  it('admits it for a piano that takes its time', () => {
    const beatsS = [0.5];
    while (beatsS.length < 49) beatsS.push(beatsS.at(-1)! + 0.35 + 0.6 * random());
    expect(hasClearBeat(analyse('pianoAndVoice', beatsS))).toBe(false);
  });

  it.each([0, 1000, 20 * ANALYSIS_RATE])('takes %i samples of silence', (length) => {
    expect(analyseMusic(new Float32Array(length))).toEqual({
      musicEndS: 0,
      grid: { bpm: 120, firstDownbeatS: 0, confidence: 0, beatsPerBar: 4, feel: 'straight' },
    });
  });
});

describe('everything else', () => {
  it.each([0.7, 0.25])('answers the same for a file at %d of the level', (gain) => {
    const beatsS = steadyBeats(118, 24).map((atS, i) => atS + 0.1 * Math.sin(i / 14));
    const mono = renderSong({
      ...{ style: STYLES.rock, beatsS, sections: [{ bars: 24 }] },
      ...{ tonic: 9, minor: true, looseS: 0.005 },
    });
    expect(analyseMusic(mono.map((sample) => gain * sample))).toEqual(analyseMusic(mono));
  });

  const beatsS = steadyBeats(130, 42, { from: 0.3 });
  const sections = [
    { bars: 2 + 8, drums: false, bass: false, gain: 0.5 },
    { bars: 24 },
    { bars: 8, drums: false, bass: false, gain: 0.3 },
  ];
  const facts = analyse('house', beatsS, { sections, chords: [0, 3, 4, 0], silenceAfterS: 5 });

  it('counts from the first bar that begins a group of four', () => {
    expect(facts.grid.firstDownbeatS).toBeCloseTo(beatsS[2 * 4]!, 2);
  });

  it('marks where the beat comes in, the drop, and where to leave before the end thins out', () => {
    const cues = { mixInBar: 8, dropBar: 8, liftBars: [8], mixOutBar: 24, outroBar: 32 };
    expect(facts.cues).toEqual(cues);
  });

  it('ends the music before the silence', () => {
    expect(facts.musicEndS).toBeGreaterThan(beatsS.at(-1)! - 0.5);
    expect(facts.musicEndS).toBeLessThan(beatsS.at(-1)! + 0.5);
  });

  it('names the key', () => {
    expect(facts.key!.camelot).toBe('8A'); // A minor
    expect(facts.key!.confidence).toBeGreaterThan(0.5);
  });
});
