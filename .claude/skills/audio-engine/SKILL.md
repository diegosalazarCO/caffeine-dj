---
name: audio-engine
description: How sound is made in caffeine-dj - stretch decks, scheduling, isolator EQ, filter, flanger, echo, rolls, limiter, worklets under Vite, and memory on phones. Use for any work in src/audio, for clicks, dropouts, wrong pitch, clipping, latency, silent decks or iPhone crashes, and before touching signalsmith-stretch, whose obvious usage is broken.
---

# Audio engine

The core hands over a transition plan as data. This layer plays it on the audio clock.

```text
Deck strip (one per deck, driven only by the conductor's plan)
  stretch → trim → roll or brake → isolator → high-pass → flanger → fader

Master rack (one, driven only by the listener)
  both strips → build roll → filter → flanger → echo → limiter → out
```

- **Two owners, no shared parameters.** With one rack for both, the listener's thumb and the conductor
  would fight over the same knob in the middle of a mix, and the conductor could not thin out one track
  without thinning out the other.
- **Rolls come before filters.** A roll repeats what it recorded. If the filter came first, its rise would be
  frozen inside the loop and never heard.
- **`trim`** is the loudness match from the track's LUFS. It leaves headroom, because stretching can raise
  peaks by about 2 dB.
- Both strips and the rack use the same flanger and roll code, once, from `src/core/dsp/`.

## Native node or worklet

| Part                              | Use                            | Why                                                                      |
| --------------------------------- | ------------------------------ | ------------------------------------------------------------------------ |
| Isolator, filter, faders, echo    | Native nodes                   | Flat and click-free with parameter automation                            |
| Flanger                           | Worklet                        | Feedback delays shorter than 128 samples are impossible with `DelayNode` |
| Rolls on the whole mix, tape stop | Worklet                        | They need a record of recent output                                      |
| Limiter                           | Worklet                        | `DynamicsCompressorNode` lets peaks through and adds gain                |
| Decks                             | `signalsmith-stretch`, patched | See below                                                                |

## Traps that cost a day each

Read `references/stretch.md` before writing any deck code. In short:

- The npm package goes silent on any track loaded in chunks, and forgets all but one scheduled change. Use the
  patched copy.
- Configure exactly as shown there: a hop of 1408 samples **and** `splitComputation`. Either one alone plays out of
  tune or out of time.
- Send complete segments. A partial change to a queued start silences the deck.
- Set `moduleUrl`, or the deck can hang for ever in a production build with no error.
- Schedule at least 0.2 s ahead, and only once `currentTime` is above 0.
- The node already corrects its own latency. Adding more is what puts beats out of time.
- Load worklets with `?worker&url`. Other forms work in dev and break in the build, so always finish with
  `npm run e2e`.
- `AudioWorklet` exists only on HTTPS or `localhost`. A phone pointed at `http://192.168…` has no decks.

`references/nodes.md` has measured code for the worklets, limiter, filter, flanger, isolator and the
offline test harness. Read it when you build one of those.

## Moving a parameter without a click

Every audible change is an automation event at a time the core chose. Use `setTargetAtTime` for gestures
(time constant 0.015 s while dragging, 0.03 s on release) and `setValueCurveAtTime` or linear ramps for
planned curves. Never assign `.value` on something that is sounding, never change a filter's `type`, and
never let `setTimeout` decide when something is heard. Timers may only wake the code that schedules ahead.
A high-pass at rest sits at 10 Hz: sending it to 0 clicks loudly a third of a second later.

## Memory

Count megabytes, not buffers. Five minutes of stereo at 48 kHz is 115 MB, and decoding briefly needs
twice that. So:

- Decode one track at a time, and trim the playing deck before decoding the next.
- Move audio into the deck in 8-second chunks with a transfer list, then let the `AudioBuffer` go.
- While playing, drop chunks the playhead has passed. Steady state is one full track plus a tail.
- Create exactly two decks for the life of the app and reuse them.
- Refuse files longer than 10 minutes with a friendly message, until there is segmented decoding.

## Proving it works

Everything above runs in an `OfflineAudioContext` in the preinstalled Chromium and renders the same bits
every time. For each change, render a transition offline, write it with `encodeWav`, and measure it with
the `listen` skill. Hold these:

| Check                     | Limit                                     |
| ------------------------- | ----------------------------------------- |
| Beat offset between decks | under 5 ms on every kick, 1 ms on average |
| Sample peak               | at or under -1 dBFS                       |
| Gap at any deck change    | none                                      |
| Neutral effects           | output equals input, except the high-pass |

Then run one real-time smoke test, because offline rendering hides late scheduling. Performance and
memory on a real iPhone cannot be measured here: list them for the owner.
