import { describe, expect, it } from 'vitest';
import { note, partOf, sheetOf } from '../testing.ts';
import { Posing } from './pose.ts';
import { LAYERS, LOW_TO_HIGH, Song, STEPS_PER_S, type Layer } from './song.ts';
import { viewOf, type ViewName } from './views.ts';
import { lanesOf } from './waves.ts';

/** A song in which some layers sound between two times. */
function songOf(lengthS: number, sounds: Partial<Record<Layer, readonly [number, number]>>): Song {
  const steps = lengthS * STEPS_PER_S;
  const waves = new Float32Array(LAYERS.length * steps * 4);
  LAYERS.forEach((layer, row) => {
    const [fromS, toS] = sounds[layer] ?? [0, 0];
    for (let step = fromS * STEPS_PER_S; step < toS * STEPS_PER_S; step++)
      waves[(row * steps + step) * 4] = 1;
  });
  return new Song(waves);
}

describe('the song as waves', () => {
  const song = songOf(10, { voice: [2, 4], cymbals: [5, 6] });

  it('says how loud each instrument is, and is silent outside of the song', () => {
    const loud = (layer: Layer) => [-1, 3, 5.5, 11].map((timeS) => song.level(layer, timeS));
    expect(loud('voice')).toEqual([0, 1, 0, 0]);
    expect(loud('cymbals')).toEqual([0, 0, 1, 0]);
  });

  it('refuses a file that holds something else', () => {
    expect(() => new Song(new Float32Array(41))).toThrow('not the waves of ten layers');
  });

  it('gives every instrument one lane, side by side from low to high', () => {
    expect([...LOW_TO_HIGH].sort()).toEqual([...LAYERS].sort());
    const lanes = lanesOf(300);
    let edge = 0;
    for (const [middle, half] of lanes) {
      expect(middle - half).toBeCloseTo(edge);
      edge = middle + half;
    }
    expect(edge).toBeCloseTo(300);
  });
});

describe('her pose', () => {
  const sheet = sheetOf([
    partOf('voice', [note(10, 2, 64), note(12.2, 2, 62)]),
    partOf('kick', [note(5, 0.1)]),
  ]);
  const posing = new Posing(sheet, songOf(30, { voice: [10, 14] }), [
    [20, 0],
    [21, -1],
  ]);
  const at = (timeS: number) => posing.at(timeS);

  it('breathes in before a line, and has sung herself empty at its end', () => {
    const [before, begins, during, ends] = [9, 10, 12.5, 14.2].map((timeS) => at(timeS).breath);
    expect(begins).toBeGreaterThan(before! + 0.6);
    expect(during).toBeLessThan(begins!);
    expect(ends).toBeLessThan(0.15);
  });

  it('breathes on where she does not sing', () => {
    const breaths = Array.from({ length: 50 }, (_, i) => at(20 + i / 5).breath);
    expect(Math.max(...breaths) - Math.min(...breaths)).toBeGreaterThan(0.4);
  });

  it('opens her mouth only with her voice', () => {
    expect([9.5, 11, 15].map((timeS) => at(timeS).mouth)).toEqual([0, 1, 0]);
  });

  it('is pushed by a kick, and sinks as far as the room does', () => {
    expect([4.9, 5.05].map((timeS) => at(timeS).kick > 0.3)).toEqual([false, true]);
    expect([19, 20.5, 25].map((timeS) => at(timeS).sunk)).toEqual([0, 0.5, 1]);
  });

  it('never jumps from one picture to the next', () => {
    for (let timeS = 0; timeS < 25; timeS += 1 / 60) {
      const [now, next] = [at(timeS), at(timeS + 1 / 60)];
      expect(Math.abs(next.nod - now.nod)).toBeLessThan(0.2);
      expect(Math.abs(next.breath - now.breath)).toBeLessThan(0.06);
    }
  });
});

describe.each<ViewName>(['upright', 'wide'])('the %s picture', (name) => {
  const { stage, shot, score, ports } = viewOf(name, 1);

  it('never shows more than there is', () => {
    const tall = name === 'upright' ? 16 / 9 : 9 / 16;
    const { x, y, width } = shot;
    expect(x - width / 2).toBeGreaterThanOrEqual(stage.x);
    expect(x + width / 2).toBeLessThanOrEqual(stage.x + stage.width);
    expect(y - (width * tall) / 2).toBeGreaterThanOrEqual(stage.y);
    expect(y + (width * tall) / 2).toBeLessThanOrEqual(stage.y + stage.height);
  });

  it('shows all of her, from her hair to her waist and from her arm to her shoulder', () => {
    const tall = name === 'upright' ? 16 / 9 : 9 / 16;
    expect(shot.x - shot.width / 2).toBeLessThan(10);
    expect(shot.x + shot.width / 2).toBeGreaterThan(1500);
    expect(shot.y - (shot.width * tall) / 2).toBeLessThan(270);
    expect(shot.y + (shot.width * tall) / 2).toBeGreaterThan(1985);
  });

  it('has waves that come from outside, each with a port in her head', () => {
    const { lip, future, perS, aheadS, width } = score;
    const [x, y] = [lip.x + future.x * perS * aheadS, lip.y + future.y * perS * aheadS];
    expect(name === 'upright' ? y <= stage.y : x >= stage.x + stage.width).toBe(true);
    expect(ports).toHaveLength(LAYERS.length);
    for (const { across, deep } of ports) {
      expect(deep).toBeGreaterThan(0);
      expect(across > 0 && across < width).toBe(true);
    }
  });
});
