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
- Keep real-track scores in a script and report "n of m exact". Never commit those tracks.

## Moods

Two steps, both pure:

1. `describeSound(mono, heard)` in `src/core/analysis/sound.ts` makes the eight numbers of `Sound`, on the Mac. `heard` is
   what `hear()` returns. `energy` is measured in the sound. The other seven say which of two groups of the
   model's tags wins, such as happy and party against sad and beautiful, where 0.5 is an ordinary song.
2. `sortByMood(songs)` in `src/core/mood.ts` sorts the library, on the phone. Each mood has a recipe of one to four of those
   numbers. It plays the 15 % of the library that fit best, but nothing that fits less than 0.65. A song is in one to three moods.

Rules to keep:

- **Feed it the mean of the channels.** `ffmpeg -ac 1` is 3 dB louder with 32-bit floats, and the model hears loudness. Together with a
  different resampler, that moved 17 % of the places in the tiles, though the tiles were about as good.
- **Tempo and beat strength are not used.** For Training, ranking by tempo scored 0.59 where 0.5 is chance, and
  `energy` 0.88. So a song whose beat we cannot find is sorted as well as any other.
- **Do not raise the share to fill the tiles.** At 25 % instead of 15 %, 48 instead of 33 of 153 songs landed in a mood
  that contradicts their author's words.

Measured on 220 free songs. What a song ought to be comes from its author's words and genres, by a rule written before
the scores were compared. The rule for the moods was chosen on 153 songs, then frozen, and the other 67 were opened once.
_Ranking_ is the chance that a song that ought to be in the tile fits better than one that ought not, with a 90 % range.
_Right_ counts only picks whose words say yes or no. _Wrong_ is the share of all picks whose words say no.

| Mood        | Songs that ought to be in it | Ranking, all 220   | Right, wrong: 153 songs | Right, wrong: 67 new songs |
| ----------- | ---------------------------- | ------------------ | ----------------------- | -------------------------- |
| Hacker      | 27, of them 3 new            | 0.90 (0.86 - 0.94) | 71 %, 21 % of 29        | 17 %, 63 % of 8            |
| Underground | 25, of them 3 new            | 0.79 (0.72 - 0.86) | 75 %, 13 % of 8         | 33 %, 67 % of 3            |
| Heavy       | 38, of them 14 new           | 0.92 (0.87 - 0.96) | 68 %, 21 % of 34        | 82 %, 17 % of 12           |
| Training    | 65, of them 16 new           | 0.89 (0.85 - 0.93) | 95 %, 4 % of 27         | 100 %, 0 % of 9            |
| Party       | 60, of them 15 new           | 0.87 (0.83 - 0.92) | 100 %, 0 % of 26        | 100 %, 0 % of 10           |
| Sunny       | 54, of them 20 new           | 0.86 (0.80 - 0.92) | 92 %, 6 % of 18         | 100 %, 0 % of 12           |
| Indie       | 22, of them 9 new            | 0.88 (0.81 - 0.93) | 37 %, 43 % of 28        | 71 %, 13 % of 16           |
| Melancholic | 31, of them 9 new            | 0.93 (0.89 - 0.96) | 80 %, 14 % of 21        | 64 %, 31 % of 13           |
| Late        | 49, of them 19 new           | 0.90 (0.85 - 0.94) | 81 %, 10 % of 30        | 100 %, 0 % of 12           |
| Chill       | 59, of them 22 new           | 0.91 (0.87 - 0.95) | 93 %, 4 % of 25         | 100 %, 0 % of 12           |

- **Hacker and Underground are not proven.** The new songs held only 3 of each, so the tiles filled up with others.
- **Indie** is told from metal and electronic music, but hardly from folk, country and blues.
- **Overlap**, as a share of the smaller tile: Late and Chill 54 %, Party and Sunny 53 %, Party and Training 51 %, Hacker and
  Underground 45 %, Melancholic and Chill 44 %, Heavy and Underground 36 %, Heavy and Training 31 %. The rest are below 30 %.
- **Small tiles.** In 1,500 random libraries made of the same songs, Party, Sunny and Training were mostly right even at
  2 to 4 % of the library. Of the other tiles, those below 10 % were wrong more often than right, and Underground below 4 %.
- **Words.** `energy` follows calm to aggressive words with a rank correlation of 0.66 (99 songs), and puts 89 % of the clear pairs
  in the right order. `glad` follows dark to bright with 0.53 (131 songs) and 81 %.
- **Moments.** Listening to 3 moments of a song instead of 5 costs nothing measurable: ranking 0.89 and 0.89.
- **New songs.** 50 more in a library of 500 leave 98 % of the songs in exactly the same moods, and 50 of only one kind 89 %.
- **Not tested:** singing in other languages than English, and most famous recordings. The test songs are free music, much of it for games
  and videos. Nothing here hears lyrics, or that a song is dear to somebody.
