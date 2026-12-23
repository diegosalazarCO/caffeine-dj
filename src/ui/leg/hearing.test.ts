import { describe, expect, it } from 'vitest';
import { BANDS } from '../../core/dsp/bands.ts';
import { Ear, Hearing, LONGEST_AGO_S, VOICE_COUNT } from './hearing.ts';

const KICK = 0;
const CYMBALS = VOICE_COUNT - 1;
const [KICK_BAND, CYMBAL_BAND] = [1, 30];
const BEAT_S = 0.5;

/** A quiet noise in all bands, a kick on each beat and a cymbal between two, as loud as `gain`. */
function music(atS: number, gain = 1): Float32Array {
  const powers = new Float32Array(BANDS).fill(1e-6 * gain);
  const since = atS % BEAT_S;
  powers[KICK_BAND]! += 0.1 * gain * Math.exp(-since / 0.03);
  powers[CYMBAL_BAND]! += 0.01 * gain * Math.exp(-((atS + BEAT_S / 2) % BEAT_S) / 0.03);
  return powers;
}

/** Listens from `fromS` to `toS`, and says what a voice did in each frame. */
function follow(
  ear: Ear,
  voice: number,
  sound: (atS: number) => ArrayLike<number> | null,
  [fromS, toS]: readonly [number, number],
  fps = 60,
): number[] {
  const levels: number[] = [];
  for (let frame = Math.round(fromS * fps); frame < Math.round(toS * fps); frame++) {
    ear.hear(sound(frame / fps), 1 / fps);
    levels.push(ear.ago(voice, 0));
  }
  return levels;
}
const most = (levels: number[]) => Math.max(...levels);

describe('Ear', () => {
  it('feels each kick as one pulse that is over before the next', () => {
    const ear = new Ear();
    follow(ear, KICK, music, [0, 4]);
    for (let beat = 0; beat < 4; beat++) {
      const from = 4 + beat * BEAT_S;
      const levels = follow(ear, KICK, music, [from, from + BEAT_S]);
      expect(most(levels.slice(0, 5))).toBeGreaterThan(0.5);
      expect(levels.slice(-6)).toEqual(Array(6).fill(0));
    }
  });

  it('tells the kick from the cymbals', () => {
    const ear = new Ear();
    follow(ear, KICK, music, [0, 4]);
    const between = BEAT_S / 2;
    follow(ear, CYMBALS, music, [4, 4 + between]);
    const cymbals = follow(ear, CYMBALS, music, [4 + between, 4 + between + 0.08]);
    expect(most(cymbals)).toBeGreaterThan(0.5);
    expect(ear.ago(KICK, 0)).toBe(0);
  });

  it('gets used to what goes on, and to nothing', () => {
    const even = new Float32Array(BANDS).fill(0.01);
    for (const sound of [() => even, () => null, () => new Float32Array(BANDS)]) {
      const ear = new Ear();
      follow(ear, KICK, sound, [0, 6]);
      for (let voice = 0; voice < VOICE_COUNT; voice++)
        expect(follow(ear, voice, sound, [6, 6.1]).at(-1)).toBe(0);
    }
  });

  it('hears the music after a silence as before it', () => {
    const ear = new Ear();
    follow(ear, KICK, music, [0, 4]);
    follow(ear, KICK, () => new Float32Array(BANDS), [4, 5]);
    follow(ear, KICK, () => null, [5, 6]);
    expect(most(follow(ear, KICK, music, [6, 6.2]))).toBeGreaterThan(0.5);
  });

  it('follows a quiet song as well as a loud one', () => {
    const pulse = (gain: number) => {
      const ear = new Ear();
      follow(ear, KICK, (atS) => music(atS, gain), [0, 4]);
      return most(follow(ear, KICK, (atS) => music(atS, gain), [4, 4.5]));
    };
    expect(pulse(0.02) / pulse(1)).toBeGreaterThan(0.85);
  });

  it('moves less in a calm passage of a song', () => {
    const ear = new Ear();
    follow(ear, KICK, music, [0, 4]);
    const loud = most(follow(ear, KICK, music, [4, 4.5]));
    expect(ear.thrillAgo(0)).toBeGreaterThan(0.5);
    const calm = (atS: number) => music(atS, 0.02);
    follow(ear, KICK, calm, [4.5, 9]);
    expect(ear.thrillAgo(0)).toBeLessThan(0.1);
    expect(most(follow(ear, KICK, calm, [9, 9.5]))).toBeLessThan(0.6 * loud);
  });

  it('remembers what was heard, for the places further down the leg', () => {
    const ear = new Ear();
    follow(ear, KICK, music, [0, 4]);
    const levels = follow(ear, KICK, music, [4, 4 + LONGEST_AGO_S]);
    for (const ago of [0, 0.1, 0.25, 0.5]) {
      const then = levels.at(-1 - Math.round(ago * 60))!;
      expect(ear.ago(KICK, ago)).toBeCloseTo(then, 5);
    }
  });

  it('runs down the leg equally fast on a slow screen and on a fast one', () => {
    /** When the strongest moment of the kick at 4 s was, as seen a little later. */
    const peakAgo = (fps: number) => {
      const ear = new Ear();
      follow(ear, KICK, music, [0, 4.3], fps);
      const agos = Array.from({ length: 50 }, (_, i) => i / 100);
      return agos.reduce((best, ago) => (ear.ago(KICK, ago) > ear.ago(KICK, best) ? ago : best));
    };
    for (const fps of [30, 90, 120])
      expect(Math.abs(peakAgo(fps) - peakAgo(60))).toBeLessThan(0.035);
  });
});

describe('Hearing', () => {
  const song = (id: string, powers: ArrayLike<number> | null) => ({ id, powers });
  const silence = new Float32Array(BANDS);

  it('gives each cable the song that it has gone over to', () => {
    const hearing = new Hearing();
    for (let frame = 0; frame < 243; frame++)
      hearing.listen(song('a', music(frame / 60)), song('b', silence), 0, 1 / 60);
    expect(hearing.level(KICK, 0, 0)).toBeGreaterThan(0.5);
    expect(hearing.level(KICK, 0, 1)).toBe(0);
    expect(hearing.level(KICK, 0, 0.5)).toBeCloseTo(hearing.level(KICK, 0, 0) / 2);
    expect(hearing.thrill(0)).toBeGreaterThan(hearing.thrill(1));
  });

  it('goes on with the next song once it is the one that plays', () => {
    const hearing = new Hearing();
    for (let frame = 0; frame < 243; frame++)
      hearing.listen(song('a', silence), song('b', music(frame / 60)), 0, 1 / 60);
    const before = hearing.level(KICK, 0.1, 1);
    hearing.listen(song('b', music(243 / 60)), null, 0, 1 / 60);
    expect(before).toBe(0);
    expect(hearing.level(KICK, 1 / 60, 0)).toBeGreaterThan(0.5);
  });

  it('waits for the sound to leave slow headphones', () => {
    const [near, far] = [new Hearing(), new Hearing()];
    const thrills: number[] = [];
    // After four seconds a calm passage, and after eight a drop.
    for (let frame = 0; frame < 490; frame++) {
      const heard = song('a', music(frame / 60, frame < 240 || frame >= 480 ? 1 : 0.01));
      near.listen(heard, null, 0, 1 / 60);
      far.listen(heard, null, 0.2, 1 / 60);
      thrills.push(near.thrill(0));
    }
    expect(far.level(KICK, 0.05, 0)).toBeCloseTo(near.level(KICK, 0.25, 0), 9);
    expect(near.thrill(0)).toBeGreaterThan(0.8);
    expect(far.thrill(0)).toBeCloseTo(thrills.at(-13)!, 5);
    expect(far.thrill(0)).toBeLessThan(0.2);
  });

  it('knows from its first moment how loud a song is', () => {
    const hearing = new Hearing();
    hearing.listen(song('a', music(0)), null, 0.2, 1 / 60);
    expect(hearing.thrill(0)).toBe(1);
  });

  it('hears nothing before there is a song', () => {
    const hearing = new Hearing();
    hearing.listen(null, null, 0, 1 / 60);
    expect(hearing.level(KICK, 0, 0)).toBe(0);
    expect(hearing.thrill(0)).toBe(0);
  });
});
