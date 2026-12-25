---
name: listen
description: Measure and look at audio, since you cannot hear it. Use after changing anything that affects sound (decks, stretch, EQ, filters, FX, limiter, transitions, beat analysis), when asked whether a mix sounds good, clean, in time or too loud, and before accepting any audio file into the demo set.
---

# Listen

You cannot hear a mix, so never report that one "sounds good". Render it, measure it, look at it, and
report the numbers.

## Measure a file

```bash
node scripts/listen.ts mix.wav --bpm 124 --first-beat 0.12 --from 30 --to 62 --png mix.png
```

`--from` and `--to` cut an excerpt and are optional, like the rest. All times are seconds in the file.
Write renders to a temporary folder; `npm run guard` rejects audio inside the repo.

| Field             | Good                                 | If it is not                                                                                                                                                                                                                          |
| ----------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `truePeakDbtp`    | under 0                              | The limiter is bypassed. Up to 1 above its -1 dBFS ceiling is normal in loud songs: it holds the samples, not the wave between them. Two bright claps of the live Remixer on one beat reached 1.4 dBTP, in 17 of 480 s it was above 0 |
| `loudnessDip.lu`  | above -3 across a transition         | The crossfade leaves a hole. Check the curve, and whether both basses are cut at once                                                                                                                                                 |
| `loudnessBump.lu` | under +2 across a transition         | Both basslines play together. The bass swap is late or missing                                                                                                                                                                        |
| `silences`        | empty, except a planned pre-drop gap | A deck started late, a buffer ran out, or a node was disconnected too early                                                                                                                                                           |
| `beats.spreadMs`  | under 10 on a steady 4/4 track       | Above 20 the two decks audibly flam: the grids disagree or latency is not compensated                                                                                                                                                 |
| `beats.offsetMs`  | the same as the source track's       | A shift against the source is uncompensated latency                                                                                                                                                                                   |
| `beats.found`     | above 0.7                            | Lower means a sparse section or the wrong `--bpm`; ignore the other two beat numbers                                                                                                                                                  |

Syncopated tracks can show a spread of 80 ms even when played alone and perfectly steady, because their
drums land off the beat. Compare with the source track before suspecting the decks.

The loudness numbers compare 3-second windows with the excerpt's median, so choose an excerpt that
holds the transition plus about 8 bars on each side. A track's own breakdown also reads as a dip: run
the same command on the source track before blaming the mix.

## Look at it

Open the PNG with the Read tool. The waveform is on top, the spectrogram below. Its bottom 40 % is too low to
hear, so the bass is the bright band just under the middle. Look for:

- **Thin vertical lines** through every frequency that are not on a beat: clicks.
- **A dark column**: a dropout.
- **The bass band** thickening while both decks play: basslines fighting.
- **A flat, cut-off top edge**: a filter left closed after an effect was released.

## Score many mixes at once

```bash
npm run score-mixes -- ~/DJ-Crates/bpm-cache.jsonl /tmp/before --jobs 3
npm run score-mixes -- ~/DJ-Crates/bpm-cache.jsonl /tmp/after --jobs 3 --pairs /tmp/before/pairs.json
```

The second run renders the same pairs with the changed code. The same code gives the same numbers, so every difference comes
from the change. `--songs <folder>` is for a cache that does not lie beside its songs. Beside each wav lies the plan of the mix
under the same name: where our band is alone, on which beats, and which pads are lit.

- `dip` compares with the level around the mix, so a quiet place in a song counts too. `hole` compares with the louder of
  the two songs at that moment. Judge an overlap by both, and a bridge only by `dip`: while our band plays alone there is no
  song to compare with.
- `flam ms` is how far apart the strokes of the two songs are: those of each song are piled up over the beats of the mix. It
  hears the sharp part of a stroke, and in 4 of 44 mixes only the low body of the two kicks was more than 20 ms apart. A
  guitar or a voice beside the beat in an intro can count as a stroke. `tight, %` is the share within 20 ms among the mixes
  with clear drums in both songs. Songs that run apart have no clear strokes either, so also watch
  `tight of all overlaps, %`: it falls when the DJ loses the beat, and means nothing by itself.
- `dip not expected` is how far a dip is from what the DJ had expected, usually 0.3 to 0.4 LU and for one mix in ten more
  than 1.2. If it grows after a change of the strip or of a plan, `src/core/foresight.ts` no longer models what is played.
  Without `levels` in the cache the DJ chooses as if it had no foresight.
- `maybe half a beat off` counts pairs whose drums agree better half a beat away. Some are only off-beat hi-hats, so a few
  are normal (16 of 140). If the number rises, look for grids on the wrong half of the beat.

## An evening of the live Remixer

```bash
npm run render-jam -- <folder of the pack> /tmp/evening.wav --minutes 10 --seed 1 --touches "0 lock house, 60 browse 1, 70 swap perc, 80 next, 90 layer hats, 120 guest"
npm run score-jam -- <folder of the pack>/pack.json
```

`render-jam` plays the real DJ, the real Booth and the real loops, about 15 times as fast as they sound, and `--json` keeps every clip. The same seed
and touches give the same evening, so render it before and after a change. Each stretch of one tempo is measured by itself, because
the grid of beats begins anew after a change of tempo.

- `player.late` has to be 0 and `mostBytes` under 115,000,000.
- In a break the band plays with a riff or a voice, usually 1 to 4 LU below the median and 7 at the lowest, and a peak is up to 5 above. That is the
  form of the music. A band alone is a hole, unless the listener made it or it is the two bars between two tempos.
- The only silences are the first half second, the two beats before a cut into another variation, 0.8 to 1.3 s, and up to 4 bars after the listener took out the last
  layer. Before a drop a rise fills the two beats: a silence there means that the rise is missing.
- `score-jam` makes no sound: 400 evenings in twenty seconds, for how varied they are and whether a rule breaks.
- A pack with sounds of the owner's songs lies outside the repository, and so must the WAV and the report.

## Compare, do not judge alone

A number means little by itself. Measure the same excerpt before and after your change and report both.
For a transition, also render each deck alone; that separates a bad mix from a rough recording.

What this cannot tell you: whether two melodies clash, whether a vocal is cut mid-word, or whether the
transition is exciting. Say so, and offer the owner the rendered file to hear.
