import { describe, expect, it } from 'vitest';
import { ANALYSIS_RATE } from '../analysis.ts';
import { seededRandom } from '../lib/random.ts';
import { describeSound, energyOf } from './sound.ts';

const SECOND = ANALYSIS_RATE;

/** Three held notes that swell slowly. */
function lullaby(seconds: number): Float32Array {
  return Float32Array.from({ length: seconds * SECOND }, (_, i) => {
    const at = i / SECOND;
    const notes = [220, 277, 330].map((hz) => Math.sin(2 * Math.PI * hz * at));
    return 0.1 * (1 + 0.3 * Math.sin(at)) * notes.reduce((sum, note) => sum + note);
  });
}

/** Hiss that starts again eight times a second, like a drummer over distorted guitars. */
function wallOfSound(seconds: number): Float32Array {
  const random = seededRandom(1);
  return Float32Array.from({ length: seconds * SECOND }, (_, i) => {
    const sinceStrokeS = (i % (SECOND / 8)) / SECOND;
    return 0.5 * (2 * random() - 1) * (0.2 + 0.8 * Math.exp(-sinceStrokeS / 0.03));
  });
}

function joined(...parts: Float32Array[]): Float32Array {
  const whole = new Float32Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.length;
  }
  return whole;
}

describe('the energy of a song', () => {
  it('is low for held notes and high for a drummer over hiss', () => {
    expect(energyOf(lullaby(10))).toBeLessThan(0.2);
    expect(energyOf(wallOfSound(10))).toBeGreaterThan(0.8);
  });

  it('does not depend on how loud the file is', () => {
    const song = joined(lullaby(5), wallOfSound(5));
    const quieter = song.map((sample) => sample / 10);
    expect(energyOf(quieter)).toBeCloseTo(energyOf(song), 2);
  });

  it('is that of the song itself, whatever quiet intro and ending it has', () => {
    const song = wallOfSound(10);
    const hush = lullaby(10).map((sample) => sample / 50);
    expect(energyOf(joined(hush, song, hush))).toBeCloseTo(energyOf(song), 1);
  });

  it('is nothing for silence, and for a sound too short to measure', () => {
    expect(energyOf(new Float32Array(SECOND))).toBe(0);
    expect(energyOf(new Float32Array(10))).toBe(0);
  });
});

describe('what the listening model heard', () => {
  const silence = new Float32Array(0);
  const heardAs = (scores: Record<string, number>) =>
    describeSound(silence, new Map(Object.entries(scores)));

  it('leans towards the tags that the model is surer of', () => {
    const happy = heardAs({ happy: 0.2, party: 0.2, sad: 0.01, beautiful: 0.01 });
    const sad = heardAs({ happy: 0.01, party: 0.01, sad: 0.2, beautiful: 0.2 });
    expect(happy.glad).toBeGreaterThan(0.8);
    expect(sad.glad).toBeLessThan(0.2);
  });

  it('hears rap where the model is far surer of it than of the songs that borrow from it', () => {
    const pop = { rnb: 0.1, pop: 0.1, dance: 0.1 };
    // .3 against .66 of .1
    expect(heardAs({ 'Hip-Hop': 0.3, ...pop }).rap).toBe(0.82);
    expect(heardAs({ 'Hip-Hop': 0.6, ...pop }).rap).toBe(0.9);
    // Too unsure to say anything, though it is surer of nothing else.
    expect(heardAs({ 'Hip-Hop': 0.1, rnb: 0.001 }).rap).toBe(0);
    expect(heardAs({}).rap).toBe(0);
  });

  it('gives a number from 0 to 1 even when the model knows none of the tags', () => {
    for (const number of Object.values(heardAs({}))) {
      expect(number).toBeGreaterThanOrEqual(0);
      expect(number).toBeLessThanOrEqual(1);
    }
  });

  it('stays small enough for a phone that holds 5,000 songs', () => {
    const song = heardAs({ happy: 0.123456, sad: 0.0345678, metal: 0.31415 });
    expect(JSON.stringify(song).length).toBeLessThan(130);
  });
});
