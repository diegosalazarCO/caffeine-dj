import { once } from 'node:events';
import { PassThrough } from 'node:stream';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { eachLine, startProgram } from './programs.ts';
import { FakeMac, isRunning } from './testing/fake-mac.ts';

let mac: FakeMac;
vi.setConfig({ testTimeout: 30_000 });
beforeEach(() => {
  mac = new FakeMac();
  mac.link('sleep');
  vi.stubEnv('PATH', mac.bin);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  mac.destroy();
});

it('kills a program that ignores the interrupt, and what it started', async () => {
  mac.install('stubborn', `trap '' INT\nsleep 100 &\necho started\nwait`);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const stopping = new AbortController();
  const { child, exited } = startProgram('stubborn', [], stopping.signal);
  await once(child.stdout, 'data');
  stopping.abort();
  vi.advanceTimersByTime(9_000);
  expect(isRunning(child.pid!)).toBe(true);
  vi.advanceTimersByTime(1_000);
  // Only ends once nothing holds its output any more, and `sleep` does.
  expect(await exited).toBeNull();
});

it('hands over whole lines, whatever the pieces they come in', async () => {
  const stream = new PassThrough();
  const lines: string[] = [];
  eachLine(stream, (line) => lines.push(line));
  const bytes = Buffer.from('one\nERROR: \r[download] año\n\nlast');
  for (const byte of bytes) stream.write(Buffer.of(byte));
  stream.end();
  await once(stream, 'close');
  expect(lines).toEqual(['one', 'ERROR: \r[download] año', '', 'last']);
});
