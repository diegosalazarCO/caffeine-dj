import { expect, test } from 'vitest';
import { look } from './layer.ts';
import type { FrameMap, Layer } from './layer.ts';

/** From rows of numbers, one row for each frame. */
const map = (...rows: number[][]): FrameMap => ({
  frames: rows.length,
  channels: rows[0]!.length,
  values: Float64Array.from(rows.flat()),
});
/** From filters, each given as rows like those of the map. */
const layer = (keep: Layer['keep'], biases: number[], ...filters: number[][][]): Layer => ({
  frames: filters[0]!.length,
  channels: filters[0]![0]!.length,
  outputs: filters.length,
  keep,
  biases: Float64Array.from(biases),
  weights: Float64Array.from(filters.flat(2)),
});

test('weighs every channel of a frame, and adds the bias', () => {
  const { values } = look(map([1, 10], [2, 0]), layer('all', [0.5, 0], [[1, 2]], [[3, -4]]));
  expect([...values]).toEqual([21.5, -37, 2.5, 6]);
});

test('sees zeros before the beginning and after the end', () => {
  const threeFrames = layer('all', [0], [[1], [10], [100]]);
  expect([...look(map([1], [2], [3]), threeFrames).values]).toEqual([210, 321, 32]);
});

test('has the extra frame of an even filter after the middle, as TensorFlow does', () => {
  const twoFrames = layer('all', [0], [[1], [10]]);
  expect([...look(map([1], [2], [3]), twoFrames).values]).toEqual([21, 32, 3]);
});

test('slides a narrow filter over the channels and keeps its largest answer', () => {
  const rising = layer('all', [1], [[-1, 1]]);
  expect([...look(map([0, 5, 6, 2], [3, 2, 1, 0]), rising).values]).toEqual([6, 0]);
});

test('drops the answers that do not count', () => {
  const same: [number[], number[][]] = [[0], [[1]]];
  const numbers = map([-2], [0], [3]);
  expect([...look(numbers, layer('positive', ...same)).values]).toEqual([0, 0, 3]);
  expect([...look(numbers, layer('negative', ...same)).values]).toEqual([-2, 0, 0]);
});

test('works out every filter, whether or not there are four to take at once', () => {
  for (const outputs of [1, 3, 4, 5, 8, 11]) {
    const filters = Array.from({ length: outputs }, (_, o) => [[o, 1]]);
    const { values } = look(map([10, 7]), layer('all', Array(outputs).fill(0), ...filters));
    expect([...values]).toEqual(filters.map((_, o) => 10 * o + 7));
  }
});
