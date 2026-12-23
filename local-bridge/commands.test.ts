// The commands as the owner runs them: separate programs, against the stand-in for yt-dlp.
import { existsSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ytDlpAgeDays } from './checks.ts';
import { FakeMac, isRunning, storedTracks, track } from './testing/fake-mac.ts';

const LINK = 'https://music.youtube.com/playlist?list=PL1';
const STACK_TRACE = /\n\s+at |node:internal/;
let mac: FakeMac;
vi.setConfig({ testTimeout: 30_000 });

beforeEach(() => (mac = new FakeMac()));
afterEach(() => mac.destroy());

describe('npm run sync', () => {
  it('stops cleanly on Ctrl-C, and carries on the next time', async () => {
    const songs = ['1', '3', '4'].map((id) => track(id));
    mac.playlist({ title: 'House', tracks: [...songs, track('2', { downloadMs: 60_000 })] });
    const running = mac.start('sync-playlist.ts', LINK, 'House');
    await running.sees(/3 of 4/);
    await sleep(300);
    running.ctrlC();
    const { code, text } = await running.finished;
    expect(code).toBe(130);
    expect(text).toContain('House: 3 added, 1 not reached');
    expect(text).not.toMatch(STACK_TRACE);

    const interrupted = mac.ytDlpLog().filter(([event]) => event === 'interrupted');
    expect(interrupted).toHaveLength(1);
    expect(isRunning(interrupted[0]![1])).toBe(false);

    mac.playlist({ title: 'House', tracks: [...songs, track('2'), track('5')] });
    const next = await mac.run('sync-playlist.ts', LINK, 'House');
    expect(next).toMatchObject({ code: 0 });
    expect(next.text).toContain('House: 2 added, 3 already there');
    expect(storedTracks(mac.library).size).toBe(5);
  });

  it.each(['SIGHUP', 'SIGTERM'] as const)('stops cleanly on %s too', async (signal) => {
    mac.playlist({ title: 'House', tracks: [track('1'), track('2', { downloadMs: 60_000 })] });
    const running = mac.start('sync-playlist.ts', LINK, 'House');
    await running.sees(/1 of 2/);
    await sleep(300);
    running.kill(signal);
    const { code, text } = await running.finished;
    expect(code).toBe(130);
    expect(text).toContain('House: 1 added, 1 not reached');
    const interrupted = mac.ytDlpLog().filter(([event]) => event === 'interrupted');
    expect(interrupted).toHaveLength(1);
    expect(isRunning(interrupted[0]![1])).toBe(false);
  });

  it('says what to do when the library is on a disk that is not there', async () => {
    writeFileSync(path.join(mac.root, 'Volumes'), '');
    rmSync(mac.library, { recursive: true });
    symlinkSync(path.join(mac.root, 'Volumes/Music'), mac.library);
    mac.playlist({ title: 'House', tracks: [track('1')] });
    for (const command of ['sync-playlist.ts', 'show-playlist.ts']) {
      const { code, text } = await mac.run(command, LINK, 'House');
      expect(code).toBe(1);
      expect(text).toContain(`Cannot open ${mac.library}. Is the disk connected?`);
      expect(text).not.toMatch(STACK_TRACE);
    }
  });

  it('measures every song before it ends, and says how to play them', async () => {
    mac.playlist({ title: 'House', tracks: [track('1'), track('2'), track('3')] });
    const { text } = await mac.run('sync-playlist.ts', LINK, 'House');
    expect(text).toContain('To play it: npm run studio');
    expect(storedTracks(mac.library).size).toBe(3);
  });

  it('adds the songs, and says why, when the measurements cannot be stored', async () => {
    symlinkSync('/no/such/disk', path.join(mac.library, 'bpm-cache.jsonl'));
    mac.playlist({ title: 'House', tracks: [track('1')] });
    const { code, text } = await mac.run('sync-playlist.ts', LINK, 'House');
    expect(code).toBe(0);
    expect(text).toContain('House: 1 added');
    expect(text).toMatch(/beats could not be stored\. .*ENOENT/);
    expect(text).not.toMatch(STACK_TRACE);
  });

  it('refuses to run twice at once', async () => {
    mac.playlist({ title: 'House', tracks: [track('1')], downloadMs: 2000 });
    const both = await Promise.all([
      mac.run('sync-playlist.ts', LINK, 'House'),
      mac.run('sync-playlist.ts', LINK, 'House'),
    ]);
    expect(both.map(({ code }) => code).sort()).toEqual([0, 1]);
    expect(both.find(({ code }) => code === 1)!.text).toMatch(/^\s*Another sync is running/);
    expect(mac.downloads()).toBe(1);
  });

  it('blames ffmpeg, and no song, when it does not start', async () => {
    mac.install('ffmpeg', 'echo "dyld: Library not loaded" >&2; exit 134');
    for (const command of ['sync-playlist.ts', 'show-playlist.ts']) {
      const { code, text } = await mac.run(command, LINK, 'House');
      expect(code).toBe(1);
      expect(text).toMatch(
        /^\s*ffmpeg is on your Mac but does not start.*brew reinstall ffmpeg\s*$/s,
      );
    }
    expect(mac.ytDlpLog()).toEqual([]);
  });

  it('takes a crate name of several words without quotes', async () => {
    mac.playlist({ title: 'x', tracks: [track('1')] });
    await mac.run('sync-playlist.ts', LINK, 'Friday', 'Night');
    expect(readdirSync(mac.library)).toContain('Friday Night');
  });

  it('refuses a Spotify link and an unknown site without starting yt-dlp', async () => {
    const spotify = await mac.run('sync-playlist.ts', 'https://open.spotify.com/playlist/1', 'A');
    expect(spotify.code).toBe(1);
    expect(spotify.text).toContain('Spotify playlists cannot be downloaded. Copy it to YouTube');
    const other = await mac.run('sync-playlist.ts', 'https://example.org/list', 'A');
    expect(other.text).toContain('Downloads from example.org are not supported.');
    expect([mac.ytDlpLog(), readdirSync(mac.library)]).toEqual([[], []]);
  });

  it('explains a playlist that cannot be opened', async () => {
    const listError = '[youtube:tab] PL1: YouTube said: The playlist does not exist.';
    mac.playlist({ title: 'x', tracks: [], listError });
    const { code, text } = await mac.run('sync-playlist.ts', LINK, 'House');
    expect(code).toBe(1);
    expect(text).toContain('set it to "Unlisted"');
    expect(text).not.toMatch(STACK_TRACE);
  });

  it('explains how it is used when nobody can answer its questions', async () => {
    expect((await mac.run('sync-playlist.ts')).text).toMatch(/Usage: npm run sync/);
  });
});

describe('npm run playlist', () => {
  it.each(['exit 0', 'echo null', 'echo half{'])('explains a yt-dlp that does %s', async (body) => {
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

describe('npm run doctor', () => {
  it('says what to install, in one line to paste', async () => {
    mac.uninstall('yt-dlp');
    mac.uninstall('ffprobe');
    const { code, text } = await mac.run('doctor.ts');
    expect(code).toBe(1);
    expect(text).toContain('missing  yt-dlp');
    expect(text).toContain('First install Homebrew');
    expect(text).toContain('brew install yt-dlp deno ffmpeg');
    for (const command of ['sync-playlist.ts', 'show-playlist.ts']) {
      const told = await mac.run(command, LINK, 'House');
      expect(told.code).toBe(1);
      expect(told.text).toContain('brew install yt-dlp ffmpeg');
      expect(told.text).not.toMatch(STACK_TRACE);
    }
  });

  it('tells what does not start from what is missing', async () => {
    mac.install('yt-dlp', 'echo 2026.12.12');
    mac.install('ffprobe', 'exit 134');
    const { code, text } = await mac.run('doctor.ts');
    expect(code).toBe(1);
    expect(text).toMatch(/^missing {2}deno, .*: not installed$/m);
    expect(text).toMatch(/^broken {3}ffmpeg, .*: it is on your Mac but does not start$/m);
    expect(text).toContain('\n\n  brew install deno\n  brew reinstall ffmpeg\n');
  });

  it('is happy with a complete Mac, and warns about an old yt-dlp', async () => {
    mac.install('deno', 'echo "deno 2.6.0 (stable)"');
    mac.install('yt-dlp', 'echo 2020.01.31');
    const { code, text } = await mac.run('doctor.ts');
    expect(code).toBe(0);
    expect(text).toContain('Your Mac is ready. Next: npm run sync');
    expect(text).toMatch(/later +yt-dlp.*2020\.01\.31 is \d+ days old.*brew upgrade yt-dlp/);
    expect(text).toMatch(
      /The music folder: .* holds 0 MB of 40\.0 GB\..* There is room for [\d.]+ GB more, about [\d,]+ songs\./,
    );
  });

  it('works out the age of a yt-dlp from its version', () => {
    const now = new Date('2026-12-22T10:00:00Z');
    expect(ytDlpAgeDays('2026.12.12', now)).toBe(10);
    expect(ytDlpAgeDays('2026.12.12.233012', now)).toBe(10);
    expect(ytDlpAgeDays('nightly', now)).toBeNull();
  });
});
