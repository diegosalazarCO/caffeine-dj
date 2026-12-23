import { beforeEach, describe, expect, it, vi } from 'vitest';
import manifest from '../../tests/fixtures/demo/demo-manifest.json';
import { SourceUnreachable, type TrackFile } from '../core/ports.ts';
import { DemoSource } from './demo-source.ts';

const SITE = 'https://example.org/caffeine-dj/';
const song = (name: string) => `${SITE}demo-tracks/${name}.webm`;

/** Stands in for the web server. Anything it does not know is missing. */
const server = new Map<string, () => Response | Promise<Response>>();
const requests: string[] = [];

beforeEach(() => {
  requests.length = 0;
  server.clear();
  server.set(`${SITE}demo-manifest.json`, () => Response.json(manifest));
  server.set(song('first'), () => new Response(new Uint8Array([1])));
  server.set(song('second'), () => new Response(new Uint8Array([2])));
  vi.stubGlobal('fetch', async (url: string) => {
    requests.push(url);
    return server.get(url)?.() ?? new Response('', { status: 404 });
  });
});

const source = () => new DemoSource(`${SITE}demo-manifest.json`);
const bytes = async (file: Promise<TrackFile>) => [...new Uint8Array((await file).audio)];
const offline = () => Promise.reject(new TypeError('Failed to fetch'));

describe('the demo set', () => {
  it('is one crate in the order somebody chose, with the credit of every song', async () => {
    const [crate, ...others] = await source().crates();
    expect(others).toEqual([]);
    expect(crate).toMatchObject({ keepOrder: true });
    expect(crate!.tracks.map(({ id }) => id)).toEqual(['first', 'second']);
    expect(crate!.tracks[0]).toMatchObject({
      title: 'First Song',
      artist: 'First Band',
      profile: { musicEndS: 200, grid: { bpm: 120 } },
      credit: {
        license: 'CC-BY-4.0',
        licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
        sourceUrl: 'https://example.org/first',
      },
    });
  });

  it('downloads the first song before anybody asks, and only once', async () => {
    const demo = source();
    await demo.crates();
    expect(requests).toEqual([`${SITE}demo-manifest.json`, song('first')]);
    expect(await bytes(demo.read('first'))).toEqual([1]);
    expect(requests).toHaveLength(2);
  });

  it('downloads a song again when it comes round again, because decoding empties the first copy', async () => {
    const demo = source();
    await demo.crates();
    const first = await demo.read('first');
    expect(await demo.read('first')).not.toBe(first);
    expect(await bytes(demo.read('second'))).toEqual([2]);
  });

  it('hands out each song with its analysis', async () => {
    const demo = source();
    await demo.crates();
    expect(await demo.read('first')).toMatchObject({ analysis: { grid: { bpm: 120 } } });
  });
});

describe('a bad connection', () => {
  it('is worth another try: no network, a busy server, or a line that drops halfway', async () => {
    const halfway = () =>
      new Response(new ReadableStream({ pull: (body) => body.error(new TypeError('dropped')) }));
    const demo = source();
    await demo.crates();
    for (const trouble of [offline, () => new Response('', { status: 503 }), halfway]) {
      server.set(song('second'), trouble);
      await expect(demo.read('second')).rejects.toBeInstanceOf(SourceUnreachable);
    }
    server.set(`${SITE}demo-manifest.json`, offline);
    await expect(source().crates()).rejects.toBeInstanceOf(SourceUnreachable);
  });

  it('does not spoil the first song: a failed early download is tried again', async () => {
    server.set(song('first'), offline);
    const demo = source();
    await demo.crates();
    await vi.waitFor(() => expect(requests).toHaveLength(2));
    await new Promise((resolve) => setTimeout(resolve));
    server.set(song('first'), () => new Response(new Uint8Array([1])));
    expect(await bytes(demo.read('first'))).toEqual([1]);
  });

  it('is not the reason when a file does not exist', async () => {
    const demo = source();
    await demo.crates();
    server.delete(song('second'));
    const failure = await demo.read('second').catch((error: unknown) => error);
    expect(failure).not.toBeInstanceOf(SourceUnreachable);
    expect(failure).toMatchObject({ message: 'This file is missing' });
  });
});
