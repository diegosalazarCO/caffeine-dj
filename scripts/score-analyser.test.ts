import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { encodeWav } from '../shared/wav.ts';
import { scoreSongs } from './score-analyser.ts';

const RATE = 22_050;
const dir = mkdtempSync(join(tmpdir(), 'score-analyser-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function hum(name: string, seconds: number): string {
  const samples = Float32Array.from({ length: seconds * RATE }, (_, i) => 0.2 * Math.sin(i / 20));
  const file = join(dir, name);
  writeFileSync(file, encodeWav([samples], RATE));
  return file;
}

it('answers for every song in order, also when one cannot be read', async () => {
  const about = { group: 'test', source: 'made up' };
  const results = await scoreSongs(
    [
      { ...about, file: hum('long.wav', 20), musicEndS: 20 },
      { ...about, file: join(dir, 'missing.wav') },
      { ...about, file: hum('short.wav', 12), musicEndS: 12 },
    ],
    2,
  );
  const [long, missing, short] = results;
  expect(long).toMatchObject({ score: { problems: [], musicEndErrorS: expect.closeTo(0, 0) } });
  expect(missing).toMatchObject({ failure: expect.stringContaining('missing.wav') });
  expect(short).toMatchObject({ score: { musicEndErrorS: expect.closeTo(0, 0) } });
});
