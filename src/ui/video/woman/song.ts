// The song as the waves of its instruments. `waves.py`, beside the drawing, reads each from its own recording and slows it
// down so far that the eye can follow it: a low instrument swings slowly and long, a high one fast and short.
import { partWay } from '../../../core/lib/share.ts';
import type { Sheet2d } from './gl.ts';

/** In the order of `waves.py` and `maps.py`, which write the same numbers. */
export const LAYERS = [
  ...['voice', 'pulse', 'keys', 'hum', 'guitars'],
  ...['high', 'bass', 'kick', 'snare', 'cymbals'],
] as const;
export type Layer = (typeof LAYERS)[number];
/** From the lowest sound to the highest: the order of the lanes. */
export const LOW_TO_HIGH: readonly Layer[] = [
  ...(['kick', 'bass', 'hum', 'pulse', 'keys'] as const),
  ...(['snare', 'guitars', 'voice', 'high', 'cymbals'] as const),
];

/** Steps of a wave in a second, and the numbers of each: level, phase in turns, brightness, and height from -1 to 1. */
export const STEPS_PER_S = 200;
const NUMBERS = 4;
/** So many steps go to the graphics chip for a picture, and this one of them is now. */
const [WINDOW, NOW] = [3072, 1060];

export class Song {
  private readonly waves: Float32Array;
  private readonly steps: number;
  private readonly window = new Float32Array(WINDOW * LAYERS.length * NUMBERS);

  constructor(waves: Float32Array) {
    this.steps = waves.length / NUMBERS / LAYERS.length;
    if (!Number.isInteger(this.steps))
      throw new RangeError('These are not the waves of ten layers');
    this.waves = waves;
  }

  /** How loud an instrument is, from 0 to 1. */
  level(layer: Layer, timeS: number): number {
    return this.read(layer, timeS, 0);
  }

  /** How high it plays within its own range, from -1 to 1. */
  height(layer: Layer, timeS: number): number {
    return this.read(layer, timeS, 3);
  }

  /** Gives a painter the table for `SONG` in its shader. */
  addTo(sheet: Sheet2d): (timeS: number) => void {
    const { gl } = sheet;
    const kind = [gl.RGBA32F, gl.RGBA, gl.FLOAT, gl.NEAREST] as const;
    const unit = sheet.table('waves', kind, WINDOW, LAYERS.length, this.window);
    return (timeS) => {
      this.cut(timeS);
      gl.activeTexture(gl.TEXTURE0 + unit);
      const size = [WINDOW, LAYERS.length] as const;
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, ...size, gl.RGBA, gl.FLOAT, this.window);
      sheet.set({ part: timeS * STEPS_PER_S - Math.floor(timeS * STEPS_PER_S) });
    };
  }

  private read(layer: Layer, timeS: number, number: number): number {
    const at = timeS * STEPS_PER_S;
    const step = Math.floor(at);
    if (step < 0 || step + 1 >= this.steps) return 0;
    const first = (LAYERS.indexOf(layer) * this.steps + step) * NUMBERS + number;
    return partWay(this.waves[first]!, this.waves[first + NUMBERS]!, at - step);
  }

  /** Copies what is around a time. Before the song and after it there is silence, at the height it began or ended with. */
  private cut(timeS: number): void {
    const { steps, waves, window } = this;
    const from = Math.floor(timeS * STEPS_PER_S) - NOW;
    window.fill(0);
    const [first, last] = [Math.max(0, from), Math.min(steps, from + WINDOW)];
    if (last <= first) return;
    LAYERS.forEach((_, row) => {
      const own = waves.subarray((row * steps + first) * NUMBERS, (row * steps + last) * NUMBERS);
      const to = (row * WINDOW + first - from) * NUMBERS;
      window.set(own, to);
      // Whole turns say nothing, and a small number is an exact one.
      const turns = Math.floor(own[1]!);
      for (let i = to + 1; i < to + own.length; i += NUMBERS) window[i]! -= turns;
      const [begins, ends] = [row * WINDOW * NUMBERS, (row + 1) * WINDOW * NUMBERS];
      for (let i = begins + 3; i < to; i += NUMBERS) window[i] = own[3]!;
      for (let i = to + own.length + 3; i < ends; i += NUMBERS) window[i] = own.at(-1)!;
    });
  }
}

/** What a shader needs to read the waves: `heard` at a time from now, in seconds, and `swing`, from about -1 to 1. */
export const SONG = `
uniform sampler2D waves; uniform float part;
const float TURN = 6.2831853;
vec4 heard(int layer, float ahead) {
  float at = clamp(float(${NOW}) + part + ahead * ${STEPS_PER_S}.0, 0.0, float(${WINDOW} - 2));
  int k = int(at);
  return mix(texelFetch(waves, ivec2(k, layer), 0), texelFetch(waves, ivec2(k + 1, layer), 0), fract(at));
}
/** A shade that glows stays in its own colour first, and only then turns to the hottest one. */
vec3 glowing(vec3 shade, vec3 hottest, float heat) {
  vec3 bright = min(vec3(1.0), shade * vec3(1.35, 1.2, 1.5) + vec3(0.08, 0.03, 0.04));
  return mix(mix(shade, bright, min(1.0, 1.6 * heat)), hottest, 0.45 * heat * heat);
}
/** A dull sound is a round wave, and a bright one has more in it. */
float swing(vec4 it, float shift) {
  float a = TURN * (it.y + shift), b = it.z;
  return (sin(a) + b * (0.55 * sin(2.0 * a + 1.0) + 0.5 * b * sin(3.0 * a + 2.0))) / (1.0 + 0.8 * b);
}`;
