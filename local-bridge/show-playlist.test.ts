// npm run playlist as the owner runs it: a separate program, against the stand-in for yt-dlp.
import { existsSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeMac, LINK, STACK_TRACE, track } from './testing/fake-mac.ts';

let mac: FakeMac;
vi.setConfig({ testTimeout: 30_000 });

beforeEach(() => (mac = new FakeMac()));
afterEach(() => mac.destroy());

describe('npm run playlist', () => {
  // Nothing at all, and JSON that is no playlist. An answer that is cut off is read like nothing at all.
  it.each(['exit 0', 'echo null'])('explains a yt-dlp that does %s', async (body) => {
    mac.install('yt-dlp', body);
    const { code, text } = await mac.run('show-playlist.ts', LINK);
    expect(code).toBe(1);
    expect(text).toContain('yt-dlp gave no answer. Paste: brew upgrade yt-dlp');
    expect(text).not.toMatch(STACK_TRACE);
  });

  it('shows what there is, downloads nothing, and lets no title touch the terminal', async () => {
    const title = '\u001b[2J../../$(touch pwned)`touch pwned`';
    const tracks = [track('1', { title }), track('2', { title, durationS: 4000 })];
    mac.playlist({ title, tracks });
    const { code, text } = await mac.run('show-playlist.ts', LINK);
    expect(code).toBe(0);
    expect(text).toContain('[2J../../$(touch pwned)`touch pwned`: 2 tracks');
    expect(text).toContain('1 to download: about 3 MB');
    expect(text).toContain('1 left out, 10 minutes or longer:');
    expect(text).toContain('This playlist fits.');
    expect(text).not.toContain('\u001b');
    expect([readdirSync(mac.library), mac.downloads()]).toEqual([[], 0]);
    expect(existsSync(path.join(mac.root, 'pwned')) || existsSync('pwned')).toBe(false);
  });

  it('counts a song deleted from another crate as the sync does', async () => {
    const other = 'https://music.youtube.com/playlist?list=PL2';
    mac.playlist({ title: 'House', tracks: [track('1'), track('2')] });
    await mac.run('sync-playlist.ts', LINK, 'House');
    rmSync(path.join(mac.library, 'House', 'Song 1 [1].webm'));
    mac.playlist({ title: 'Techno', tracks: [track('1'), track('2'), track('3')] });
    expect((await mac.run('show-playlist.ts', other)).text).toContain(
      'Techno: 3 tracks\n1 already in another crate\n1 removed by you, and left out\n1 to download',
    );
    expect((await mac.run('sync-playlist.ts', other, 'Techno')).text).toContain(
      'Techno: 1 added, 1 in another crate, 1 removed by you',
    );
    // Its own link asks for it on purpose.
    const own = 'https://www.youtube.com/watch?v=1';
    expect((await mac.run('show-playlist.ts', own)).text).toContain(
      'Song 1: 1 track\n1 to download',
    );
    expect((await mac.run('sync-playlist.ts', own, 'House')).text).toContain('House: 1 added');
  });

  it('tells where to get more, when it is a Mix', async () => {
    mac.playlist({ title: 'Mix - The Band', tracks: [track('1')] });
    const mix = 'https://www.youtube.com/watch?v=abcdefghijk&list=RDabcdefghijk';
    const first = await mac.run('sync-playlist.ts', mix, 'Mix');
    expect(first.text).toContain('A Mix shows other songs each time. These are the ones it shows');
    expect(first.text).toContain('run the same link again for up to 50 new ones.');
    mac.playlist({ title: 'Mix - The Band', tracks: [track('1'), track('2')] });
    // The crate that got this link, although it has another name.
    expect((await mac.run('show-playlist.ts', mix)).text).toContain(
      '1 already there\n1 to download',
    );
    expect((await mac.run('sync-playlist.ts', LINK, 'House')).text).not.toContain('A Mix');
  });
});
