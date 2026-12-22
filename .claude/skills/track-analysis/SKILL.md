---
name: track-analysis
description: How caffeine-dj finds a track's tempo, beat grid, bars, key, energy shape and loudness, in the browser worker and on the Mac. Use when building or fixing the beat analyser, demo-manifest.json, bpm-cache.json or key matching, when a track mixes out of time, or when choosing an analysis library.
---

# Track analysis

One pure analyser in `src/core/analysis/` takes mono samples and returns facts. Three callers use it:
the browser worker (dropped files), the demo script (`demo-manifest.json`) and the Mac bridge
(`bpm-cache.json`). Because it is the same code, a track has the same grid everywhere.

## Decoding is the caller's job

`decodeAudioData` and `OfflineAudioContext` do not exist inside a Web Worker, so the PRD's plan to run
`web-audio-beat-detector` in one cannot work: that package needs `OfflineAudioContext`. Instead:

- Browser: decode on the main thread, mix down to mono at 22,050 Hz, transfer the array to the worker.
- Mac and scripts: `decodeMono(file, 22050)` from `shared/ffmpeg.ts`.

Do not add `essentia.js`. It is AGPL, and its accuracy is not needed.

## What to return

| Fact                                    | Why the conductor needs it                                              |
| --------------------------------------- | ----------------------------------------------------------------------- |
| `bpm`, `firstBeatS`, `firstBarS`        | Phrase positions and beat matching                                      |
| `gridConfidence` from 0 to 1            | Below the threshold, choose a transition that never overlaps beats      |
| `key` and its margin over the runner-up | Avoid long blends between clashing keys                                 |
| `energyByBar`                           | Find the real intro and outro instead of guessing "the last 30 seconds" |
| `integratedLufs`, `truePeakDbtp`        | Level matching                                                          |

Confidence matters as much as the answer. A wrong grid that claims to be right ruins a mix; an honest
"not sure" becomes a clean cut.

## The method, and how well it works

`references/prototype.ts` is a working prototype. Port it into tested, named functions; it was written
to answer a question, not to ship. The steps:

1. Onset curve: spectral flux on log magnitudes (1024-point FFT, hop 128), minus its local average.
2. Coarse tempo: autocorrelation at one, two and four beats, weighted towards 122 BPM.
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

Not measured yet, so do not claim them: beat position, first beat of the bar, and key. For those, use
synthesised tracks where you know the answer, then check real ones with the `listen` skill.

The prototype takes 6 to 14 seconds per track on a cloud machine running four at once. It recomputes
its FFT twiddles every time and uses a very short hop; fix both before it runs on a phone.

## Testing

- Synthesise truth: kicks at a known tempo and offset, chords in a known key. Test 87, 124 and 174 BPM,
  a swung rhythm, a breakdown with no drums, and noise with no beat at all (confidence must be low).
- Assert beat position within 5 ms and tempo within 0.02 BPM on synthesised tracks.
- Keep real-track scores in a script and report "n of m exact". Never commit those tracks.
