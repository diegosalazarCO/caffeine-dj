import { tmpdir } from 'node:os';
import { expect, it } from 'vitest';
import { listCrateFiles, readName } from './audio-files.ts';

it('takes a crate that was deleted a moment ago for an empty one', async () => {
  expect((await listCrateFiles(tmpdir(), 'no such crate')).tracks).toEqual([]);
});

it('reads the title and the id from the name of a download', () => {
  expect(readName('Song [Live] [a-b_c].webm')).toEqual({ title: 'Song [Live]', id: 'a-b_c' });
  expect(readName('Song. By hand.mp3')).toEqual({ title: 'Song. By hand' });
  expect(readName('[1].webm')).toEqual({ title: '[1]' });
});
