# Transition plans

A plan is data: per deck, per lane, points of `[beat after T0, value, curve from the previous point]`. The
exact data is in `src/core/plans.ts`. `K` is killed (gain 0). Lanes not listed stay neutral. Values are at
the **start** of each bar; the last column is T1, where the next track stands alone.

## Blend: long, both tracks together

```text
8 bars      1    2    3    4    5    6    7    8   | T1
live fader 1.00 0.98 0.95 0.93 0.90 0.83 0.64 0.34 | 0      near full until the bass has changed
live low    0    0    0    0    K    K    K    K   | K      ramp: last 1/4 beat of bar 4
live mid    0    0    0    0    0   -3   -6   -9   | -12    dB, high is the same
next fader 0.00 0.34 0.64 0.83 0.90 0.93 0.95 0.98 | 1
next low    K    K    K    K    0    0    0    0   | 0
next mid  -12   -9   -6   -3    0    0    0    0   | 0
next high -12   -6    0    0    0    0    0    0   | 0
```

The 16-bar version is the same shape at half the pace, with the bass swap on bar 9. In 3/4 the bars have 3 beats
and nothing else changes.

Both faders hold 0.9 in the middle (`BLEND_MIDDLE`). Equal power is right only for two full signals: before the swap the
next song has no bass, and after it the live one has none, so the mix sank by 3 dB. On 50 pairs of the owner's library the dip
went from 2.1 LU in the median and 4.8 at the 90th percentile to 1.2 and 3.8, and the bump from 0.4 and 1.3 to 0.6 and 2.1.
With 0.85 the dip is 1.4 and 4.0, the bump 0.5 and 1.7.

## Sweep: the live track thins out, the next one drops

```text
8 bars       1    2    3    4    5    6    7    8   | T1
live fader   1    1    1    1    1    1    1    1   | 0
live hpf Hz off   30   45   67  100  126  158  199  | 250
live flDepth 0   .10  .20  .30  .40  .50  .60  .70  | .80
live flFb    0    0    0    0    0   .17  .35  .52  | .70
next fader   0    0    0    0    0   .17  .33  .50  | 1      highs only until T1
```

The high-pass stops at 250 Hz. Many songs have most of their sound below that, and at 500 Hz they dipped by up to 22 LU, as
if the music had stopped. On 50 pairs the 90th percentile went from 8.2 to 5.4 LU. 200 Hz gives 4.7, but as many dips over
6 LU, and less of a breakdown. Songs that are almost only bass still dip by 5 to 17 LU: only a measure of the bass in the
analysis could keep Sweep away from them.

## Glitch: a roll that tightens, then the next track

```text
8 bars      1-6              7        8        8 beat 3   8 beat 4  | T1
live roll   off              1 beat   1/2      1/4        1/8       | off
live hpf    off              off      71 Hz    133 Hz     182 Hz    | 250
next fader  0 rising to .42  0        0        0          0         | 1
```

In the 16-bar version the roll takes the last 4 bars.

## Relay: band by band

```text
16 bars      1-4                5-8                9-10                11-16   | T1
live high    0, last beat echo  K                  K                   K       | K
live low     0                  0, last beat echo  K                   K       | K
live mid     0                  0                  0, last beat echo   K       | K
next fader   0 to 1             1                  1                   1       | 1
next high   -12 to 0            0                  0                   0       | 0
next low     K                  K                  0                   0       | 0
next mid     K                  K                  -12 to -3           0       | 0
```

No band has two songs in it at full level, so two melodies that clash can pass each other.

The bass changes on the middle bar. When it came only on T1, the last bars had nothing but the old bass, and many songs end
without one. On 80 pairs the dip went from 2.4 LU in the median and 6.6 at the 90th percentile to 1.8 and 5.1. About one pair
in ten gets thinner by more than 1 LU, mostly where the next song has a break of its own right after the voices change.

## Echo: the live track dissolves, the next one drops

```text
8 bars       1-6   7                  8 beats 1, 2     8 beats 3, 4   | T1
live low     0     0                  0                K              | K
live rest    0     0, echo rising     0, echo to .90   K, only echo   | K
next fader   0 from bar 5 to .70      .70              .70            | 1      highs only until T1
```

The bass leaves together with the rest. A whole bar without one dipped by up to 10.8 LU at slow tempos. It leaves no echo:
repeats come every 3/4 beat, and the fourth would land on the first kick of the next song and make it 2 dB louder. On 20
pairs of the owner's library the dip went from 2.0 LU in the median and 7.9 at the 90th percentile to 1.7 and 6.0.

An echo repeats every 3/4 beat of the live song, or 2/3 with a triplet feel (`ECHO_BEATS`). Its return goes round the
fader, so it rings on under the next song.

## Bridge: our own band between two songs

```text
4 parts        over the live song   alone, its genre    alone, next genre    under the next song  | T1
live fader     1                    0                   0                    0                    | 0
live hpf Hz    off, rising to 200   -                   -                    -                    | -
band fader     .80 to 1             .92                 .92                  .92 to .70           | silent
band hpf Hz    600 to 150           off                 off                  off                  | -
next fader     0                    0                   0                    .60 to 1             | 1
next low       K                    K                   K                    K                    | 0      ramp: last 1/4 beat
tempo          the live song's      moves to the next   the next song's      the next song's      | the next song's
```

Each part lasts 4 bars, or 2 with a song below 110 BPM. Each routine joins over the live song in its own way, with hats, drums
or percussion, and the kick comes only when that song has gone. The table is what all routines share. In a `hush` the band has
no kick or bass in the last part, so the next song's bass comes at its start. Where a routine teases, the next song comes in
thin, its high-pass falling from 400 Hz to off over the first half of that part. The live song is cut, throws its last beat
into the echo, or is caught in a roll.

## Cuts, for when beats cannot overlap

- **`brakeCut`**, 1 bar: two normal beats, two beats slowing to a stop with the fader closing in the last
  quarter beat, then the next track at full level and its own speed.
- **`echoCut`**, 1 bar: the live track goes into its echo, two beats of nothing but repeats, then the next one.
- **`dropCut`**, 0 bars: hard swap on a downbeat, from Build plus Mix Next. It silences the echo of the live deck too.
- **`safeFade`**, 4 seconds, in seconds because there is no beat to trust: the live bass goes in the first
  quarter second, the live track fades out over all 4, the next one fades in from second 1 to 4 with its bass at
  second 2. Cosine out and sine in, so the level dips by about 1.3 dB halfway. Both at rate 1. In the data one second counts as one beat.
- **`echoFade`**, 4 seconds, and **`sinkFade`**, 6 seconds: the same, but the live track leaves its repeats behind, or
  sinks away behind a filter.

## Measured

Synthetic 124 and 128 BPM loops in Chromium's offline renderer, without the flanger and using plain
playback rate instead of the stretcher. Per bar, in dB against the live track alone:

```text
glitch 8   0    0    0    0    0    0   -0.9  -5.1    peak -0.46 dBFS before the limiter
```

On 120 pairs of the owner's library, rendered with the real engine (`npm run score-mixes`), dip in LU, median / 90th percentile:
relay 1.7 / 6.1, blend 1.2 / 4.2, sweep 2.4 / 9.6, echo 1.9 / 7.7, glitch 0.5 / 2.3. A bridge had 3.7 / 14.3 while it still
played over the faded end of a song. Since it begins at the outro, 18 of them have 2.5 at the 90th percentile. What is left
over 5 LU comes from songs that fade, stop or break by themselves, except in Sweep. Our band alone is within 0.6 LU of the
songs around it in the median of every genre. Whether a mix is exciting is for the owner's ears.

A `step` in a plan becomes a 5 ms ramp in `src/audio`, or it clicks.
