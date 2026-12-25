# Sync

Contents: [arguments](#arguments) · [output](#output) · [running it](#running-it) · [long playlists](#long-playlists) · [measuring](#measuring) ·
[quota and lock](#quota-and-lock) · [preview](#preview) · [testing without a music service](#testing-without-a-music-service)

Ran with yt-dlp 2026.12.12 and ffmpeg 6.1 on Linux against synthetic files. The first real run on the owner's Mac was
on 2026-12-22, with version 1: 440 songs in 114 minutes, 4.3 MB each, nearly all of them WebM. The second try, the
stop when a site refuses and the long list are from later and have only met the stand-in.

## Arguments

`dir` must be absolute, or `home:` and `temp:` disagree about where it is.

```ts
export const syncArgs = (dir: string, urls: readonly string[]): string[] => [
  // Nothing from the owner's own yt-dlp config, and no fetching of arbitrary web pages.
  ...['--ignore-config', '--use-extractors', 'default,-generic', '--yes-playlist'],
  // Good Opus as it is, whatever file it comes in, otherwise the best audio there is. Nothing is re-encoded,
  // except WAV and AIFF, which become MP3.
  ...[
    '-f',
    'bestaudio[acodec=opus][abr>?80]/bestaudio[acodec!=opus]/bestaudio/best',
    ...['-x', '--audio-format', 'best'],
  ],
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
  ...['--', ...urls],
];
```

- **The format needs all four parts.** SoundCloud's Opus has 64 kbit/s. With the limit alone, `bestaudio` after it takes that
  Opus again where there is no AAC of 160 kbit/s, because yt-dlp prefers Opus among equals. On 2026-12-25 three songs there had
  AAC of 96 and 160 kbit/s and no Opus at all, but yt-dlp still asks for it. YouTube is not touched: of 1,260 Opus files in the
  library none is under 95 kbit/s. `yt-dlp.test.ts` lets the real yt-dlp choose, without a network.
- For YouTube, `urls` are the links of the listed tracks that are wanted, never the playlist's own. A Mix
  (`list=RD…`) has no end and changes: on 2026-12-22, two looks at one shared 16 of 50 tracks, so downloading
  by the playlist's link fetched other tracks than the preview showed. `listArgs` takes its first 50.
- That is also how `readOwned` leaves out tracks that another crate has or that the owner threw away: each crate has its
  own archive, so yt-dlp cannot know. Other sites still get the playlist's link, and can put one track in two crates.
- A deleted track that the owner wants back is in the crate's archive already, so that download goes without
  `--download-archive`. Tried with yt-dlp itself: the track comes back also when its old `.jpg` is still there.
- 5,000 links are 220 kB. macOS allows 1 MB of arguments and environment together, so they need no batch file.
- `--embed-thumbnail` fails on WebM. Keep the `.jpg` beside the track.
- `%(title).150B` cuts at 150 bytes without breaking a character. macOS allows 255 bytes per name.
- YouTube needs a JavaScript runtime. Homebrew's `yt-dlp` installs one (`deno`); `ffmpeg` is separate.

## Output

- `P|id|percent` is progress. `D|{json}` is a finished file, printed only once it is in its final place.
- Lines on stderr that start with `ERROR:` are tracks that failed. One failure makes the exit code 1 even
  when everything else worked, so report "38 added, 4 already there, 1 failed" and do not treat 1 as a
  broken run. A yt-dlp that crashes also ends with 1: if the last thing it wrote was
  `Traceback (most recent call last)`, call the rest "not reached", not failed. Code 2 means it refused an argument. With `-x`, `acodec` can be missing from the JSON; ask ffprobe if you need it.
- Private and deleted videos in a playlist are normal. Name them, keep going.
- **Skipped tracks print nothing at all**: ones already in the archive, longer than the limit, or over the size. A
  playlist with extended mixes would lose them without a word. So take the full list from the preview first, and at the
  end account for every entry: added, already there, too long, failed.

## Running it

```ts
const { PATH, HOME, LANG, TMPDIR } = process.env;
const child = spawn('yt-dlp', syncArgs(dir, url), {
  shell: false,
  stdio: ['ignore', 'pipe', 'pipe'],
  env: { PATH, HOME, LANG, TMPDIR } as NodeJS.ProcessEnv,
});
```

```ts
// Straight after spawn, before any await. Otherwise a missing yt-dlp crashes Node instead of being reported.
const exited = new Promise<number | null>((resolve, reject) => {
  child.on('error', reject);
  child.on('close', resolve);
});
exited.catch(() => {}); // still handled where it is awaited
```

Read both outputs by line, splitting only at `\n` (`eachLine` in `local-bridge/programs.ts`). Node's `readline`
also ends a line at a lone `\r`, and yt-dlp writes `ERROR: \r[download] Got error: … Giving up after 10 retries`
when a connection breaks, so the reason would be lost. Ignore a line whose JSON is cut off.

For each `D|` line: check the quota and hand the file to the `Measurer`. The sync itself is over when the last
download is. Only the command in the terminal then waits for the measuring, because it ends with the program.

## Long playlists

The owner wants 5,000 songs, which is also the most a YouTube playlist holds. At the measured 15.5 seconds a track that
is 22 hours and 22 GB. Do not go faster: it is 230 an hour, and yt-dlp's wiki, as remembered and not checked here, puts
YouTube's limit for a visitor without an account near 300.

- What failed gets one more try at the end of the same sync. In the first real run 5 of 575 failed, and all 5 worked in
  a second run. Seven others were no longer on YouTube.
- When a site refuses, every further request makes it worse. After three refusals with no track in between, the sync
  stops as `blocked` and says to wait. YouTube's refusal can start with `Video unavailable`, which must not be read as
  a deleted video. Its wording in the tests is from memory: correct it after the first real one.
- Counting the space of 10,000 files takes most of a second. It happens after each track and every ten seconds, never
  twice at once. The reserve in `hasRoom` covers what arrives in between.
- Tried with the stand-in: 5,000 tracks listed, stopped after 2,278, and the other 2,722 fetched by the next run, in
  135 MB of memory.

## Measuring

`Measurer` in `local-bridge/measure.ts` is the only way to an analysis, for the sync, the pass at studio start and
the listener who opens a song.

- `backgroundAnalyser` keeps a thread for the next song, so what a module reads or works out at its top serves many
  songs. A damaged file is an ordinary answer. A thread that dies takes only its own song with it, and one with
  nothing to do for ten seconds ends, because it holds some 40 to 80 MB.
- Up to four files at a time, and two cores left free. A song somebody wants to hear goes first
  and may use one of the free cores. Otherwise it first waits for another song to be through, about as long again.
- A file is in line only once. Whoever asks for it again gets the same promise.
- The studio's window says how many songs are to be measured, when that is done, and why one could not be.
- One bad file must not end the pass. yt-dlp never visits an archived track again, so each sync and each studio start
  also measures every file the cache does not know, or knows from an older `ANALYSER_VERSION`.
- The cache grows by one line for each result, which takes under a millisecond. With 5,000 beat maps it has some 50 to
  80 MB, and writing all of that each time held up the server for half a second.
- A sync and the studio can run side by side. Each reads only what is new at the end of the file. Adding a line and
  tidying up happen under a lock, because a line added to a file that is just being replaced would be lost.
- An empty line comes before each result, so that one cut off by a kill spoils no other. 28 kills of two programs that
  wrote at the same time lost nothing that had been stored.
- `tidy` runs before each pass, and writes the file anew once more than half of its lines are out of date, as after a
  new `ANALYSER_VERSION`.
- A cache that cannot be written is not the fault of a track. Say why, and keep the results in memory.
- `decodeMonoWithLog` measures the loudness and decodes for the analyser in one run of ffmpeg. The samples and numbers
  are the same as from two runs, for 1.9 instead of 2.9 seconds of processor time per four minutes of Opus. The loudness
  is that of the untouched channels, and the samples are their mean: `-ac 1` to floats makes most stereo 3 dB louder.
- Ctrl-C ends the workers, at the latest when the ffmpeg in progress is through, about a second.

## Quota and lock

Count allocated blocks (`stat.blocks * 512`), not file sizes, and count a hard-linked file once. Files can
vanish while you count, so ignore a failed `lstat`.

**The lock is a port, not a file.** A lock file let two syncs through in half of the runs where they started together
over a stale file. Only one program can listen on a port, and the system frees it after any crash:

```ts
/** Resolves to a release function, or null when another sync is running. */
export function acquireSyncLock(port = 8764): Promise<(() => void) | null> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', (error: NodeJS.ErrnoException) =>
      error.code === 'EADDRINUSE' ? resolve(null) : reject(error),
    );
    server.listen({ port, host: '127.0.0.1', exclusive: true }, () =>
      resolve(() => server.close()),
    );
  });
}
```

`createServer` is from `node:net`. The lock ports are fixed and do not follow `PORT`: with ports worked out from it,
two writers on different ports lost half the cache.

## Preview

`yt-dlp --ignore-config --flat-playlist -J -- "$URL"` lists `.title` and `.entries[]` with `id`, `title` and
`duration` in one request, without downloading. The address of a single track answers without `entries`. Show the
count and an estimate (1 MB a minute, measured) against the space left before starting.

## Testing without a music service

1. Synthesise a few tracks with `encodeWav` or ffmpeg's `aevalsrc`: WebM Opus, Ogg Opus, M4A, MP3 and one
   video, with awkward titles (`AC/DC`, a leading dot, a leading dash, an emoji, `$(touch x)`, 300 letters).
2. Put them in an RSS feed, add one link that returns 404, and serve the folder on `127.0.0.1`.
3. Run with `--use-extractors default` for this test only, since a feed needs the generic extractor.

Expect: WebM, WebM, M4A, MP3 and WebM without video; exit code 1 for the missing one; nothing downloaded on
a second run; and no file created by any title. `npm test` uses a stand-in script that prints the same
lines, so it needs no yt-dlp.
