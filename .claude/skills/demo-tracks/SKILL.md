---
name: demo-tracks
description: Which songs caffeine-dj's public demo may bundle, how to prove their licence, and how to encode, measure, credit and list them. Use when choosing, adding, replacing or re-encoding anything in public/demo-tracks, editing demo-manifest.json or CREDITS.md, or answering whether a song may be used.
---

# Demo tracks

A stranger opens the demo, taps a mood and should want to hear more. The owner's brief: at least eight songs with
character, heavy, electronic and melancholic, that show what the moods do. Covers of old tunes and anonymous stock music
turned out boring, however well they mix.

## Two rights, both must be free

A song you hear has two owners, and a licence on one says nothing about the other.

1. **The composition**: by whoever made the recording, or old enough to belong to everyone (its maker died more than 70 years
   ago). A band can put CC BY on its cover of a modern hit, but it cannot give away the songwriter's rights. The same goes for a
   sample of somebody else's song.
2. **The recording**: under one of the licences in `scripts/licenses.ts`, granted by whoever made it.

| Licence         | Allowed | Because                                                                          |
| --------------- | ------- | -------------------------------------------------------------------------------- |
| CC0, BY         | Yes     | With a credit                                                                    |
| SA              | Yes     | Our cut of the song gets the same licence, and `CREDITS.md` says so              |
| NC              | Yes     | As long as the demo earns nothing: no advertising, no price, no sponsor          |
| ND              | No      | Every mix is a change                                                            |
| No such licence | No      | The repository and the page are public. Nobody can take that risk for the artist |

Famous versions are hardly ever free. Few big names share recordings themselves: Nine Inch Nails did with two albums in 2008.

**Do not trust the label alone.** The Internet Archive holds famous commercial recordings that strangers marked
CC0, The Animals' 1964 single among them. Confirm that the uploader is the performer: their own site or artist
page, a matching name, other recordings of theirs. If you cannot confirm it, leave it out. Leave out AI-generated
recordings too, because nobody can say who may license them. Our own songs in the demo's Remixer are the exception, by the owner's
word: guitars made with Suno or Magenta from our own notes, credited as such.

## The loops of the demo's Remixer

`public/demo-pads/` holds `pack.json` and its loops, at most 40 MB. `scripts/check-guardrails.ts` lets in only files that the pack lists, of songs
and effects that `scripts/demo-pads.ts` names by id, and that `CREDITS.md` names in double quotes. They are made in
`~/DJ-Packs/demo/home/DJ-Packs/remixer` on the owner's Mac: `demo_pack.py` holds the plan of the
bars, `keys.py` finds the key of each song at each tempo, `go.sh` renders and reports, `publish.py` copies. Then run
`npm run score-jam -- public/demo-pads/pack.json`. It misses the limits on repetition, which are made for hundreds of songs, but
`broken rules` must be 0. What may go in is in `docs/decisions.md` under "The Remixer in the demo".

## What mixes well

- Drums and a steady tempo, so that one tempo fits the whole cut. A song played by hand strays by 10 to 15 ms at best.
- 40 to 66 bars, about a minute and a half to two, that hold the best part of the song.
- **Drums on both sides of every mix.** Print the level of each bar, and of its bass. A break in the first 8 bars, or in the 8 after
  `mixOutBar`, left holes of 6 to 13 LU. Move the cut or the cue, and let the break come when the song is alone.
- Neighbours in the set within 10 % in tempo, directly or at half or double speed. Let one or two others show off the cuts.
- Contrast between neighbours, and no artist twice in a row or more than three times in the set.

## Moods

- `demo-tracks.ts` lets the ears of the Mac hear all of each cut, every 3 seconds. Five moments, as for the owner's library, are too few
  for a minute and a half: one song jumped from Party to Heavy with another cut.
- Every tile of the demo needs two songs or more, and `DEMO_MOODS` in `src/app/demo.ts` names the tiles. A test compares it with
  the manifest. No song that was measured in December 2026 was convincingly Sunny, so there is no such tile.
- Within a mood the session chooses the order itself, by tempo and key.

## Adding one

1. Download the best version the performer offers to a temporary folder outside the repo. Save the page address
   and the exact licence wording.
2. Add a recipe to `scripts/demo-set.ts`: address and sha256 of the original, trim, gain, tempo, first beat and cues. The key is measured.
   Work out the grid on the **encoded** file, because that is what visitors receive.
3. Run `node scripts/demo-tracks.ts <folder with the originals>`. It rebuilds the audio and `demo-manifest.json`, and
   stops if an original is a different file or a peak between samples passes -1 dBTP. Encoding raises peaks:
   one song went from under 0 to +0.9 dBTP, and another cut of the same song needs another gain. All songs have to fit in
   20,000,000 bytes together, at 112 kbps, and the first one should be among the smallest.
4. Check the grid with `beatErrors` in `scripts/grid-check.ts`: the median beat within 10 ms of an attack in every 30 s.
   If it is more, look at single beats before moving the grid. In _Bust This Bust That_ the claps come 19 ms early and the kicks are right.
   Do not use `beats.spreadMs` of `listen.ts` for this: on these songs it was 30 ms off on grids that are right.
5. Choose the cues by looking at the spectrogram, then run `src/app/demo-set.test.ts`. It plays the set through the
   real session and fails if the best part of a song is never heard alone. Visitors judge the app by these three
   numbers: where to come in, the most exciting downbeat, and where to leave.
6. Render the set in all three styles with `npm run render-set` and measure each mix with `listen`. Delete `dist/` first: the server looks
   there before it looks in `public/` or `--folder`, so an old build plays the old songs. Check that the times of the mixes are new.
7. Add the credit to `CREDITS.md`, then run `npm run guard`.

## Manifest

```json
{
  "tracks": [
    {
      "id": "discipline",
      "file": "demo-tracks/discipline.webm",
      "title": "Discipline",
      "artist": "…",
      "genre": "Industrial rock",
      "license": "CC-BY-NC-SA-3.0-US",
      "licenseUrl": "https://creativecommons.org/licenses/by-nc-sa/3.0/us/",
      "sourceUrl": "https://…",
      "analysis": {}
    }
  ]
}
```

`license` is a key of `LICENSES` in `scripts/licenses.ts`. `analysis` is the core's `TrackAnalysis`, with `sound` for the moods. `file` is relative,
because the site lives under `/caffeine-dj/`.

## Credit

Every licence but CC0 asks for credit where people can see it, so it appears in the crate drawer as well as in `CREDITS.md`:

> "Title" by Artist, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Source: address.
> Changes: cut to 1:34, level lowered, fades added, re-encoded. (For SA:) The edited file is under the same licence.

Credit CC0 tracks the same way. Nobody has to, and it is right.
