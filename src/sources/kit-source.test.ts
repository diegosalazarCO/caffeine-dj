import { beforeEach, expect, it } from 'vitest';
import { SourceUnreachable } from '../core/ports.ts';
import { bytes, FakeServer, offline } from './fake-server.ts';
import { KitSource } from './kit-source.ts';

const SITE = 'https://example.org/caffeine-dj/';

let server: FakeServer;

beforeEach(() => {
  server = new FakeServer();
  server.set(`${SITE}kits/rock-1234abcd.webm`, () => bytes(1, 2));
});

it('finds the kits beside the page, wherever that is', async () => {
  const kits = new KitSource(SITE);
  const first = await kits.read('rock-1234abcd.webm');
  expect([...new Uint8Array(first)]).toEqual([1, 2]);
  // Decoding empties a buffer.
  expect(await kits.read('rock-1234abcd.webm')).not.toBe(first);
});

it('says when a kit cannot be had, and whether another try may help', async () => {
  const kits = new KitSource(SITE);
  await expect(kits.read('jazz-1234abcd.webm')).rejects.not.toBeInstanceOf(SourceUnreachable);
  server.set(`${SITE}kits/rock-1234abcd.webm`, offline);
  await expect(kits.read('rock-1234abcd.webm')).rejects.toBeInstanceOf(SourceUnreachable);
});
