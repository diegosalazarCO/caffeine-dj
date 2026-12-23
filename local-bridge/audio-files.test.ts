import { tmpdir } from 'node:os';
import { expect, it } from 'vitest';
import { listCrateFiles, readName } from './audio-files.ts';

it('takes a crate that was deleted a moment ago for an empty one', async () => {
  expect((await listCrateFiles(tmpdir(), 'no such crate')).tracks).toEqual([]);
});

it('reads the title and the id from the name of a download', () => {
  const youTube = { title: 'Song [Live]', id: 'a-b_c123456' };
  expect(readName('Song [Live] [a-b_c123456].webm')).toEqual(youTube);
  expect(readName('Song [1234567].m4a')).toEqual({ title: 'Song', id: '1234567' });
});

// Two of these with the same id would be one song to the app, and only one of them would be played.
it.each(['Song. By hand.mp3', 'Song [Live].mp3', 'Song [1999].mp3', '[1].webm'])(
  'takes nothing in %j for an id',
  (file) => expect(readName(file)).toEqual({ title: file.slice(0, file.lastIndexOf('.')) }),
);
