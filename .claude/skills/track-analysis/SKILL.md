---
name: track-analysis
description: How caffeine-dj finds a track's tempo, beat grid, bars, key, energy shape and loudness, in the browser worker and on the Mac. Use when building or fixing the beat analyser, demo-manifest.json, bpm-cache.json or key matching, when a track mixes out of time, or when choosing an analysis library.
---

# Track analysis

One pure analyser in `src/core/analysis/` takes mono samples and returns facts. Three callers use it:
the browser worker (dropped files), the demo script (`demo-manifest.json`, set by hand and checked by measurement until the analyser exists) and the Mac bridge
(`bpm-cache.json`). Because it is the same code, a track has the same grid everywhere.

## Decoding is the caller's job

`decodeAudioData` and `OfflineAudioContext` do not exist inside a Web Worker, so the PRD's plan to run
`web-audio-beat-detector` in one cannot work: that package needs `OfflineAudioContext`. Instead:

- Browser: decode on the main thread, mix down to mono at 22,050 Hz, transfer the array to the worker.
- Mac and scripts: `decodeMono(file, 22050)` from `shared/ffmpeg.ts`.

Do not add `essentia.js`: it is AGPL, which would bind the whole site. `web-audio-beat-detector` is accurate on
plain dance music, but it cannot run in our worker or in Node, finds a beat and not the first beat of a bar, and
sustained bass fools it.

## What to return

The exact type, `TrackAnalysis`, is in `src/core/track.ts`.

| Fact                                | Why the conductor needs it                                                |
| ----------------------------------- | ------------------------------------------------------------------------- |
| `grid.bpm`, `grid.firstDownbeatS`   | Phrase positions and beat matching. Never rounded                         |
| `grid.confidence` from 0 to 1       | Below 0.5 the conductor fades plainly instead of matching beats           |
| `key`, with a confidence            | Avoid long blends between clashing keys                                   |
| `cues`, from the energy in each bar | The real intro, drop and outro, instead of guessing "the last 30 seconds" |
| `integratedLufs`, `samplePeakDb`    | Level matching                                                            |

Confidence matters as much as the answer. A wrong grid that claims to be right ruins a mix; an honest
"not sure" becomes a short fade.

Loudness in the browser is estimated from the mono copy, so check it against ffmpeg's `ebur128` on the same
files and hold it within 1 LU. On the Mac, use ffmpeg's own number.

## The method, and how well it works

`references/prototype.ts` is a working prototype. Port it into tested, named functions; it was written
to answer a question, not to ship. The steps:

1. Onset curve: spectral flux on log magnitudes (1024-point FFT, hop 128), minus its local average.
2. Coarse tempo: autocorrelation at one, two and four beats, weighted towards 122 BPM by a curve 1.3 octaves
   wide. The prototype's 0.55 is too narrow, see "Fast tempos" below.
3. Fine tempo: strength of the onset curve at the beat frequency and its harmonics over the whole
   track. A whole track pins a steady tempo to about 0.01 BPM.
4. Snap to a whole number when it is within 0.06 BPM and fits nearly as well. Produced electronic music
   almost always has one, and a 0.05 BPM error drifts by a tenth of a second over five minutes.
5. Beat position: where onsets pile up within the beat, favouring low notes.
6. Key: a histogram of spectral peaks by pitch class, compared with the 24 Krumhansl key profiles.

Measured on 33 electronic tracks whose composer publishes the BPM: **29 exact, 1 at half time (107 for
214), 3 wrong**. One miss reported a clarity of 0.01, but another reported 0.21, as high as many
correct tracks. So clarity alone is not a sufficient confidence; also compare the best tempo with the
best one that is not its half or double.

The prototype's `clarity` is not `grid.confidence`. Many correct tracks score no more than 0.21, and the conductor
turns everything below 0.5 into a plain fade. Build a score from 0 to 1 out of clarity and the gap to the next best
tempo, and set it so that 0.5 separates right from wrong on the tracks above. The same holds for `keyConf`.

Not measured yet, so do not claim them: beat position, first beat of the bar, and key. For those, use
synthesised tracks where you know the answer, then check real ones with the `listen` skill.

The prototype takes 6 to 14 seconds per track on a cloud machine running four at once. It recomputes
its FFT twiddles every time and uses a very short hop; fix both before it runs on a phone.

## Music played by people

The owner wants rock, metal, jazz and pop beside electronic music, and a drummer is not a clock. One fixed grid
cannot describe such a track however well it is fitted. On five synthetic drummers whose tempo wanders by 1 to 2 %,
even the best possible fixed grid was typically 85 to 219 ms off. Two drum kits that far apart sound like shoes in a
dryer.

So measure how steady the track is, and choose:

- **Steady** (the fixed grid stays within 10 ms in every 30-second stretch): `bpm` and `firstDownbeatS`.
- **Human**: also a beat map, one time per beat, from `trackBeats` and `smoothBeats` in
  `references/beat-map.ts`. Cut off the beats before the first downbeat: the conductor takes entry 0 as beat 0.
  The stretch deck then follows the map beat by beat during a mix.

Error of the beat map on the same synthetic drummers, given the right tempo and after removing a constant offset:

| Track                | Median | 95 % of beats | Worst |
| -------------------- | ------ | ------------- | ----- |
| Machine, 124 BPM     | 0.1 ms | 0.4 ms        | 0.5   |
| Rock drummer, 118    | 1.7 ms | 4.8 ms        | 8.9   |
| Metal, 168           | 1.4 ms | 4.6 ms        | 7.0   |
| Jazz with swing, 140 | 3.0 ms | 8.2 ms        | 14.1  |
| 6/8 ballad, 77       | 3.6 ms | 9.1 ms        | 12.7  |
| Loose rock, 96       | 4.5 ms | 11.5 ms       | 17.6  |

- The constant offset was -9 to -12 ms, from the onset curve. Calibrate it once against the synthetic machine
  track, or every human track plays early.
- **Fast tempos.** The prototype leans towards 122 BPM too hard and reads 168 to 182 BPM as two thirds of that.
  Widen the curve in its coarse step from 0.55 to 1.3 octaves. On 26 synthetic drummers that took wrong tempos from 3
  to 0. On 43 real tracks with a published BPM it only went from 6 to 5, and two more came out at half or double,
  which is harmless.
- **Still open:** those 5 real misses land on ratios such as 2/3 and 4/5, and look confident. Lower the confidence
  when a tempo at 2/3, 3/4, 4/3 or 3/2 of the best scores nearly as well, and check every demo track by hand.
- **Metre.** Count 6/8, as in _House of the Rising Sun_, in dotted beats with two bars to our bar of 4, and mark
  the feel as `triplet`. Mark 3/4 with `beatsPerBar: 3`.

## Testing

- Synthesise truth: kicks at a known tempo and offset, chords in a known key. Test 87, 124 and 174 BPM,
  a swung rhythm, a breakdown with no drums, and noise with no beat at all (confidence must be low).
- Assert beat position within 5 ms and tempo within 0.02 BPM on synthesised tracks.
- Then judge it on whole songs: `npm run score-analyser -- <truth.json>` runs it over every song of a truth file
  (format in `scripts/score-analyser.ts`) and reports how many grids can be mixed on, bar lines, metre, key, and
  whether the confidence tells right from wrong. Report its counts, and never commit the songs.
- Keep the songs you tune on apart from the ones you count on. When a counted one fails, make another like it and
  tune on that.
- Do not trust a published BPM blindly. Of 52 songs whose maker states one, 18 were off by more than 0.5 %, mostly by
  1 BPM.
