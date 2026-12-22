---
name: demo-tracks
description: Which songs caffeine-dj's public demo may bundle, how to prove their licence, and how to encode, measure, credit and list them. Use when choosing, adding, replacing or re-encoding anything in public/demo-tracks, editing demo-manifest.json or CREDITS.md, or answering whether a song may be used.
---

# Demo tracks

A stranger opens the demo and should smile at the first song because they know it. The owner's brief: _House
of the Rising Sun_ or songs at that level, in any of electronic, rock, metal, jazz and pop. Anonymous stock
music, however well it mixes, does not do that.

## Two rights, both must be free

A song you hear has two owners, and a licence on one says nothing about the other.

1. **The composition** must be traditional, or by someone who died more than 70 years ago. A band can put CC BY
   on its cover of a modern hit, but it cannot give away the songwriter's rights.
2. **The recording** must be CC0 or CC BY (3.0 or 4.0), granted by whoever made it. Mixing is adapting, so ND is
   out; NC and SA are out too.

Famous versions are never free, even of free songs. _House of the Rising Sun_ is a traditional song, but The
Animals' recording and their arrangement of it are not.

**Do not trust the label alone.** The Internet Archive holds famous commercial recordings that strangers marked
CC0, The Animals' 1964 single among them. Confirm that the uploader is the performer: their own site or artist
page, a matching name, other recordings of theirs. If you cannot confirm it, leave it out. Leave out AI-generated
recordings too, because nobody can say who may license them.

## What mixes well

- Drums and a steady tempo. Run `listen` on the file: `beats.spreadMs` under 10 is machine-steady, and a human
  drummer shows more.
- 1:45 to 5 minutes, with a clear start and a passage without vocals near the end.
- Neighbours in the set within 10 % in tempo, directly or at half or double speed. Order the set so that at
  least two transitions overlap beats, and let the others show off the cuts.
- Different genres next to each other. That contrast is the magic of the demo.

## Adding one

1. Download the best version the performer offers to a temporary folder outside the repo. Save the page address
   and the exact licence wording.
2. Encode it. Five tracks have to fit in 15,000,000 bytes together:

   ```bash
   ffmpeg -i original.flac -map 0:a:0 -map_metadata -1 -c:a libopus -b:a 112k -ac 2 -ar 48000 public/demo-tracks/rising-sun.webm
   ```

   From an MP3 source, do not go above 112k. It cannot get better, only bigger.

3. Analyse the **encoded** file, not the original. Encoding moves the start by a fraction of a millisecond, and
   the manifest must describe what visitors receive.
4. Set `cues` by looking at the spectrogram: the bar where the band comes in, the most exciting downbeat, and
   where to leave. Visitors judge the app by these three numbers.
5. Add it to `public/demo-manifest.json` and `CREDITS.md`, then run `npm run guard`.

## Manifest

```json
{
  "tracks": [
    {
      "id": "rising-sun",
      "file": "demo-tracks/rising-sun.webm",
      "title": "House of the Rising Sun",
      "artist": "…",
      "genre": "rock",
      "license": "CC-BY-4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by/4.0/",
      "sourceUrl": "https://…",
      "analysis": {}
    }
  ]
}
```

`license` is `CC0-1.0`, `CC-BY-3.0` or `CC-BY-4.0`. `analysis` is the core's `TrackAnalysis`. `file` is relative,
because the site lives under `/caffeine-dj/`.

## Credit

CC BY asks for credit where people can see it, so it appears in the crate drawer as well as in `CREDITS.md`:

> "Title" by Artist, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Source: address.
> Changes: re-encoded, and mixed with other tracks by the app.

Credit CC0 tracks the same way. Nobody has to, and it is right.
