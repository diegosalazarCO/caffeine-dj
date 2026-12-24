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

| Field             | Good                                 | If it is not                                                                                                                        |
| ----------------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| `truePeakDbtp`    | under 0                              | The limiter is bypassed. Up to 1 above its -1 dBFS ceiling is normal in loud songs: it holds the samples, not the wave between them |
| `loudnessDip.lu`  | above -3 across a transition         | The crossfade leaves a hole. Check the curve, and whether both basses are cut at once                                               |
| `loudnessBump.lu` | under +2 across a transition         | Both basslines play together. The bass swap is late or missing                                                                      |
| `silences`        | empty, except a planned pre-drop gap | A deck started late, a buffer ran out, or a node was disconnected too early                                                         |
| `beats.spreadMs`  | under 10 on a steady 4/4 track       | Above 20 the two decks audibly flam: the grids disagree or latency is not compensated                                               |
| `beats.offsetMs`  | the same as the source track's       | A shift against the source is uncompensated latency                                                                                 |
| `beats.found`     | above 0.7                            | Lower means a sparse section or the wrong `--bpm`; ignore the other two beat numbers                                                |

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
from the change. `--songs <folder>` is for a cache that does not lie beside its songs.

- `dip` compares with the level around the mix, so a quiet place in a song counts too. `hole` compares with the louder of
  the two songs at that moment. Judge an overlap by both, and a bridge only by `dip`: while our band plays alone there is no
  song to compare with.
- `maybe half a beat off` counts pairs whose drums agree better half a beat away. Some are only off-beat hi-hats, so a few
  are normal (6 of 76). If the number rises, look for grids on the wrong half of the beat.

## Compare, do not judge alone

A number means little by itself. Measure the same excerpt before and after your change and report both.
For a transition, also render each deck alone; that separates a bad mix from a rough recording.

What this cannot tell you: whether two melodies clash, whether a vocal is cut mid-word, or whether the
transition is exciting. Say so, and offer the owner the rendered file to hear.
