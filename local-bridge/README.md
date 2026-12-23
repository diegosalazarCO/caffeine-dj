# Your music, on your Mac

This folder downloads a playlist to your Mac and lets caffeine-dj play it. It runs on your Mac and
nowhere else.

## The first time

1. Open **Terminal**: press Command and Space, type `terminal`, press Enter.

2. Install **Homebrew**, which installs everything else. Open [brew.sh](https://brew.sh), copy the
   command it shows, paste it in Terminal and press Enter. It asks for your Mac's password, and shows
   nothing while you type it. When it ends it may print two or three lines under "Next steps": paste
   those too.

3. Paste this. It takes a few minutes.

   ```bash
   brew install node yt-dlp ffmpeg && git clone https://github.com/diegosalazarCO/caffeine-dj.git && cd caffeine-dj && npm run doctor
   ```

   The last lines say whether your Mac is ready, and what to paste if it is not.

4. Copy the playlist's link from your browser, then:

   ```bash
   npm run sync
   ```

   It asks for the link and a name, shows how much there is to download, and starts when you press Enter.

If your playlist is private, first set it to **Unlisted** on its site. New playlists often start private.

## After that

Open Terminal and go to the folder with `cd caffeine-dj`. Then:

| Paste              | To                                                                          |
| ------------------ | --------------------------------------------------------------------------- |
| `npm run sync`     | Download what is new in a playlist. It never downloads a track twice        |
| `npm run playlist` | See what a playlist holds and whether it fits, without downloading anything |
| `npm run studio`   | Not finished: opens the app from your Mac, but only with the demo songs     |
| `npm run doctor`   | Check that your Mac has what it needs                                       |

- It downloads slowly on purpose, so that the site does not block you: a few tracks a minute.
- Press Ctrl and C to stop. Nothing is lost: the same command carries on where it was.
- A laptop goes to sleep when you close it. The download waits, and may need starting again.
- To skip the questions: `npm run sync -- "the link" "Friday Night"`. The link needs its quotes.

## What works

YouTube, YouTube Music, SoundCloud and Bandcamp. Not Spotify, Apple Music, Tidal or Deezer: their music
is encrypted. Copy that playlist to YouTube Music and use the new link.

Tracks of 10 minutes or more are left out, because the app keeps a whole track in memory.

A YouTube track that is already in another crate is left out too, so nothing is downloaded twice.

A YouTube **Mix** (its link has `list=RD`) never ends, and changes each time it is opened. Sync takes the
first 50 tracks it shows. Run it again and you get up to 50 more.

## Your library

Your music is in the `DJ-Crates` folder of your home folder, one folder per playlist. It stops at 20 GB,
which is about 4,000 tracks.

Nothing here ever deletes your music. You can delete any track yourself, and it will not come back. To
get everything in a crate again, delete its whole folder and sync once more.

## When something goes wrong

At the end, every track that failed is listed with the reason. A few private or deleted ones are normal
in any playlist. If many fail, or a playlist will not open although it plays in your browser, yt-dlp is
out of date, because the sites change often:

```bash
brew upgrade yt-dlp
```

## For developers

The rules are in the `local-bridge` skill. `npm test` needs ffmpeg but not yt-dlp:
`testing/yt-dlp-stand-in.ts` plays its part, and `testing/fake-mac.ts` gives each test its own programs,
library and ports. Beat analysis goes in `beat.ts`, once the core has an analyser.
