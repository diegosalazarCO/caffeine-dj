import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { asleep, FakeServer, offline } from './fake-server.ts';
import { findStudio } from './mode.ts';

const PUBLIC = 'https://example.org/caffeine-dj/';
const SITE = 'https://studio.example.net/';
const STATUS = `${SITE}api/status.json`;
const answer = { mode: 'studio', usedBytes: 0 };

let server: FakeServer;
beforeEach(() => {
  server = new FakeServer();
});
afterEach(() => vi.useRealTimers());

it('is the studio when the Mac says so, and asks nobody else', async () => {
  server.set(STATUS, () => Response.json(answer));
  expect(await findStudio(SITE, PUBLIC)).toEqual(answer);
  expect(server.requests).toEqual([STATUS]);
});

it('is the demo at its public address, without asking', async () => {
  expect(await findStudio(`${PUBLIC}index.html`, PUBLIC)).toBeNull();
  expect(server.requests).toEqual([]);
});

it.each([
  ['the file of the demo', () => Response.json({ mode: 'demo' })],
  ['an unknown mode', () => Response.json({ mode: 'STUDIO' })],
  ['nothing', () => Response.json(null)],
  ['a page', () => new Response('<!doctype html>')],
  ['a missing file', () => new Response('', { status: 404 })],
])('is the demo when the answer is %s', async (_, file) => {
  server.set(STATUS, file);
  expect(await findStudio(SITE, PUBLIC)).toBeNull();
});

it.each([
  ['fails', () => new Response('', { status: 502 })],
  ['cannot be reached', offline],
  ['is silent for 5 seconds', asleep],
])('asks a Mac again that %s', async (_, trouble) => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  server.set(STATUS, trouble);
  const found = findStudio(SITE, PUBLIC);
  await vi.advanceTimersByTimeAsync(5500);
  server.set(STATUS, () => Response.json(answer));
  await vi.advanceTimersByTimeAsync(1000);
  expect(await found).toEqual(answer);
});
