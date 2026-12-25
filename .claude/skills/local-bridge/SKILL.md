---
name: local-bridge
description: The Mac-only side of caffeine-dj - downloading a playlist with yt-dlp and ffmpeg, the DJ-Crates library, the 40 GB quota, the server that streams it to the phone, start-studio.sh and Tailscale. Use for any work in local-bridge/, for "download my playlist", sync errors, a track missing from the crate, range requests, studio mode, or getting the iPhone to reach the Mac.
---

# Local bridge

Runs on the owner's Mac and nowhere else. It starts programs with the owner's permissions and a browser
can reach it, so it treats every request as hostile.

**In a cloud session or CI, never contact a music service.** Test against audio you synthesise with
ffmpeg, served from `127.0.0.1`, and a stand-in for `yt-dlp`. The project's cloud environment has neither
`yt-dlp` nor network access to those services, on purpose.

| Read                                         | For                                                                    |
| -------------------------------------------- | ---------------------------------------------------------------------- |
| [references/sync.md](references/sync.md)     | yt-dlp arguments, reading its output, long playlists, measuring, quota |
| [references/server.md](references/server.md) | Routes, range requests, request guard, name checks                     |
| `local-bridge/start-studio.sh`               | The launcher. Its traps are in mac.md                                  |
| [references/mac.md](references/mac.md)       | What the owner installs and does once, and Tailscale                   |

## What the owner types

| Command                                  | Does                                                                                                                                       |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run doctor`                         | Checks that Node, yt-dlp, deno and ffmpeg are there and start, the disk space and Tailscale, and says how to fix each one                  |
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
- **Server.** Plain `node:http`, no framework. Ten routes do not need one, and framework stream helpers
  leaked file handles in testing when a phone hung up mid-song.
- **Same origin.** The bridge serves the built site and the library together, so there are no CORS headers
  to get wrong. It listens on `127.0.0.1` only; Tailscale is the way in from the phone.
- **Broadcast** (`broadcast.ts`) is the one exception: a second server on `BROADCAST_PORT`, bound to the Mac's address in the home network, there
  only while a broadcast runs. It serves `listen.html` and the live MP3 under a random code, and 404 for everything else. Never add a route
  of the library to it. See `references/server.md`.
- **One sync at a time**, held by a port rather than a lock file. See `references/sync.md`.
- **Quota.** 40,000,000,000 bytes counting everything under the library, room for the owner's goal of 5,000 songs and
  more. It counts as nearly full from 90 %. The Mac's own free disk counts too. Check before each
  sync, after each track and on a timer, then stop yt-dlp with `SIGINT` so it cleans up. Never delete the
  owner's files.
- **Who may sync.** The Mac only, until the owner says the phone may too. `StudioStatus.maySync` tells the site.
- **Which crate.** A playlist without a crate name goes to the crate it already fills, whatever that is called, and
  otherwise to one with its title, numbered if another playlist has it. `chooseCrate` decides, also for what
  `npm run sync` suggests. The owner may give a folder any name in Finder, so the rules for names hold only for new
  crates: `findCrate` looks among the folders first.

## Library on disk

```text
~/DJ-Crates/                      DJ_CRATES overrides it
├── bpm-cache.jsonl               analysis per file, one line each
├── .pads-3/                      loops of the live Remixer: pack.json and <id>.webm. No crate
├── .pads-3-new/                  the next ones while they are being made. Never served
└── Friday Night/                 one crate per playlist
    ├── .playlist.json            the playlist's address
    ├── .download-archive.txt     ids already fetched, so a second run downloads nothing
    ├── .incoming/                unfinished downloads
    ├── Title [id].webm
    └── Title [id].jpg
```

- Key the cache by crate and file name in Unicode NFC, and re-analyse when size, modification time or the
  analyser's `version` changes. macOS stores accented names in a different form from the one people type.
- Every sync of a playlist writes `.playlist.json` before the first download. The owner's first twelve crates are from
  before that file. `chooseCrate` knows such a crate by its title or its archive: an ordinary playlist by most of its
  tracks, a Mix by the song it was made from, which its link ends with and which was downloaded first.
- **Mixes are the normal case**: 11 of those 12. A Mix shows others each time, so never recognise it by its tracks.
  `isMix` goes out with its crate, because "get new songs" always finds up to 50 there.
- A song the owner threw away stays away, whichever playlist shows it. `readOwned` therefore reads the archives of all
  crates and not only their files. A deleted crate folder takes its archive along, and its songs may come back.
- The way back for one song is its own link (`Playlist.isTrack`). Then `readOwned` counts nothing as removed,
  `chooseCrate` suggests the crate the song was in, and that crate keeps the address of its playlist. Only a new
  crate takes the song's address, or it would pass for an old crate of the song's Mix. An archive is never rewritten:
  the first line of an old one tells which Mix fills the crate.
- Go by the address and not only by the answer: yt-dlp gives one video for `watch?v=…&list=…` when YouTube does not
  show it the list, and that is nobody asking for the song.
- The order of a playlist is not kept: the owner picks moods and not playlists. A crate lists its tracks by name.
- The `[id]` in a file name is what the site calls the song, and goes out as `songId`, so that the app knows a song
  that is in two playlists. YouTube's ids have 11 characters and those of SoundCloud and Bandcamp are plain numbers,
  so nothing is added to keep the sites apart. Only `readName` decides what an id is: "Song [Live].mp3" has none.
- `cleanSongName` makes the names for the site. The cache keeps the tags as they are and the files are never renamed, so
  a better rule needs no new measuring. Many uploaders write "The Song - The Band". `Musicians`, everybody whose own
  uploads are in the library, tells which of the two is the band; without them the first one counts as the band.
- Write a whole file with `replaceFile`: a temporary file, then a rename.
- Ignore names starting with a dot (`.DS_Store`, `._Title.webm`) and symbolic links. `openFile` opens no link either, and
  `sendFile` uses it.
- The analysis is the core's, run on the samples of `decodeMonoWithLog` from `shared/ffmpeg.ts`, with loudness from ffmpeg's
  `ebur128=peak=true:dualmono=true` (without `dualmono`, mono files read 3 LU too quiet). Digital silence measures
  minus infinity, which JSON turns into `null`. The Mac and the scripts must
  agree on where a beat is, so never write a second analyser here.
- Types and validators for the API live in `src/core/bridge-api.ts`, so the site and the bridge cannot
  drift apart. Those of the loops are in `src/core/jam/loops.ts`.

## Loops of the live Remixer

The number in the name is the version of the pack. A page of the version before cannot read this one, so the folders `.pads` and `.pads-2` may stay beside it and are never read.
A tool outside this repository cuts them and writes `.pads-3`. Here only `pads.ts` knows the folder, and it only reads.

- `GET api/pads` answers `pack.json` as it is. `null` with 200 means that there is none, or none that `parsePack` can use, and
  then the studio's window says so. A 404 would look like a broken Mac to the site. A music folder that is gone is a 500 with a
  sentence, so the phone tries again instead of going back to the recorded remixes.
- `GET api/pads/:id` answers a sound, only for an id that `parsePack` finds in the pack. It goes out as `immutable`, so a phone
  keeps it for a year and never asks again. That is right only because the id is a hash of the file: **another content needs
  another id**. Tracks can be replaced under their id, and keep `no-cache`.
- The pack is read again when the inode, size or date of `pack.json` changes. So a new one is written to `.pads-3-new` and
  renamed. A rename cannot replace a folder with files in it: move the old one away first, then rename, then delete it.
- `.pads-3` has to be a real folder. Behind a link it would escape the quota, so it counts as no pack.
- The dot keeps it out of `listCrates`, and with that out of the crates, the measuring and every sync. The quota counts it.
  `pads.test.ts` proves each of these. No crate can be called `.pads-3`, because a new name starts with a letter or a number.

## Security rules, each with a test

1. Start programs with an argument array, never a shell string, with `--` before the URL and only `PATH`,
   `HOME`, `LANG` and `TMPDIR` in their environment.
2. Accept only `https` URLs on the listed hosts. Pass `--ignore-config` and `--use-extractors
default,-generic`, or yt-dlp will fetch any address it is given, including ones inside the home network.
3. Check the `Host` header against a short list. That stops a hostile website from reaching the bridge
   through DNS tricks.
4. Every write needs an allowed `Origin` and `Content-Type: application/json`.
5. Never take a file path from a request. Tracks have opaque ids, and a loop has to be in the pack. A crate name is
   that of a folder `listCrates` has found, or passes `normalizeCrateName`. An address read back from `.playlist.json`
   passes `checkPlaylistUrl` again.
   No answer contains a path of the Mac either, so a `Problem` that the page can show names none.
6. Never use Tailscale Funnel, which would publish the library to the internet. Refuse to start if it is
   on, and refuse any request that carries `Tailscale-Funnel-Request`.

## Before you finish

`npm run check`, `shellcheck local-bridge/*.sh`, then list what only the Mac can prove: a real playlist,
the lid closing (it still sleeps, `caffeinate` cannot prevent that), Tailscale, and playback on the phone.
