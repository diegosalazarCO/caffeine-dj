import { expect, it } from 'vitest';
import { whatDoes } from './remixes.ts';

it('says what each DJ does, and whether the Remixer does it live', () => {
  const words = [
    whatDoes('selector', false),
    whatDoes('remixer', false),
    whatDoes('remixer', true),
  ];
  expect(words).toEqual([
    'Plays your songs, one into the next.',
    'Plays mixes made of parts of your songs.',
    'Plays live with parts of your songs.',
  ]);
  expect(whatDoes('selector', true)).toBe(words[0]);
});
