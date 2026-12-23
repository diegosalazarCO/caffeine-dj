import { describe, expect, it } from 'vitest';
import { listArgs, plainReason, readPlaylist, readSyncLine, syncArgs } from './yt-dlp.ts';

const URL = 'https://music.youtube.com/playlist?list=PL1';

describe('arguments', () => {
  it.each([
    ['listing', listArgs(URL)],
    ['downloading', syncArgs('/crate', URL)],
  ])('never read the owner’s settings or fetch any other page when %s', (_name, args) => {
    expect(args).toContain('--ignore-config');
    expect(args[args.indexOf('--use-extractors') + 1]).toBe('default,-generic');
    expect(args.slice(-2)).toEqual(['--', URL]);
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
    ['ERROR: Postprocessing: Conversion failed!', { reason: 'Postprocessing: Conversion failed!' }],
  ])('reads %s', (line, expected) => {
    expect(readSyncLine(line)).toEqual({ kind: 'error', ...expected });
  });

  it.each(['', 'WARNING: slow', '[download] 5%', 'ERROR: Interrupted by user'])(
    'ignores %j',
    (line) => expect(readSyncLine(line)).toBeNull(),
  );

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
