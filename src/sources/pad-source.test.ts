import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakePack, fakePackFile } from '../core/jam/fake-pack.ts';
import type { LoopSource } from '../core/jam/ports.ts';
import { SourceUnreachable } from '../core/ports.ts';
import { asleep, bytes, FakeServer, offline, refuses } from './fake-server.ts';
import { padsOfDemo, padsOfMac } from './pad-source.ts';

const STUDIO = 'https://studio.example.org/';
const PADS = `${STUDIO}api/pads`;
const [ONE, OTHER] = ['k3J9x_Qa81LmZ0pT', 'b7Rq2-Xw90cVnE4s'];

let server: FakeServer;
let source: LoopSource;
beforeEach(() => {
  server = new FakeServer();
  source = padsOfMac(STUDIO);
});

describe('the pack', () => {
  it('is the one on the Mac, and the browser asks whether its copy is still good', async () => {
    let cache: RequestCache | undefined;
    server.set(PADS, (request) => {
      ({ cache } = request);
      return Response.json(fakePackFile());
    });
    expect(await source.pack()).toEqual(fakePack());
    expect(cache).toBe('no-cache');
  });

  it.each([null, { version: 1 }, [], 'pack'])('is none when the Mac says %j', async (answer) => {
    server.set(PADS, () => Response.json(answer));
    expect(await source.pack()).toBeNull();
  });

  it('is worth another try while the Mac is away or fails', async () => {
    for (const answer of [offline, () => refuses('Busy', 503)]) {
      server.set(PADS, answer);
      await expect(source.pack()).rejects.toBeInstanceOf(SourceUnreachable);
    }
  });
});

describe('a loop', () => {
  it('comes as it is, and gives up no other one that is still on its way', async () => {
    let deliver = (_: Response) => {};
    let hungUp = false;
    server.set(`${PADS}/${ONE}`, ({ signal }) => {
      signal!.addEventListener('abort', () => (hungUp = true));
      return new Promise((resolve) => (deliver = resolve));
    });
    server.set(`${PADS}/${OTHER}`, () => bytes(3));
    const first = source.read(ONE);
    expect([...new Uint8Array(await source.read(OTHER))]).toEqual([3]);
    expect(hungUp).toBe(false);
    deliver(bytes(1, 2));
    expect([...new Uint8Array(await first)]).toEqual([1, 2]);
  });

  it('is worth another try when the Mac is away, and not when it is gone', async () => {
    server.set(`${PADS}/${ONE}`, offline);
    await expect(source.read(ONE)).rejects.toBeInstanceOf(SourceUnreachable);
    const missing = await source.read(OTHER).catch((error: unknown) => error);
    expect(missing).toEqual(new Error('This file is missing'));
  });

  it('is given up when the Mac falls asleep on the way', async () => {
    vi.useFakeTimers();
    server.set(`${PADS}/${ONE}`, asleep);
    const read = source.read(ONE).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await read).toBeInstanceOf(SourceUnreachable);
    vi.useRealTimers();
  });
});

describe('the loops of the demo', () => {
  const FOLDER = 'https://someone.example.org/caffeine-dj/demo-pads/';
  const demo = () => padsOfDemo('https://someone.example.org/caffeine-dj/');

  it('are files beside the page, which lies below a sub-path', async () => {
    server.set(`${FOLDER}pack.json`, () => Response.json(fakePackFile()));
    server.set(`${FOLDER}${ONE}.webm`, () => bytes(1, 2));
    expect(await demo().pack()).toEqual(fakePack());
    expect([...new Uint8Array(await demo().read(ONE))]).toEqual([1, 2]);
  });

  it('are none when the pack is missing, broken or cannot be reached, so that nobody waits for it', async () => {
    const broken = () => new Response('<h1>Lost?</h1>');
    for (const answer of [offline, () => refuses('Busy', 503), broken]) {
      server.set(`${FOLDER}pack.json`, answer);
      expect(await demo().pack()).toBeNull();
    }
    expect(await padsOfDemo(STUDIO).pack()).toBeNull();
  });
});
