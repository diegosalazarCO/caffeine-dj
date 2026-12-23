import { tmpdir } from 'node:os';
import { expect, it } from 'vitest';
import { listCrateFiles } from './audio-files.ts';

it('takes a crate that was deleted a moment ago for an empty one', async () => {
  expect((await listCrateFiles(tmpdir(), 'no such crate')).tracks).toEqual([]);
});
