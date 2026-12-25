---
name: track-analysis
description: How caffeine-dj finds a track's tempo, beat grid, bars, key, energy shape and loudness, on the Mac and in the scripts. Use when building or fixing the beat analyser, demo-manifest.json, bpm-cache.jsonl or key matching, when a track mixes out of time, or when choosing an analysis library.
---

# Track analysis

`analyseMusic(mono)` in `src/core/analysis.ts` takes mono samples at 22,050 Hz and returns facts. It is plain
TypeScript without Node or browser parts, so the Mac bridge (`bpm-cache.jsonl`) and the scripts find the same beat in the
same file. The browser never analyses: each song comes with its analysis. Raise `ANALYSER_VERSION` when its results change,
or the Mac keeps its old ones.

## Decoding is the caller's job

`decodeMono(file, ANALYSIS_RATE)` from `shared/ffmpeg.ts` gives the samples. The caller also measures loudness, with
ffmpeg's `ebur128`.

Do not add `essentia.js`: it is AGPL, which would bind the whole site. `web-audio-beat-detector` needs
`OfflineAudioContext`, so it cannot run in Node, and it does not look for the first beat of a bar.

## What it returns

The type is `TrackAnalysis` in `src/core/track.ts`, which says what each field means.

| Fact                  | Meaning worth knowing                                                                                                                                                                                                                                                         |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `grid.bpm`            | Exact. A whole number if that fits as well. Can be half or double of what people call it                                                                                                                                                                                      |
| `grid.beatsS`         | When the tempo wanders, or a machine's song leaves its grid. Smoothed for people, because a mix may stretch each beat by 10 % at most                                                                                                                                         |
| `grid.byMachine`      | A map of a song that a machine plays: an edit, a late loop or a slow drift moved the beat. 133 of the owner's 1,037 sure songs. `genre.ts` needs it, because any other map counts as played by people. About 15 songs of a machine with a cut of a quarter of a beat still do |
| `grid.firstDownbeatS` | The first bar line that begins one of the song's own groups of four, carried back through a quiet intro. Up to three bars can lie before it                                                                                                                                   |
| `grid.confidence`     | Below 0.5 the conductor fades plainly instead of matching beats. For a beat map it speaks for the 16 bars where the DJ comes in and the 16 where it leaves, not for the whole song                                                                                            |
| `key`                 | At a confidence of 0.5 it is as likely to clash as not. Left out when hardly a note is heard                                                                                                                                                                                  |
| `cues`                | Bars on the song's own groups of four. Bar 0 begins one, so every fourth bar does. For a beat map all but `outroBar` lie where the beat is clear                                                                                                                              |
| `cues.liftBars`       | Where the song gets clearly fuller, as at a chorus, 8 bars apart at least. 79 % of the owner's songs with a sure beat have one, 54 % two or more                                                                                                                              |
| `cues.outroBar`       | The last line before the song only thins out, never before its middle. Nearly every song of 32 bars or more has one                                                                                                                                                           |
| `cues.clearUntilBar`  | Only for a beat map that is a guess at the end: the last line with four clear bars before it. 166 of the owner's 1,037 sure songs have one                                                                                                                                    |
| `levels`              | How loud every bar is in the three bands of the isolator: whole dB against the loudness of the song, weighted like LUFS, so the bands add up to it. About 1 KB, 4 KB at most, only for a sure beat, and never in the profile that a phone gets for the whole library          |
| `musicEndS`           | From here on it stays 40 dB below the loud parts                                                                                                                                                                                                                              |

A wrong grid that claims to be right ruins a mix. An honest "not sure" becomes a short fade.

## How it works

Each step is one file in `src/core/analysis/`:

1. `hearing.ts`: spectra of 1024 samples, 86 a second, in 77 bands, as loud as an ear would hear them.
2. `onsets.ts`: how much louder every band gets, compared with its neighbours too, so that a singer's vibrato
   does not count. Evened out over 8 s, so that quiet passages weigh as much as loud ones.
3. `tempo.ts`: how well the onsets repeat after 1, 2 and 4 beats, for 55 to 220 BPM in 12 s stretches, leaning
   towards 122 BPM by a curve 1.3 octaves wide. The best path through all stretches (`bestPath` in `src/core/lib/path.ts`) is the tempo.
4. `beats.ts`: the chain of onsets that fits that tempo best (Ellis, 2007).
5. `attacks.ts`, `pulse.ts` and `slips.ts`: moves the beats onto the attacks, which are known to the millisecond, by piling
   up those around 13 beats. Then one fixed tempo if the beats stay within 25 ms of it in four stretches out of
   five, because a drummer plays around a click, or a map if not. A song with a fixed tempo can still leave its grid: every four
   beats are compared with what it usually plays around a beat, attacks and kicks together. If it stays 8 ms away for four
   such groups it gets a map, and if all of it is off by 5 ms its grid is moved.
6. `harmony.ts`: which of the 12 notes sound, for the bass and for the rest.
7. `bars.ts`: adds up clues for each place where the bar could start: kicks, chord and bass changes, new sounds,
   snares on 2 and 4, and the start of the song. Three or four beats to a bar: which of them repeats better.
8. `rhythm.ts`: plays through 2/3, 3/4, 4/3 and 3/2 of the tempo as well, and takes one of them if the bars then
   repeat clearly better and the beats are stronger than the thirds between them. Also the confidence, the
   triplet feel, and for a map how clear each beat is: on how many of the 17 beats around it something starts.
9. `key-finder.ts` and `cues.ts`. The first line of the song is found first, and `analysis.ts` counts all bars from it.
10. `bar-levels.ts`: the spectrum of every bar, weighted like a loudness meter and split where the isolator splits it. It
    needs the final grid, so levels are wrong as soon as a grid changes. Within 0.4 LU of ffmpeg's meter for a whole song.

Traps that cost time, so do not walk into them again:

- A tempo that is 1 % off lets beats drift by half a beat in a break without drums. So the beats are found
  twice, the second time at the usual tempo around each moment, which a few slipped beats cannot change.
- Half-beat slips also spoil a search for the fixed tempo, so that one ignores by which half a beat is off.
- A map can still slip by half a beat in a break or an ending, because drums that stop leave no clue. So do not judge a map
  as a whole, or by how fast it slides. Judge the bars that are mixed on, by how many of their beats have a sound. With that,
  sure maps went from 194 to 360 of the owner's 552.
- The first and last seconds are the largest change of a song and say nothing about its bars.
- A perfect tempo is not a perfect grid. In 27 of the owner's sure songs some 16 bars were more than 20 ms off, nearly
  always because of an edit or a loop inside the song. After most cuts the beat is right now, but the first beat of the bar can
  still be wrong.
- A cut of exactly half a beat, or one near the middle of a song, is often not found: `slips.ts` compares with what the whole
  song usually plays, and then both halves fit as well. Such a song is as wrong as it was without it.
- Do not place beats by sharp attacks alone. In some songs the hats lie 20 to 85 ms beside the kicks.
- The decoder does not cause a flam: Chromium differs from ffmpeg by 0.5 ms at most, WebKit on a Mac by 0.
- **Published tempos are often wrong**: 7 of the 52 below, and 18 of another 52. When the analyser disagrees with a label, check the file
  before you touch the code.
- The confidence is not how well something fits. Free piano fits some tempo well for a few seconds.

## How well it works

Measured with throwaway scripts in December 2026, on the songs it was built with, so expect less on others.
"Sure" is a confidence of 0.5 or more.

| Measured on                                                                   | Tempo                               | On the beat | First beat of the bar | Right ones that are sure | Wrong ones that are sure |
| ----------------------------------------------------------------------------- | ----------------------------------- | ----------- | --------------------- | ------------------------ | ------------------------ |
| 52 songs with a published tempo, corrected, and the 5 songs of the first demo | 54 exact, 3 half or double, 0 wrong | 53 of 56    | 48 of 56              | 53 of 53                 | 2 of 3                   |
| 448 pieces of 30 and 60 s out of them                                         | 3 wrong                             | 420         | 345                   | 406 of 420               | 13 of 28                 |
| 120 synthesised songs in 20 styles, 79 of them with a wandering tempo         | 93 exact, 27 half or double         | 117         | 111                   | 114 of 117               | 2 of 3                   |
| 226 of both, under speech, echo or a loose piano, or with a wobbling tempo    | 16 wrong                            | 190         | 144                   | 145 of 190               | 2 of 36                  |
| 108 pieces of noise, speech, drones and free piano                            | none to find                        |             |                       |                          | 0 of 108                 |

Made-up metal and rock around real strokes from the Groove MIDI dataset, held to 95 % of the beats within 25 ms:

| Songs                                    | Can be mixed on | Of those sure of |
| ---------------------------------------- | --------------- | ---------------- |
| 96 to a click, with breaks without drums | 86              | 86 of 88         |
| 48 in fast three, 140 to 215 BPM         | 45              | 45 of 48         |
| 64 whose tempo drifts by 0.6 to 2.5 %    | 25              | 18 of 40         |

On 150 songs that it was not built with, gathered and timed by somebody else, 95 % of the beats within 25 ms:

| Songs                                                              | Can be mixed on |
| ------------------------------------------------------------------ | --------------- |
| 58 finished recordings: rock, metal, blues, folk, hip-hop and more | 52              |
| 32 real drummers to a click, inside made-up bands                  | 30              |
| 15 bands whose tempo wanders                                       | 7               |
| 34 with one trap each, such as half-time drums or a long breakdown | 33              |
| 11 without a beat: all doubted, as they should be                  |                 |

When it is sure, 89 % of the songs can be mixed on, and 96 % from a confidence of 0.9. Of the rest that it is sure
of, 10 have a few beats 25 to 50 ms off and 4 are wrong: three with three against two, and a ragtime.

The tables above are from before version 5, which changed the confidence of beat maps and, with `slips.ts`, moved the beats
of songs that leave their grid: 95 of the owner's 1,268 by more than 20 ms. On 303 songs of the owner's library that were
made to drift (`npm run score-drift`, seeds 1 to 3), 273 are sure. Of those, about 85 % are on the beat both where they come in
and where they leave, 92 % in the last bars that our band plays over, and 58 % all through. The script draws its songs from
the cache, so compare only runs with the same one: with the version 4 cache the same code gives 78 %. Where the DJ comes in or
leaves, 1 of the 1,013 songs that could be judged is more than 20 ms off, and 13 were before `slips.ts`.

One song has no known beat, hence 56. What is wrong and sure is half a beat off, all but a few times.

- Beat position: within 3 ms on steady synthesised songs and 4 steady songs of the first demo. With a wandering tempo,
  typically 8 ms, and more than 27 ms in one song of ten. _Hall of the Metal King_ strays a little from a fixed
  tempo and gets one all the same: 6 ms off typically, 14 ms for one beat in twenty.
- Key: right on 4 of the 5 songs of the first demo, and the relative minor on the fifth. On the synthesised songs 85 of 120 right and
  115 right or a neighbour. Of the 116 it was sure of, 3 would clash.
- Speed on one cloud core: 1.3 s for 4 minutes of music, 4 s for 10, in a process of 300 MB.
- The 57 real songs of the first table are electronic or programmed. Singing, drummers, swing and waltzes were only
  synthesised, apart from the finished recordings among the 150.
- The bar lines of the 52 songs are not published. They were taken from the start of the file, where nearly all of
  them begin on a first beat. The two that are half a beat off could be files that do not.
- 6/8 is counted in dotted beats, four to a bar, and marked `triplet`, as are swing and shuffles whose beats are
  split in three.

## Testing

- Unit tests use only `fake-songs.ts`: made-up songs in 20 styles whose every beat, chord and section is known.
  The beat of steady ones must be within 5 ms and the tempo within 0.02 BPM.
- Do not tune a constant to one song. Keep them few, and explain each one where it stands.
- Then judge it on whole songs: `npm run score-analyser -- <truth.json>` runs it over every song of a truth file
  (format in `scripts/score-analyser.ts`) and reports how many grids can be mixed on, bar lines, metre, key, and
  whether the confidence tells right from wrong. Report its counts, and never commit the songs.
- Keep the songs you tune on apart from the ones you count on. When a counted one fails, make another like it and
  tune on that.
- For beat maps, `npm run score-drift -- ~/DJ-Crates/bpm-cache.jsonl` plays songs of a machine along the tempo of the
  library's bands, so every beat is known. It counts the places where the DJ mixes and prints no names. Real drummers are
  still not in it.
- Do not trust a published BPM blindly. Of 52 songs whose maker states one, 18 were off by more than 0.5 %, mostly by
  1 BPM.

## Ears

Tempo and loudness do not say whether a song is techno or folk. So the Mac also listens to each song with musicnn, a
small open network that guesses which of 50 tags people would give a song, such as "electronic", "indie" or "sad":
`hear(mono, weights)` in `src/core/analysis/ears.ts`. The browser never does this: the demo's songs were heard when its files were
built, and the numbers are in the manifest. The weights must stay out of
the site's build.

| Part                                          | Does                                                                                                          |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `src/core/analysis/ears.ts`                   | Picks 5 moments of 3 seconds and averages their scores. For the short cuts of the demo it takes one every 3 s |
| `ears/resample.ts`, `ears/picture.ts`         | 16 kHz, then 187 frames by 96 mel bands, as librosa drew them                                                 |
| `ears/layer.ts`, `ears/musicnn.ts`            | The network. It has one kind of layer, `look`                                                                 |
| `ears/model.ts`, `scripts/convert-musicnn.py` | Read and write `shared/ears/musicnn.bin`, 0.86 MB                                                             |

- **Compare songs with each other.** The scores are not shares and have no fixed threshold: silence gets "rock" 0.20.
- **The input has to be like the training's**, or the scores move. Mono is the mean of left and right. Sound that is
  3 dB louder changes a song's most affected tag by 0.03 to 0.07, and a filter that keeps more above 7 kHz by 0.02 to
  0.07. `ffmpeg -ac 1` to 32-bit floats is 3 dB louder than the mean.
- **497 of the 561 filters in the first layer are dead.** Their weights are zero, so they always answer the same. The
  converter leaves them out, which makes a moment six to seven times faster and changes nothing.
- **No package.** onnxruntime takes 150 to 300 MB of disk. Our own code takes about 1 second of processor time per song
  on a cloud machine.
- To check a change, run musicnn's own `models.py` under `tensorflow-cpu` with `tf_keras` and
  `TF_USE_LEGACY_KERAS=1`. Give it librosa's picture of the same samples: scores agree within 0.00001. Today's
  librosa and resampy have other filters than in 2019, and new versions of NumPy overflow in musicnn's `extractor.py`.

## Moods

Two steps, both pure:

1. `describeSound(mono, heard)` in `src/core/analysis/sound.ts` makes the eight numbers of `Sound`, on the Mac. `heard` is
   what `hear()` returns. `energy` is measured in the sound. The other seven say which of two groups of the
   model's tags wins, such as happy and party against sad and beautiful, where 0.5 is an ordinary song.
   A ninth, `rap`, is only for `genre.ts`: how clearly the tag Hip-Hop stands out from tags that rap borrows from. It is left
   out of the moods. An average like that of the others missed most rap songs.
2. `sortByMood(songs)` in `src/core/mood.ts` sorts the library, on the phone. Each mood has a recipe of one to four of those
   numbers. It plays the 15 % of the library that fit best, but nothing that fits less than 0.65. A song
   is in one to three moods, and one that is good enough for none goes where it fits best, so a tile can hold more.
   A set that somebody chose for its moods (`CHOSEN_SET`, the demo) has no share and no maximum: every song is in all the moods that it fits.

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
