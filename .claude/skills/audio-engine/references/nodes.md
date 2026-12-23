# Tested nodes

What was measured on the way to the nodes in `src/audio`. The numbers are the ones to hold.

## Contents

1. Worklets in TypeScript with Vite
2. Look-ahead limiter
3. Two-way filter
4. Flanger, echo, roll and tape stop
5. Three-band isolator
6. Offline rendering

## 1. Worklets in TypeScript with Vite

`engine.ts` loads them all, `effects.ts` has a constructor for each, and `worklets/flanger.worklet.ts` shows the shell:

```ts
import flangerUrl from './worklets/flanger.worklet.ts?worker&url';
await ctx.audioWorklet.addModule(flangerUrl);
const node = new AudioWorkletNode(ctx, 'flanger', { outputChannelCount: [2] });
```

Only `?worker&url` works in both dev and the build. `new URL('./x.ts', import.meta.url)` and `?url` work
in dev and break in the build, where raw TypeScript is inlined as a video file.

Worklet files have their own tsconfig in `src/audio/worklets/`: `lib: ["ES2023"]`, like the core they import, no
DOM, and `types: ["audioworklet"]`. The root tsconfig excludes them and `npm run typecheck` has a step for them.
Keep the processing class in a plain file (the limiter below) and the worklet as a thin shell, so the
class can be unit-tested in Node.

## 2. Look-ahead limiter

`src/core/dsp/limiter.ts` holds -1.000 dBFS with both decks 9 dB too loud, and leaves quiet audio untouched
apart from a 5 ms delay. The final clamp hides mistakes in the gain stage, so test smoothness too.

It limits samples, and the waveform between samples can go higher: +0.07 dBTP at a -0.5 dB ceiling. With
a -1 dB ceiling and 5 ms look-ahead the true peak was -0.44 dBTP, which is what this project uses.

`DynamicsCompressorNode` is not a limiter. Set as hard as it goes, it let +1.1 to +3.6 dBFS through, and
it adds make-up gain that current browsers do not let you turn off.

## 3. Two-way filter

```ts
const OPEN = ctx.sampleRate / 2; // low-pass at rest
const PARKED = 10; // high-pass at rest, in Hz. Never 0
const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: OPEN, Q: 6 }); // Q is in dB; -3.01 is no resonance
const hp = new BiquadFilterNode(ctx, { type: 'highpass', frequency: PARKED, Q: 6 });
input.connect(lp).connect(hp);
// drag (each pointermove):
lp.frequency.cancelScheduledValues(ctx.currentTime);
lp.frequency.setTargetAtTime(targetHz, ctx.currentTime, 0.015);
// release:
lp.frequency.setTargetAtTime(OPEN, releaseAt, 0.03);
hp.frequency.setTargetAtTime(PARKED, releaseAt, 0.03);
```

- **Never send the high-pass to 0 Hz.** 0.3 s after the release the browser snaps it to a hard bypass and the output
  jumps by up to 0.44 of full scale: a loud click after every gesture. Resting at 10 Hz is clean. It shifts phase a
  little, so only the low-pass side passes an exact bypass test. The jump depends on where in the beat it lands
  (0.007 to 0.71), so test several release moments.
- Let `Q` return to -3.01 at rest. A resonance of 6 dB left at 10 Hz lifts 30 Hz by 0.9 dB.
- Changing `type` clicks at -30 dBFS and setting `.value` during a drag zips at -57; `setTargetAtTime` is at -93.

## 4. Flanger, echo, roll and tape stop

Chromium adds 128 samples to every round of a loop that contains a `DelayNode`. A flanger needs shorter delays than
that, and an echo made that way came 2.7 ms later with every repeat. So both are worklets, and every control is an
AudioParam, which makes a quantised release ordinary automation.

| Kernel in `src/core/dsp` | Parameters           | Know this                                                                               |
| ------------------------ | -------------------- | --------------------------------------------------------------------------------------- |
| `flanger.ts`             | `wet`, `feedback`    | Untouched sound at `wet` 0                                                              |
| `echo.ts`                | `everyS`, `feedback` | Gives only the repeats. One beat apart, because a whole beat fits every metre and feel  |
| `roll.ts`                | `backS`              | Plays what it heard `backS` seconds ago. `rollJumps` turns a `roll` lane into its jumps |
| `brake.ts`               | `amount`             | 0 is full speed, 1 is stopped. Back at 0 it is transparent again                        |

A jump of the roll fades over 5 ms and ends on the beat, with a cosine: a straight fade left corners that a drone
showed as a click at every repeat (1.1e-3 against 6e-5 on the scale of `treblePeaks`).

## 5. Three-band isolator

Native nodes are enough. Fourth-order Linkwitz-Riley crossovers from cascaded Butterworth biquads
(`Q` = -3.01 dB) at 250 and 2500 Hz, an allpass (`Q` 0.7071) at 2500 Hz on the low band, and one gain per
band. The bands sum flat within 0.001 dB. Low band closed: -74 dB at 30 Hz, -50 at 60 Hz, -26 at 120 Hz.

## 6. Offline rendering

- A worklet reads no messages while an offline render runs. Whatever you send a deck has to be sent before the start or
  inside a `ctx.suspend(t)`, and the deck has to answer before `ctx.resume()`: `set.ts` waits for `latency()`.
- Two renders are bit-identical, so tests can be strict.
- A long render leaves the page as a download (`harness.set`), not as the result of `page.evaluate`.
