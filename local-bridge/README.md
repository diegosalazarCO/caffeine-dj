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

   It asks for the link and for the name of its crate, which is the folder the songs go in. Then it shows
   how much there is to download, and starts when you press Enter.

5. Play it:

   ```bash
   npm run studio
   ```

If your playlist is private, first set it to **Unlisted** on its site. New playlists often start private.

## After that

Open Terminal and go to the folder with `cd caffeine-dj`. Then:

| Paste              | To                                                                          |
| ------------------ | --------------------------------------------------------------------------- |
| `npm run sync`     | Download what is new in a playlist. It never downloads a track twice        |
| `npm run playlist` | See what a playlist holds and whether it fits, without downloading anything |
| `npm run studio`   | Play your playlists, on this Mac and on your iPhone. See "Play it"          |
| `npm run doctor`   | Check that your Mac has what it needs                                       |

- Press Ctrl and C to stop. Nothing is lost: the same command carries on where it was (a Mix goes on with
  other songs).
- For a playlist you already have, paste its link again and keep the name it suggests. A crate remembers only
  the last link you gave it.
- To skip the questions: `npm run sync -- "the link" "Friday Night"`. The link needs its quotes.

### How long a download takes

It is slow on purpose, so that the site does not block you. The first real download took 26 minutes for each
100 songs. That is two hours for 500 songs, and 22 hours for 5,000.

- Your Mac has to stay awake all that time. It does not fall asleep by itself while it downloads, but it
  does when you close the lid. Leave it open and plugged in.
- You do not have to do it in one go. Stop whenever you like, and carry on tomorrow.
- If the site asks for a pause, the download stops by itself and says so. Start it again an hour or two
  later.
- A YouTube playlist holds 5,000 songs at most. For more, use several playlists.

## Play it

`npm run studio` opens the app in your browser with all your songs in it. Leave the Terminal window open
while you listen. Ctrl and C stops the studio.

The first time, your Mac listens through every song to find its beat and its mood. That takes roughly 2 to 5
minutes for each 100 songs: 10 to 25 minutes for 500, and an evening for 5,000. This is an estimate, not yet
timed on a Mac. Terminal says when it starts and when it is done. You can play meanwhile, but a song joins the
moods only once it has been heard. Stop whenever you like: it does this once for each song, and carries on the
next time.

**On your iPhone** you need [Tailscale](https://tailscale.com), a free app that connects your own devices to
each other:

1. On the Mac, paste `brew install --cask tailscale-app`. It asks for the password of your Mac, and shows
   nothing while you type it. Open Tailscale and sign in. In its settings,
   under **CLI integration**, choose **Install Now**.
2. Give the Mac a short name in Tailscale, such as `studio`. Do this before the next step, because that
   name then becomes public for ever. Your music does not.
3. On the Tailscale website, under **DNS**, turn on **MagicDNS** and then **HTTPS Certificates**.
4. Install Tailscale on the iPhone, and sign in with the same account.
5. Start `npm run studio` again. It now also shows a few lines from Tailscale, and an address after "iPhone".
   Open that one in Safari, then choose Share and **Add to Home Screen**. If Tailscale says that Serve is not
   enabled, first open the link it shows on your Mac and allow it.

The first time, the address can take half a minute to open. After that it is quick.

- The music comes from your Mac, so the Mac has to stay on, with its lid open and the studio running.
- Only devices signed in to your Tailscale account can open the address.
- New downloads are started on the Mac, not on the phone.

**On other devices** in your Wi-Fi, such as a TV or a guest's phone: while the music plays, open **Settings** in the app and tap
**Broadcast**. Share the link it shows, open it on the other device and tap **Listen**. It plays a few seconds behind.
Whoever has the link and is in your Wi-Fi can listen until you tap **Stop**.

## Get the newest version

Stop the studio with Ctrl and C, paste this in the same folder, and start it again:

```bash
git pull
```

Your music stays where it is, and nothing has to be downloaded again. When the app has learned to listen
better, the studio goes through your songs once more by itself.

## What works

YouTube, YouTube Music, SoundCloud and Bandcamp. Not Spotify, Apple Music, Tidal or Deezer: their music
is encrypted. Copy that playlist to YouTube Music and use the new link.

Tracks of 10 minutes or more are left out, because the app keeps a whole track in memory.

A YouTube track that is already in another crate is left out too, so nothing is downloaded twice.

A YouTube **Mix** (its link has `list=RD`) never ends, and shows other songs each time it is opened. Sync
takes the first 50. Run the same link again and you get up to 50 new ones in the same crate, which is an
easy way to a big library.

What fails gets a second try at the end. If it fails again, the reason is in the list at the end.

The app shows clean names: "The Band - The Song (Official Video)" becomes "The Song" by "The Band". The
files keep their own.

## Your library

Your music is in the `DJ-Crates` folder of your home folder, one folder per playlist. It stops at 40 GB,
which is about 9,000 songs, or earlier when your Mac's own disk is full. `npm run doctor` says how
much still fits, and `npm run playlist` says whether a playlist does.

Nothing here ever deletes your music. You can delete any track yourself, and it will not come back by itself.
For YouTube that holds even when another playlist has it too. You can also give a crate's folder another name
in Finder.

**Latina.** Playlists whose names begin with `Latina - `, such as `Latina - Vallenato`, get a tile of their own beside the
moods. It plays only their songs. Give a playlist such a name when `npm run sync` asks for one. You can also change the name of its
folder later, but then your Mac has to listen to its songs again: start the studio anew and reload the page.

**Loops.** Once loops have been cut from your songs, the Remixer plays live with them. They are in the folder `.pads-3` inside
`DJ-Crates` and count for the 40 GB. Finder hides the folder until you press Command, Shift and the full stop. It is no
playlist, and no download changes or deletes it. The folders `.pads` and `.pads-2` beside it have the loops of older versions.
This version does not use them. To see whether the studio finds the loops, paste this in a second Terminal window while it runs:

```bash
curl -s http://localhost:8765/api/pads | head -c 100
```

`null` means that there are none. Then the Remixer plays its recorded remixes, as before. If there is a pack that cannot be used,
the window of the studio says so.

Changed your mind about a song? If it is still in the Trash, put it back from there. Otherwise run
`npm run sync` with the link of that one song, and keep the crate it suggests: the one the song was in. On
YouTube the link is under **Share**. A link with `list=` in it is a whole playlist, and leaves the song out.

To get everything in a crate again, delete its whole folder and sync once more. Only a song that you deleted
from another crate as well stays away. Do not do this with a Mix: it shows other songs each time, so the old
ones would be gone.

## When something goes wrong

A few private or deleted songs are normal in any playlist. If many fail, or a playlist will not open although
it plays in your browser, yt-dlp is out of date, because the sites change often:

```bash
brew upgrade yt-dlp
```

If something else is wrong, start with `npm run doctor`. It shows what is missing or does not start, and what
to paste.

## For developers

The rules are in the `local-bridge` skill. `npm test` needs ffmpeg but not yt-dlp:
`testing/yt-dlp-stand-in.ts` plays its part, and `testing/fake-mac.ts` gives each test its own programs,
library and ports. The beat comes from the analyser in `src/core`, the same one the scripts use.

The tests are many small files, because files run at the same time and the slowest one decides how long
`npm run check` takes. On 2026-12-30 each took under six seconds by itself on the owner's Mac. On a busy Mac
they take two to three times as long, and `pads.test.ts`, which writes thousands of files, took 10 to 13
seconds. What the files share is in `testing/`: `syncing.ts` runs a sync, `running-bridge.ts` the server and
`launcher.ts` the launcher.

Where it can, a test waits for what it wants to see, such as a line or a file, and not for a time. Some
fixed waits are left: 300 ms before a running sync is interrupted, 300 ms for the server to close the files
of phones that hung up, the tenth of a second that the stand-in for yt-dlp leaves around each error, and
the waits in the tests of the analyser's threads. Where the launcher itself waits, a test gives it less:
`STUDIO_ANSWER_S` is how long it waits for a studio to answer, and `STUDIO_SERVE_S` how long
`tailscale serve` gets to fail. Without them, or with anything that is not a number, it is two seconds and
one.
