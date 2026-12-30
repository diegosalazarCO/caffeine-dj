// npm run doctor as the owner runs it: a separate program, on a Mac that lacks this or that.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ytDlpAgeDays } from './checks.ts';
import { FakeMac, LINK, STACK_TRACE } from './testing/fake-mac.ts';

let mac: FakeMac;
vi.setConfig({ testTimeout: 30_000 });

beforeEach(() => (mac = new FakeMac()));
afterEach(() => mac.destroy());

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
