import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { findProgram } from './programs.ts';
import {
  listArgs,
  plainReason,
  readPlaylist,
  readSyncLine,
  syncArgs,
  WANTS_PAUSE,
  youTubeLink,
} from './yt-dlp.ts';

const URL = 'https://music.youtube.com/playlist?list=PL1';

describe('arguments', () => {
  it.each([
    ['listing', listArgs(URL)],
    ['downloading', syncArgs('/crate', [URL])],
  ])('never read the owner’s settings or fetch any other page when %s', (_name, args) => {
    expect(args).toContain('--ignore-config');
    expect(args[args.indexOf('--use-extractors') + 1]).toBe('default,-generic');
    expect(args.slice(-2)).toEqual(['--', URL]);
  });

  // The stand-in follows the other arguments. It neither waits nor finds a file in its way.
  it('waits between downloads, and never writes over a file', () => {
    const args = syncArgs('/crate', [URL]);
    expect(args).toContain('--no-overwrites');
    expect(Number(args[args.indexOf('--sleep-interval') + 1])).toBeGreaterThanOrEqual(5);
    expect(Number(args[args.indexOf('--sleep-requests') + 1])).toBeGreaterThan(0);
  });
});

it('leaves the archive out only for a track that is wanted again', () => {
  expect(syncArgs('/crate', [URL])).toContain('/crate/.download-archive.txt');
  expect(syncArgs('/crate', [URL], true)).not.toContain('--download-archive');
});

it('stays far below the million bytes a Mac allows, for the longest playlist of YouTube', () => {
  const links = Array.from({ length: 5000 }, () => youTubeLink('abcdefghijk'));
  expect(Buffer.byteLength(syncArgs('/crate', links).join(' '))).toBeLessThan(250_000);
});

it('takes only the start of a Mix, which has no end', () => {
  expect(listArgs(URL)).not.toContain('--playlist-items');
  const args = listArgs('https://youtube.com/playlist?list=RDabcdefghijk');
  expect(args[args.indexOf('--playlist-items') + 1]).toBe('1:50');
});

// The real yt-dlp chooses, because the stand-in cannot. It gets made-up lists and asks no site. CI has none.
const ytDlp = await findProgram('yt-dlp');
describe.skipIf(!ytDlp)('the file that is chosen', () => {
  // The quality is what yt-dlp gives each file: it rates SoundCloud's above 160 kbit/s higher, and no other.
  const opus64 = { format_id: 'opus-64', acodec: 'opus', abr: 64, quality: -1 };
  const mp3 = { format_id: 'mp3-128', acodec: 'mp3', abr: 128, quality: -1 };
  const aac96 = { format_id: 'aac-96', acodec: 'mp4a.40.2', abr: 96, quality: -1 };
  const aac160 = { format_id: 'aac-160', acodec: 'mp4a.40.2', abr: 160, quality: 0 };
  const opus130 = { format_id: 'opus-130', acodec: 'opus', abr: 130, quality: 3 };
  const aac129 = { format_id: 'aac-129', acodec: 'mp4a.40.2', abr: 129, quality: 3 };
  const unknown = { format_id: 'opus-unknown', acodec: 'opus' };

  it('is Opus, unless that is weak and there is something else', () => {
    const songs = {
      'opus-130': [aac129, opus130],
      'aac-160': [opus64, mp3, aac96, aac160],
      'aac-96': [opus64, mp3, aac96],
      'mp3-128': [opus64, mp3],
      'opus-64': [opus64],
      'opus-unknown': [aac129, unknown],
    };
    const infos = Object.values(songs).map((formats, i) => ({
      ...{ id: `${i}`, title: 'A', extractor: 'test', extractor_key: 'Test' },
      formats: formats.map((one) => ({ ...one, vcodec: 'none', url: 'https://127.0.0.1/a' })),
    }));
    const args = syncArgs('/crate', [URL]);
    const chosen = execFileSync(
      ytDlp!,
      [
        ...['--ignore-config', '--load-info-json', '-', '--simulate', '--print', '%(format_id)s'],
        ...['-f', args[args.indexOf('-f') + 1]!],
      ],
      { input: JSON.stringify(infos), encoding: 'utf8' },
    );
    expect(chosen.trim().split('\n')).toEqual(Object.keys(songs));
  });
});

describe('readSyncLine', () => {
  it('reads progress, opened and saved tracks', () => {
    expect(readSyncLine('P|abc|  42.5%')).toEqual({ kind: 'progress', id: 'abc', percent: 42.5 });
    expect(readSyncLine('P|abc|N/A')).toMatchObject({ percent: 0 });
    expect(readSyncLine('S|{"id":"abc","title":"A","duration":61,"is_live":false}')).toEqual({
      kind: 'opened',
      entry: { id: 'abc', title: 'A', durationS: 61 },
    });
    expect(readSyncLine('D|{"id":7,"title":null,"filepath":"/x/A [7].webm"}')).toEqual({
      kind: 'saved',
      entry: { id: '7' },
      file: '/x/A [7].webm',
    });
  });

  it.each([
    ['ERROR: [youtube] abc: Private video. Sign in if you', { id: 'abc', reason: 'it is private' }],
    [
      'ERROR: [soundcloud] a/b: Unable to download JSON metadata: HTTP Error 404',
      { id: 'a/b', reason: 'the site no longer has it' },
    ],
    [
      'ERROR: unable to download video data: HTTP Error 403: Forbidden',
      { reason: 'yt-dlp is probably out of date. Paste: brew upgrade yt-dlp' },
    ],
    [
      'ERROR: \r[download] Got error: 9 bytes read, 5 more expected. Giving up after 10 retries',
      { reason: 'the internet connection failed' },
    ],
    [
      "ERROR: [youtube] abc: Video unavailable. This content isn't available, try again later. The current session has been rate-limited by YouTube for up to an hour.",
      { id: 'abc', reason: WANTS_PAUSE },
    ],
    ['ERROR: Postprocessing: Conversion failed!', { reason: 'Postprocessing: Conversion failed!' }],
  ])('reads %s', (line, expected) => {
    expect(readSyncLine(line)).toEqual({ kind: 'error', ...expected });
  });

  it.each([
    ...['', 'WARNING: slow', '[download] 5%', 'ERROR: Interrupted by user'],
    ...['S|{"id":"abc","ti', 'D|', 'S|null', 'D|{"id":"abc"}'], // cut off, or not a track
  ])('ignores %j', (line) => expect(readSyncLine(line)).toBeNull());

  it('takes terminal commands out of titles and errors', () => {
    const line = readSyncLine(String.raw`S|{"id":"a","title":"\u001b]0;x\u0007Hi\u202e\nthere"}`);
    expect(line).toMatchObject({ entry: { title: ']0;x Hi there' } });
    expect(plainReason('odd \u001b[2J thing; please report this issue on https://x')).toBe(
      'odd  [2J thing',
    );
  });
});

describe('readPlaylist', () => {
  it('copes with what SoundCloud leaves out', () => {
    const entries = [{ id: 1, title: null, duration: null }, null, { id: '2', title: 'B' }];
    expect(readPlaylist({ title: null, entries })).toEqual({
      title: 'Playlist',
      entries: [{ id: '1' }, { id: '2', title: 'B' }],
    });
  });

  it('takes the address of a single track as a list of one', () => {
    expect(readPlaylist({ id: 'a', title: 'A', duration: 60 }).entries).toEqual([
      { id: 'a', title: 'A', durationS: 60 },
    ]);
  });

  it('refuses a page of playlists, and an empty one', () => {
    const albums = { title: 'Band', entries: [{ id: '1', ie_key: 'BandcampAlbum' }] };
    expect(() => readPlaylist(albums)).toThrow(/several playlists/);
    expect(() => readPlaylist({ title: 'x', entries: [] })).toThrow(/no tracks/);
  });
});
