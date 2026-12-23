# Transition plans

A plan is data: per deck, per lane, points of `[beat after T0, value, curve from the previous point]`. The
exact data is in `src/core/plans.ts`. `K` is killed (gain 0). Lanes not listed stay neutral. Values are at
the **start** of each bar; the last column is T1, where the next track stands alone.

## Blend: long, both tracks together

```text
8 bars      1    2    3    4    5    6    7    8   | T1
live fader 1.00 0.98 0.92 0.83 0.71 0.56 0.38 0.20 | 0      equal power
live low    0    0    0    0    K    K    K    K   | K      ramp: last 1/4 beat of bar 4
live mid    0    0    0    0    0   -3   -6   -9   | -12    dB, high is the same
next fader 0.00 0.20 0.38 0.56 0.71 0.83 0.92 0.98 | 1
next low    K    K    K    K    0    0    0    0   | 0
next mid  -12   -9   -6   -3    0    0    0    0   | 0
next high -12   -6    0    0    0    0    0    0   | 0
```

The 16-bar version is the same shape at half the pace, with the bass swap on bar 9. In 3/4 the bars have 3 beats
and nothing else changes.

**To try:** the bass band could bypass the fader and swap at full gain, because during the crossfade a
single bass line dips by 3 dB just as the mix should feel strongest. Render both and compare the low band.

## Sweep: the live track thins out, the next one drops

```text
8 bars       1    2    3    4    5    6    7    8   | T1
live fader   1    1    1    1    1    1    1    1   | 0
live hpf Hz off   30   45   67  100  150  224  334  | 500
live flDepth 0   .10  .20  .30  .40  .50  .60  .70  | .80
live flFb    0    0    0    0    0   .17  .35  .52  | .70
next fader   0    0    0    0    0   .17  .33  .50  | 1      highs only until T1
```

The high-pass stops at 500 Hz. Going to 1.5 kHz left the last bar 21 dB down, which sounds like the music
stopped rather than a breakdown.

## Glitch: a roll that tightens, then the next track

```text
8 bars      1-6              7        8        8 beat 3   8 beat 4  | T1
live roll   off              1 beat   1/2      1/4        1/8       | off
live hpf    off              off      71 Hz    133 Hz     182 Hz    | 250
next fader  0 rising to .42  0        0        0          0         | 1
```

In the 16-bar version the roll takes the last 4 bars.

## Cuts, for when beats cannot overlap

- **`brakeCut`**, 1 bar: two normal beats, two beats slowing to a stop with the fader closing in the last
  quarter beat, then the next track at full level and its own speed.
- **`dropCut`**, 0 bars: hard swap on a downbeat, from Build plus Mix Next.
- **`safeFade`**, 4 seconds, in seconds because there is no beat to trust: the live bass goes in the first
  quarter second, the live track fades out over all 4, the next one fades in from second 1 to 4 with its bass at
  second 2. Cosine out and sine in, so the level dips by about 1.3 dB halfway. Both at rate 1. In the data one second counts as one beat.

## Measured

Synthetic 124 and 128 BPM loops in Chromium's offline renderer, without the flanger and using plain
playback rate instead of the stretcher. Per bar, in dB against the live track alone:

```text
blend 8   -0.1 -0.4 -1.0 -2.2 -2.3 -1.3 -0.6 -0.3     peak -1.31 dBFS before the limiter
sweep 8   -0.1 -0.5 -1.7 -3.7 -5.8 -7.7 -10.4 -14.0   peak -1.03
glitch 8   0    0    0    0    0    0   -0.9  -5.1    peak -0.46
```

Real tracks still need rendering and measuring with the `listen` skill, and then the owner's ears.

A `step` in a plan becomes a 5 ms ramp in `src/audio`, or it clicks.
