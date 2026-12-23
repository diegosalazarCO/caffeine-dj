import { expect, test } from 'vitest';
import { readModel } from './model.ts';

test('reads the numbers of every layer in the order of the file', () => {
  const text =
    '{"names":["sad"],"scale":2,"shift":-1,"layers":[[1,2,2,"positive"],[3,1,1,"all"]]}'.padEnd(84);
  const file = new ArrayBuffer(4 + 84 + 4 * (2 + 4 + 1 + 3));
  new Uint32Array(file, 0, 1)[0] = text.length;
  new Uint8Array(file, 4, 84).set([...text].map((letter) => letter.charCodeAt(0)));
  new Float32Array(file, 88).set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

  expect(readModel(file)).toEqual({
    names: ['sad'],
    scale: 2,
    shift: -1,
    layers: [
      {
        frames: 1,
        channels: 2,
        outputs: 2,
        keep: 'positive',
        biases: Float64Array.of(1, 2),
        weights: Float64Array.of(3, 4, 5, 6),
      },
      {
        frames: 3,
        channels: 1,
        outputs: 1,
        keep: 'all',
        biases: Float64Array.of(7),
        weights: Float64Array.of(8, 9, 10),
      },
    ],
  });
});
