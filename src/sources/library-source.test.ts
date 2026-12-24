import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Crate, StudioStatus } from '../core/bridge-api.ts';
import { steadyTrack } from '../core/fake-tracks.ts';
import { SourceUnreachable } from '../core/ports.ts';
import { profileOf } from '../core/profile.ts';
import { asleep, bytes, FakeServer, offline, refuses } from './fake-server.ts';
import { LibrarySource } from './library-source.ts';

const STUDIO = 'https://studio.example.org/';
const PLAYLIST = 'https://www.youtube.com/playlist?list=x';
const analysis = steadyTrack(120);

let server: FakeServer;
let library: LibrarySource;
beforeEach(() => {
  server = new FakeServer();
  library = new LibrarySource(STUDIO);
});

describe('the crates', () => {
  it('are the playlists on the Mac, which the DJ may put in order', async () => {
    const song = { id: 'a', songId: 'video', title: 'Song', artist: 'Band', hasCover: true };
    const crates: Crate[] = [
      {
        name: 'Party',
        playlistUrl: PLAYLIST,
        tracks: [
          { ...song, profile: profileOf(analysis) },
          { id: 'b', title: 'New one', hasCover: false, profile: null },
        ],
      },
      { name: 'Empty folder', tracks: [] },
    ];
    let cache: RequestCache | undefined;
    server.set(`${STUDIO}api/crates`, (request) => {
      ({ cache } = request);
      return Response.json(crates);
    });
    expect(await library.crates()).toEqual([
      {
        id: 'Party',
        name: 'Party',
        keepOrder: false,
        playlistUrl: PLAYLIST,
        tracks: [
          {
            id: 'a',
            songId: 'video',
            title: 'Song',
            artist: 'Band',
            profile: profileOf(analysis),
            coverUrl: `${STUDIO}api/tracks/a/cover`,
          },
          { id: 'b', title: 'New one' },
        ],
      },
      { id: 'Empty folder', name: 'Empty folder', keepOrder: false, tracks: [] },
    ]);
    // The browser keeps its copy, but asks whether it is still good.
    expect(cache).toBe('no-cache');
  });

  it('keep their order when they are the parts of a remix', async () => {
    const names = ['Remix - Carols', 'Remixes I like'];
    server.set(`${STUDIO}api/crates`, () =>
      Response.json(names.map((name) => ({ name, tracks: [] }))),
    );
    expect((await library.crates()).map(({ keepOrder }) => keepOrder)).toEqual([true, false]);
  });
});

describe('a song', () => {
  const audioUrl = `${STUDIO}api/tracks/a`;
  const analysisUrl = `${audioUrl}/analysis`;

  it('comes with its analysis, which is asked for at the same time', async () => {
    let deliver = (_: Response) => {};
    server.set(audioUrl, () => new Promise((resolve) => (deliver = resolve)));
    server.set(analysisUrl, () => Response.json(analysis));
    const file = library.read('a');
    expect(server.requests).toEqual([audioUrl, analysisUrl]);
    deliver(bytes(1, 2));
    const { audio, analysis: received } = await file;
    expect([...new Uint8Array(audio)]).toEqual([1, 2]);
    expect(received).toEqual(analysis);
  });

  it('is refused with the reason of the Mac', async () => {
    server.set(audioUrl, () => bytes(1));
    server.set(analysisUrl, () => refuses('This file will not play.', 422));
    const refusal = await library.read('a').catch((error: unknown) => error);
    expect(refusal).toEqual(new Error('This file will not play.'));
  });

  it('is given up when another one is wanted', async () => {
    const hangUps: string[] = [];
    const untilHungUp = (url: string) => (request: RequestInit) => {
      request.signal!.addEventListener('abort', () => hangUps.push(url));
      return asleep(request);
    };
    for (const url of [audioUrl, analysisUrl]) server.set(url, untilHungUp(url));
    const first = library.read('a').catch((error: unknown) => error);
    server.set(`${STUDIO}api/tracks/b`, () => bytes(1));
    server.set(`${STUDIO}api/tracks/b/analysis`, () => Response.json(analysis));
    const second = await library.read('b');
    expect(hangUps).toEqual([audioUrl, analysisUrl]);
    expect(second.audio.byteLength).toBe(1);
    expect(await first).toBeInstanceOf(SourceUnreachable);
  });

  it('is worth another try when the Mac is away', async () => {
    server.set(audioUrl, offline);
    server.set(analysisUrl, offline);
    await expect(library.read('a')).rejects.toBeInstanceOf(SourceUnreachable);
  });
});

describe('the Mac', () => {
  it('says how it is doing', async () => {
    const status: StudioStatus = {
      mode: 'studio',
      usedBytes: 1,
      limitBytes: 2,
      sync: null,
      measuring: { done: 1, total: 3 },
      maySync: true,
    };
    server.set(`${STUDIO}api/status.json`, () => Response.json(status));
    expect(await library.status()).toEqual(status);
  });

  it('is asked for a playlist', async () => {
    const answer = vi.fn((_: RequestInit) => Response.json({}, { status: 202 }));
    server.set(`${STUDIO}api/sync`, answer);
    await library.startSync({ url: PLAYLIST });
    const [{ method, headers, body }] = answer.mock.calls[0]!;
    expect({ method, headers, body: JSON.parse(String(body)) }).toEqual({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: { url: PLAYLIST },
    });
  });

  it('can say no', async () => {
    server.set(`${STUDIO}api/sync`, () => refuses('Another sync is running.', 409));
    await expect(library.startSync({ url: PLAYLIST })).rejects.toThrow('Another sync is running.');
  });
});
