# Sync

Contents: [arguments](#arguments) · [output](#output) · [running it](#running-it) · [quota and lock](#quota-and-lock)
· [preview](#preview) · [testing without a music service](#testing-without-a-music-service)

Ran with yt-dlp 2026.12.12 and ffmpeg 6.1 on Linux against synthetic files. Not yet run on a Mac or against
a real playlist.

## Arguments

`dir` must be absolute, or `home:` and `temp:` disagree about where it is.

```ts
export const syncArgs = (dir: string, url: string): string[] => [
  // Nothing from the owner's own yt-dlp config, and no fetching of arbitrary web pages.
  ...['--ignore-config', '--use-extractors', 'default,-generic', '--yes-playlist'],
  // Opus as it is, whatever file it comes in, otherwise the best audio there is. Nothing is re-encoded.
  ...['-f', 'bestaudio[acodec=opus]/bestaudio/best', '-x', '--audio-format', 'best'],
  ...['--remux-video', 'opus>webm/ogg>webm'],
  ...['--embed-metadata', '--write-thumbnail', '--convert-thumbnails', 'jpg'],
  // A title that starts with a dot would become a hidden file.
  ...['--replace-in-metadata', 'title', String.raw`^[.\s]+`, ''],
  // No live streams, and nothing longer than the player accepts.
  ...['--match-filters', '!is_live & duration<?600', '--max-filesize', '200M'],
  ...[
    '--download-archive',
    path.join(dir, '.download-archive.txt'),
    '--no-overwrites',
    '--no-mtime',
  ],
  ...['-P', `home:${dir}`, '-P', `temp:${path.join(dir, '.incoming')}`],
  ...['-o', '%(title).150B [%(id)s].%(ext)s'],
  // Slow enough not to be blocked.
  ...['--sleep-requests', '0.75', '--sleep-interval', '5', '--max-sleep-interval', '10'],
  ...['--progress', '--newline', '--progress-delta', '1'],
  ...['--progress-template', 'download:P|%(info.id)s|%(progress._percent_str)s'],
  ...['--print', 'after_move:D|%(.{id,title,artist,uploader,duration,filepath,webpage_url})j'],
  ...['--', url],
];
```

- `--embed-thumbnail` fails on WebM. Keep the `.jpg` beside the track.
- `%(title).150B` cuts at 150 bytes without breaking a character. macOS allows 255 bytes per name.
- YouTube needs a JavaScript runtime. Homebrew's `yt-dlp` installs one (`deno`); `ffmpeg` is separate.

## Output

- `P|id|percent` is progress. `D|{json}` is a finished file, printed only once it is in its final place.
- Lines on stderr that start with `ERROR:` are tracks that failed. One failure makes the exit code 1 even
  when everything else worked, so report "38 added, 4 already there, 1 failed" and do not treat 1 as a
  broken run. With `-x`, `acodec` can be missing from the JSON; ask ffprobe if you need it.
- Private and deleted videos in a playlist are normal. Name them, keep going.

## Running it

```ts
const { PATH, HOME, LANG, TMPDIR } = process.env;
const child = spawn('yt-dlp', syncArgs(dir, url), {
  shell: false,
  stdio: ['ignore', 'pipe', 'pipe'],
  env: { PATH, HOME, LANG, TMPDIR } as NodeJS.ProcessEnv,
});
```

Read stdout by line. For each `D|` line: check the quota, analyse the file, add it to the cache, then write
the cache to `bpm-cache.json.tmp` and rename it over the old one, so a crash cannot leave half a file.
Analyse while the next track downloads; the pauses between downloads are long enough.

## Quota and lock

Count allocated blocks (`stat.blocks * 512`), not file sizes, and count a hard-linked file once. Files can
vanish while you count, so ignore a failed `lstat`.

```ts
export async function acquireLock(file: string): Promise<(() => Promise<void>) | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const handle = await open(file, 'wx');
      await handle.writeFile(String(process.pid));
      await handle.close();
      return () => unlink(file).catch(() => {});
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      const pid = Number(await readFile(file, 'utf8').catch(() => ''));
      if (pid > 0 && isAlive(pid)) return null;
      await unlink(file).catch(() => {}); // left behind by a crash
    }
  }
  return null;
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}
```

## Preview

`yt-dlp --ignore-config --flat-playlist -J -- "$URL"` lists `.title` and `.entries[]` with `id`, `title` and
`duration` in one request, without downloading. Show the count and an estimate (about 1.2 MB a minute)
against the space left before starting.

## Testing without a music service

1. Synthesise a few tracks with `encodeWav` or ffmpeg's `aevalsrc`: WebM Opus, Ogg Opus, M4A, MP3 and one
   video, with awkward titles (`AC/DC`, a leading dot, a leading dash, an emoji, `$(touch x)`, 300 letters).
2. Put them in an RSS feed, add one link that returns 404, and serve the folder on `127.0.0.1`.
3. Run with `--use-extractors default` for this test only, since a feed needs the generic extractor.

Expect: WebM, WebM, M4A, MP3 and WebM without video; exit code 1 for the missing one; nothing downloaded on
a second run; and no file created by any title. `npm test` uses a stand-in script that prints the same
lines, so it needs no yt-dlp.
