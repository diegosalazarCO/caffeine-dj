import { beforeEach, describe, expect, it, vi } from 'vitest';
import manifest from '../../tests/fixtures/demo/demo-manifest.json' with { type: 'json' };
import { SourceUnreachable, type TrackFile } from '../core/ports.ts';
import { DemoSource } from './demo-source.ts';
import { bytes, FakeServer, offline } from './fake-server.ts';

const SITE = 'https://example.org/caffeine-dj/';
const song = (name: string) => `${SITE}demo-tracks/${name}.webm`;

let server: FakeServer;

beforeEach(() => {
  server = new FakeServer();
  server.set(`${SITE}demo-manifest.json`, () => Response.json(manifest));
  server.set(song('first'), () => bytes(1));
  server.set(song('second'), () => bytes(2));
});

const source = () => new DemoSource(`${SITE}demo-manifest.json`);
const audioOf = async (file: Promise<TrackFile>) => [...new Uint8Array((await file).audio)];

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
    expect(server.requests).toEqual([`${SITE}demo-manifest.json`, song('first')]);
    expect(await audioOf(demo.read('first'))).toEqual([1]);
    expect(server.requests).toHaveLength(2);
  });

  it('downloads a song again when it comes round again, because decoding empties the first copy', async () => {
    const demo = source();
    await demo.crates();
    const first = await demo.read('first');
    expect(await demo.read('first')).not.toBe(first);
    expect(await audioOf(demo.read('second'))).toEqual([2]);
  });

  it('hands out each song with its analysis', async () => {
    const demo = source();
    await demo.crates();
    expect(await demo.read('first')).toMatchObject({ analysis: { grid: { bpm: 120 } } });
  });
});

describe('a bad connection', () => {
  it('is worth another try', async () => {
    const demo = source();
    await demo.crates();
    server.set(song('second'), offline);
    await expect(demo.read('second')).rejects.toBeInstanceOf(SourceUnreachable);
    server.set(`${SITE}demo-manifest.json`, offline);
    await expect(source().crates()).rejects.toBeInstanceOf(SourceUnreachable);
  });

  it('does not spoil the first song: a failed early download is tried again', async () => {
    server.set(song('first'), offline);
    const demo = source();
    await demo.crates();
    await vi.waitFor(() => expect(server.requests).toHaveLength(2));
    await new Promise((resolve) => setTimeout(resolve));
    server.set(song('first'), () => bytes(1));
    expect(await audioOf(demo.read('first'))).toEqual([1]);
  });
});
