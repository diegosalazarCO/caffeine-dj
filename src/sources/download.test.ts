import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SourceUnreachable } from '../core/ports.ts';
import { download, downloadJson } from './download.ts';
import { asleep, bytes, FakeServer, offline, refuses } from './fake-server.ts';

const SONG = 'https://example.org/song.webm';
const fetchSong = () => download(SONG, (response) => response.arrayBuffer());
const reasonOf = (request: Promise<unknown>) => request.catch((error: unknown) => error);

let server: FakeServer;
beforeEach(() => {
  server = new FakeServer();
});

it('hands over what arrives', async () => {
  server.set(SONG, () => bytes(1, 2, 3));
  expect([...new Uint8Array(await fetchSong())]).toEqual([1, 2, 3]);
  server.set(SONG, () => Response.json({ mode: 'demo' }));
  expect(await downloadJson(SONG)).toEqual({ mode: 'demo' });
});

it('sends what it is given', async () => {
  const answer = vi.fn(() => Response.json({}));
  server.set(SONG, answer);
  await downloadJson(SONG, { method: 'POST', body: 'please' });
  expect(answer).toHaveBeenCalledWith(expect.objectContaining({ method: 'POST', body: 'please' }));
});

describe('a bad connection', () => {
  const halfway = () =>
    new Response(new ReadableStream({ pull: (body) => body.error(new TypeError('dropped')) }));

  it.each([
    ['no network', offline],
    ['a server in trouble', () => refuses('Something went wrong on the Mac.', 500)],
    ['a busy server', () => new Response('', { status: 429 })],
    ['a line that drops halfway', halfway],
  ])('is worth another try: %s', async (_, trouble) => {
    server.set(SONG, trouble);
    await expect(fetchSong()).rejects.toBeInstanceOf(SourceUnreachable);
  });
});

describe('a refusal', () => {
  it.each([
    ['gives the reason of the Mac', () => refuses('Another sync is running.', 409), /^Another/],
    ['of a server without one is a missing file', () => new Response('', { status: 404 }), /^This/],
  ])('%s', async (_, refusal, sentence) => {
    server.set(SONG, refusal);
    const reason = await reasonOf(fetchSong());
    expect(reason).not.toBeInstanceOf(SourceUnreachable);
    expect(reason).toMatchObject({ message: expect.stringMatching(sentence) });
  });
});

describe('silence', () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
  afterEach(() => vi.useRealTimers());

  /** A song that comes in pieces, by hand, some time after it was asked for. */
  function trickle(answersAfterMs = 0) {
    let hangUp = false;
    let song!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({
      start: (controller) => void (song = controller),
    });
    server.set(SONG, ({ signal }) => {
      signal!.addEventListener('abort', () => {
        hangUp = true;
        song.error(signal!.reason);
      });
      return new Promise((resolve) =>
        setTimeout(() => resolve(new Response(body)), answersAfterMs),
      );
    });
    return {
      send: () => song.enqueue(new Uint8Array(1000)),
      end: () => song.close(),
      get hungUp() {
        return hangUp;
      },
    };
  }

  it('lasts 20 seconds until a Mac that does not answer counts as away', async () => {
    server.set(SONG, asleep);
    const outcome = vi.fn();
    void reasonOf(fetchSong()).then(outcome);
    await vi.advanceTimersByTimeAsync(19_000);
    expect(outcome).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(outcome).toHaveBeenCalledWith(expect.any(SourceUnreachable));
  });

  it('is not a slow line: a song may take minutes as long as it goes on', async () => {
    const line = trickle(15_000);
    const song = fetchSong();
    await vi.advanceTimersByTimeAsync(15_000);
    for (let piece = 0; piece < 20; piece++) {
      await vi.advanceTimersByTimeAsync(15_000);
      line.send();
    }
    await vi.advanceTimersByTimeAsync(15_000);
    line.end();
    expect((await song).byteLength).toBe(20_000);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(line.hungUp).toBe(false);
  });

  it('in the middle of a song ends it', async () => {
    const line = trickle();
    const outcome = reasonOf(fetchSong());
    await vi.advanceTimersByTimeAsync(15_000);
    line.send();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await outcome).toBeInstanceOf(SourceUnreachable);
    expect(line.hungUp).toBe(true);
  });
});
