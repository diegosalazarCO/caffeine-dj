---
name: local-bridge
description: The Mac-only side of caffeine-dj - downloading a playlist with yt-dlp and ffmpeg, the DJ-Crates library, the 20 GB quota, the server that streams it to the phone, start-studio.sh and Tailscale. Use for any work in local-bridge/, for "download my playlist", sync errors, a track missing from the crate, range requests, studio mode, or getting the iPhone to reach the Mac.
---

# Local bridge

Runs on the owner's Mac and nowhere else. It starts programs with the owner's permissions and a browser
can reach it, so it treats every request as hostile.

**In a cloud session or CI, never contact a music service.** Test against audio you synthesise with
ffmpeg, served from `127.0.0.1`, and a stand-in for `yt-dlp`. The project's cloud environment has neither
`yt-dlp` nor network access to those services, on purpose.

| Read                                         | For                                                                    |
| -------------------------------------------- | ---------------------------------------------------------------------- |
| [references/sync.md](references/sync.md)     | yt-dlp arguments, reading its output, measuring, crate names and order |
| [references/server.md](references/server.md) | Routes, range requests, request guard, name checks                     |
| `local-bridge/start-studio.sh`               | The launcher. Its traps are in mac.md                                  |
| [references/mac.md](references/mac.md)       | What the owner installs and does once, and Tailscale                   |

## What the owner types

| Command                                  | Does                                                                                                                                       |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run doctor`                         | Checks Node, yt-dlp, ffmpeg, disk space and Tailscale, and says how to fix each one                                                        |
| `npm run sync -- <playlist-url> <crate>` | Downloads what is new, analyses it, reports added, already there and failed                                                                |
| `npm run studio`                         | Keeps the Mac awake, serves the app and library, opens it in the browser, prints the phone's address. Run twice, it only opens the browser |

These are the product for the owner. Each failure needs a sentence that says what to do next, because
yt-dlp breaks whenever YouTube changes, and the usual fix is `brew upgrade yt-dlp`.

## Decisions

- **Sources.** YouTube, YouTube Music, SoundCloud and Bandcamp. Spotify, Apple Music, Tidal and Deezer are
  encrypted and yt-dlp does not support them. Recognise those links and say so plainly: "Spotify playlists
  cannot be downloaded. Copy it to YouTube Music and use that link."
- **Format.** Opus in a WebM file, copied without re-encoding whenever the source is already Opus. M4A and
  MP3 stay as they are. Not Ogg, the PRD's choice: Safari misreads Ogg Opus durations (WebKit bug 293310)
  and older iPhones cannot open it. Changing the container was measured not to move the audio by a single
  sample. Cover art goes beside the file as `.jpg`, because WebM cannot embed it.
- **Server.** Plain `node:http`, no framework. Six routes do not need one, and framework stream helpers
  leaked file handles in testing when a phone hung up mid-song.
- **Same origin.** The bridge serves the built site and the library together, so there are no CORS headers
  to get wrong. It listens on `127.0.0.1` only; Tailscale is the way in from the phone.
- **One sync at a time**, held by a port rather than a lock file. See `references/sync.md`.
- **Quota.** 20,000,000,000 bytes counting everything under the library. Amber at 18 GB. Check before each
  sync, after each track and on a timer, then stop yt-dlp with `SIGINT` so it cleans up. Never delete the
  owner's files.
- **Who may sync.** The Mac only, until the owner says the phone may too. `StudioStatus.maySync` tells the site.
- **Which crate.** A playlist without a crate name goes to the crate it already fills, whatever that is called, and
  otherwise to one with its title, numbered if another playlist has it. `chooseCrate` decides, also for what
  `npm run sync` suggests.

## Library on disk

```text
~/DJ-Crates/                      DJ_CRATES overrides it
├── bpm-cache.json                analysis per file
└── Friday Night/                 one crate per playlist
    ├── .playlist.json            the playlist's address, and the ids of its tracks in order
    ├── .download-archive.txt     ids already fetched, so a second run downloads nothing
    ├── .incoming/                unfinished downloads
    ├── Title [id].webm
    └── Title [id].jpg
```

- Key the cache by crate and file name in Unicode NFC, and re-analyse when size, modification time or the
  analyser's `version` changes. macOS stores accented names in a different form from the one people type.
- Our own two JSON files go through `replaceFile`: a temporary file, then a rename.
- A crate lists its tracks in the order of the playlist, and what is not in it after that by name. Every sync writes
  `.playlist.json` before the first download, so a sync that ends early leaves the right order. Crates from before
  that file exist: they are listed by name until their next sync, and `chooseCrate` knows them by their archive.
- Ignore names starting with a dot (`.DS_Store`, `._Title.webm`) and symbolic links.
- The analysis is the core's, run on `decodeMono` from `shared/ffmpeg.ts`, with loudness from ffmpeg's
  `ebur128=peak=true:dualmono=true` (without `dualmono`, mono files read 3 LU too quiet). Digital silence measures
  minus infinity, which JSON turns into `null`. The browser and the Mac must
  agree on where a beat is, so never write a second analyser here.
- Types and validators for the API live in `src/core/bridge-api.ts`, so the site and the bridge cannot
  drift apart.

## Security rules, each with a test

1. Start programs with an argument array, never a shell string, with `--` before the URL and only `PATH`,
   `HOME`, `LANG` and `TMPDIR` in their environment.
2. Accept only `https` URLs on the listed hosts. Pass `--ignore-config` and `--use-extractors
default,-generic`, or yt-dlp will fetch any address it is given, including ones inside the home network.
3. Check the `Host` header against a short list. That stops a hostile website from reaching the bridge
   through DNS tricks.
4. Every write needs an allowed `Origin` and `Content-Type: application/json`.
5. Never take a file path from a request. Tracks have opaque ids; crate names pass `normalizeCrateName`. An
   address read back from `.playlist.json` passes `checkPlaylistUrl` again.
6. Never use Tailscale Funnel, which would publish the library to the internet. Refuse to start if it is
   on, and refuse any request that carries `Tailscale-Funnel-Request`.

## Before you finish

`npm run check`, `shellcheck local-bridge/*.sh`, then list what only the Mac can prove: a real playlist,
the lid closing (it still sleeps, `caffeinate` cannot prevent that), Tailscale, and playback on the phone.
