import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { asleep, FakeServer, offline } from './fake-server.ts';
import { findMode } from './mode.ts';

const SITE = 'https://example.org/caffeine-dj/';
const STATUS = `${SITE}api/status.json`;

let server: FakeServer;
beforeEach(() => {
  server = new FakeServer();
});
afterEach(() => vi.useRealTimers());

it('is the studio when the Mac says so, and asks nobody else', async () => {
  server.set(STATUS, () => Response.json({ mode: 'studio', usedBytes: 0 }));
  expect(await findMode(SITE)).toBe('studio');
  expect(server.requests).toEqual([STATUS]);
});

it.each([
  ['the file of the public site', () => Response.json({ mode: 'demo' })],
  ['an unknown mode', () => Response.json({ mode: 'STUDIO' })],
  ['nothing', () => Response.json(null)],
  ['a page', () => new Response('<!doctype html>')],
  ['a missing file', () => new Response('', { status: 404 })],
  ['no network', offline],
])('is the demo when the answer is %s', async (_, answer) => {
  server.set(STATUS, answer);
  expect(await findMode(SITE)).toBe('demo');
});

it('is the demo when no answer comes within 5 seconds', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  server.set(STATUS, asleep);
  const mode = findMode(SITE);
  await vi.advanceTimersByTimeAsync(5000);
  expect(await mode).toBe('demo');
});
