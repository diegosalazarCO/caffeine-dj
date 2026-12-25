---
name: audio-engine
description: How sound is made in caffeine-dj - stretch decks, scheduling, isolator EQ, filter, flanger, echo, rolls, limiter, worklets under Vite, and memory on phones. Use for any work in src/audio, for clicks, dropouts, wrong pitch, clipping, latency, silent decks or iPhone crashes, and before touching signalsmith-stretch, whose obvious usage is broken.
---

# Audio engine

The core hands over a transition plan as data. This layer plays it on the audio clock.

```text
Deck strip (one per deck, driven only by the conductor's plan)
  stretch → trim → roll → brake → isolator → high-pass → flanger → fader → out
                                     └ a send per band → echo ────────────┘

Master rack (one, driven only by the listener)
  both strips → Build (roll → high-pass) → pad (filter → flanger → echo) → limiter → volume → out

Ears (change nothing, for what moves with the sound)
  one AnalyserNode after each strip, the band's too, and one after the volume
```

| File in `src/audio`                                        | Does                                                                                                                          |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `web-mixer.ts`                                             | The `Mixer` port: turns every `SoundCommand` into calls on the decks and the rack                                             |
| `engine.ts`                                                | Loads the worklets, builds two decks and the rack, once, after the first `resume`                                             |
| `sound-deck.ts`, `stretch-deck.ts`                         | A deck that survives a broken player, and the player itself                                                                   |
| `deck-strip.ts`                                            | The lanes of a plan on one deck                                                                                               |
| `drummer.ts`                                               | Our own band in a bridge, through a third `DeckStrip`. Its sounds, 10 MB, are made in small slices while the first song plays |
| `loop-rig.ts`, `evening.ts`, `strand.ts`, `strand-plan.ts` | The loops of the live Remixer, through a `DeckStrip` of their own into the output of the band, see below                      |
| `master-rack.ts`, `build.ts`, `pad.ts`, `echo.ts`          | What the listener plays with                                                                                                  |
| `ears.ts`                                                  | How strong each deck is in 32 bands, as the listener hears it with their effects                                              |
| `recorder.ts`                                              | Records what leaves the rack, for a broadcast. It does not depend on the volume of the device                                 |
| `params.ts`                                                | The only code that draws curves on an `AudioParam`                                                                            |
| `effects.ts`, `worklets/`                                  | One constructor and one thin shell per kernel in `src/core/dsp/`                                                              |

- **Two owners, no shared parameters.** With one rack for both, the listener's thumb and the conductor
  would fight over the same knob in the middle of a mix, and the conductor could not thin out one track
  without thinning out the other.
- **Rolls come before filters.** A roll repeats what it recorded. If the filter came first, its rise would be
  frozen inside the loop and never heard.
- **`trim`** is the loudness match from the track's LUFS. It leaves the limiter 2 dB of the highest peak at most.
  Stretching can add about 2 dB to that.
- Both strips and the rack use the same flanger and roll code, once, from `src/core/dsp/`.
- **The echo of a deck goes round the fader**, so it rings on when the track is gone. Its sends sit before the band's own
  gain, so a band can leave and still be heard in the echo. It costs nothing that can be measured: four minutes of the
  demo rendered in 10.5 s without it and 10.8 s with it, and a set without echoes is the same within -150 dB.
- **Plan points sit on beats, and beats may be uneven.** Turn a beat into a time only with `mix.beatTimesS`
  (`laneKnots`, `rollJumps`), never with a tempo.
- **Segments carry a rate and no tempo.** `DeckStart.bpm` gives the tempo at rate 1, and the echo needs both.
- **A sudden step** becomes a 5 ms ramp that ends on the beat, so that the beat itself is whole. Only where another move of the same lane ends on that
  beat does it begin there and end 5 ms later.

## Native node or worklet

| Part                     | Use                            | Why                                                                                                                                                             |
| ------------------------ | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Isolator, filter, faders | Native nodes                   | Flat and click-free with parameter automation                                                                                                                   |
| Flanger, echo            | Worklet                        | Chromium adds 128 samples to every round of a loop with a `DelayNode`: a flanger cannot be that short, and an echo falls 2.7 ms further behind with each repeat |
| Rolls, tape stop         | Worklet                        | They need a record of what was just heard                                                                                                                       |
| Limiter                  | Worklet                        | `DynamicsCompressorNode` lets peaks through and adds gain                                                                                                       |
| Decks                    | `signalsmith-stretch`, patched | See below                                                                                                                                                       |

## Traps that cost a day each

Read `references/stretch.md` before writing any deck code. In short:

- The npm package goes silent on any track loaded in chunks, and forgets all but one scheduled change. Use the
  patched copy.
- Configure exactly as shown there: a hop of 1408 samples **and** `splitComputation`. Either one alone plays out of
  tune or out of time.
- Send complete segments. A partial change to a queued start silences the deck.
- Set `moduleUrl`, or the deck can hang for ever in a production build with no error.
- Schedule at least 0.2 s ahead, and give a deck that is new or has just stopped 0.4 s before it starts.
- While an offline render runs, a worklet reads no messages: whatever you send a deck arrives only at a
  `ctx.suspend(t)` or before the start. Tests of loading, freeing or changing a deck mid-set need one.
- The node already corrects its own latency. Adding more is what puts beats out of time.
- Load worklets with `?worker&url`. Other forms work in dev and break in the build, so always finish with
  `npm run e2e`.
- An `AudioContext` never asks again for a worklet address that failed once: `addModule` rejects at once,
  without a request. A new try needs a new address, as in `engine.ts`. Playwright's `route` never sees these
  downloads, so a test puts a server in between, as in `smoke.spec.ts`.
- `AudioWorklet` exists only on HTTPS or `localhost`. A phone pointed at `http://192.168…` has no decks.
- An `AnalyserNode` uses a Blackman window and divides by its size: the bins of a full-scale tone add up to a power of
  0.0762. It mixes stereo down to mono by the mean, and a mono source leaves the right channel of a worklet
  silent, so a mono test tone reads 6 dB too low after the rack. The decks are always stereo.
- What an `AnalyserNode` says is ahead of the listener by `outputLatency`, and Bluetooth makes that much longer.

`references/nodes.md` has measured code for the worklets, limiter, filter, flanger, isolator and the
offline test harness. Read it when you build one of those.

## Moving a parameter without a click

Every audible change is an automation event at a time the core chose. Use `setTargetAtTime` for gestures
(time constant 0.015 s while dragging, 0.03 s on release) and `setValueCurveAtTime` or linear ramps for
planned curves. Never assign `.value` on something that is sounding, never change a filter's `type`, and
never let `setTimeout` decide when something is heard. Timers may only wake the code that schedules ahead.
A high-pass at rest sits at 10 Hz: sending it to 0 clicks loudly a third of a second later.

- `setTargetAtTime` never quite arrives. In 32 bits its last steps round to nothing, and after ten time constants
  Chromium jumps to the target. In a gain nobody hears that. In the time of an echo it was one whole sample and
  clicked at 1.2e-3, so the echo of a deck changes its pace in a straight line.
- One plan may begin on the beat where another ends. The last 5 ms before it still belong to the first, so
  `DeckStrip` starts a lane no earlier than it came to rest, and a step there takes 5 ms after that (`waitKnots`). Without the first the bass jumped
  at 3.9e-2, without the second the echo clicked at 2.9e-2 when the band left where a throw ends.

## Loops of the live Remixer

`LoopRig` plays a `Score` from `src/core/jam/score.ts`: which sound of which layer goes from which beat to which. Every sound has its own gain, and all of them
share one strip into `drummer.output`, so the pad, Build, the limiter and the ears need no change.

- **Send a whole score, and only what is new gets scheduled.** The same score twice schedules nothing. Whatever is missing in the new one
  fades out just before its first beat.
- **Native loop points, rate 1.** A beat is a whole number of frames, and a start gets 1/4096 of a frame more, or rounding would begin it one frame early.
  Over ten minutes with three changes of tempo all 1152 beats were on their frame.
- **An edge ends on the line:** 5 ms for most layers, 8 for a kick, 12 for bass, 30 for a voice. A riff or a voice before another voice leaves earlier, where the pickup of that voice begins (`goneFor`). With 5 ms a kick that a tap took out while it rang clicked at 4.4e-4. The old sound is silent when the new one is at full level.
- **What is less than 20 ms away is late.** It starts in the middle, in phase with the others, and counts in `report.late`.
- **Chromium decodes Opus in WebM 24 frames short and 24 frames early,** Safari's engine does not. Each file has 0.1 s on both sides for that. A decoded loop has to hold
  `lead + beats`, and nothing may rely on the frames after it.
- **`closeSeam`** blends the last 10 ms of a loop into what lies before its first beat. Without it going round clicked at 4.9e-4, with it at 5.5e-7.
- **Mono loops need `channelCount: 2` and `channelCountMode: 'explicit'`** on their gain, or they play on the left only.
- **Safari does not empty the `ArrayBuffer` that it decodes,** so let go of it yourself.
- **A gesture that has not begun can be taken back.** `DeckStrip.follow` returns how, and it only works for the last one. So `Evening` takes back all that lie ahead and
  sends them again in the order of time. What begins before the line of the score stays, also if the score does not name it: a throw of one beat is over by then. Leave no stray value behind: one forgotten ramp cut the echo of the end off, 28 dB down.
- **The echo of the pad learns every change of tempo at once,** however far ahead it is, because no other score may follow. Each `setBeat` takes back what was told for later.
- `leave()` rings for 3 s. A new evening may load and begin during that time, and gets a strip of its own.
- **Kick, snare and hats of one beat add up to that beat** (within 3.6e-7 behind the limiter), so the split costs no level.
- **The echo belongs to the room** (`echoS` in `ROOMS`). A gesture uses that of the room in which it begins. Fast and slow share one, dembow and house another. Between the two pairs
  the old echo fades out in the 30 ms before the line, or it would repeat in the wrong time: 15 dB below the band without that, silent with it.
- The repeats of a farewell end after 2.5 s in every room. Counted in echoes, those of house reached the next evening at -45 dBFS.
- Nine loops cost no more than a mix of two songs: 1914 ms for 30 s in Chromium, against 2591 in the same run.

## Memory

Count megabytes, not buffers. Five minutes of stereo at 48 kHz is 115 MB, and decoding briefly needs
twice that. So:

- Decode one track at a time, and trim the playing deck before decoding the next.
- Move audio into the deck in 8-second chunks with a transfer list, then let the `AudioBuffer` go.
- While playing, drop chunks the playhead has passed, but keep the last 48 s: a hold loop goes back up to 8 bars.
- `SoundDeck` keeps the encoded file, a few MB, to rebuild a player that broke. In a test the music was back
  after 0.4 s, on the beat.
- All loops together count as one decoded track, 115,000,000 bytes at most (`MOST_DECODED_BYTES`). `Shelf` decodes the most urgent first, and `Booth`
  lets a second song in only when the loops have gone.
- Create exactly two decks for the life of the app and reuse them.
- Refuse files longer than 10 minutes with a friendly message, until there is segmented decoding.

## Proving it works

`tests/e2e/audio/` plays the real engine in an `OfflineAudioContext`, from a production build served under
`/caffeine-dj/`. Its own Vite config keeps the harness out of `dist/`, and the renders stay in `test-results/`.

| File                      | Does                                                                                                          |
| ------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `set.ts`                  | Plays a whole set through the real `Session` and `WebMixer`, with gestures, 4x real time                      |
| `live.ts`                 | The same in real time after a click, with a pause or a broken deck                                            |
| `tracks.ts`               | Makes the music: every kick is known. `droneHz` makes one endless note, for finding clicks                    |
| `measure.ts`              | Kick errors, attacks, clicks                                                                                  |
| `*.spec.ts`               | `deck`, `rack`, `set`, `styles`, `live` and `loops`. Each test leaves its numbers in the report as `measured` |
| `loops.ts`                | The same for the loops of the live Remixer, with made-up ones                                                 |
| `jam.ts`, `render-jam.ts` | `npm run render-jam`: a whole evening of the live Remixer with a real pack, see the `listen` skill            |
| `render-set.ts`           | `npm run render-set -- /tmp/demo.wav --minutes 6`: the real demo as WAV, and its mixes                        |

For each change, extend a test there and hold these:

| Check                     | Limit                                      |
| ------------------------- | ------------------------------------------ |
| Beat offset between decks | under 5 ms on every kick, mean within 1 ms |
| Sample peak               | at or under -1 dBFS                        |
| Gap at any deck change    | none                                       |
| Neutral effects           | no change in level, see below              |

- Take the beat offset from each deck rendered alone, as the centre of each kick's energy (`kickErrorsMs`).
  Stretching bends the waveform and softens the attack, so cross-correlation or onset detection can report 5 to
  15 ms on real kicks that are perfectly in time.
- To find a click, play an endless note and look at the highest treble (`treblePeaks`). Music hides clicks: the
  attack of a kick measures more than most of them.
- Every strip holds bass back by 3 ms (the isolator) and the limiter everything by 5 ms. Both decks get the same,
  so only a comparison with the clock has to know.
- Every groove of the band is as loud as a song, within 1 LU. After changing one, measure it alone, and each layer too: a
  layer 15 dB below the others is not there.
- `render-set --folder` plays the demo and not your folder while there is a `dist/`, which `npm run build` and
  `npm run e2e` leave behind: the server looks there first. Remove `dist/`, and check the names in the list of mixes.
- `score-mixes` and `render-set` take a free port. With a fixed one, two worktrees that rendered at the same time heard the
  code and the songs of the first.
- `listen` reports the true peak. Take the sample peak from the samples.
- `src/core/foresight.ts` is a simple model of the strip: fader, bands, high-pass, flanger, roll and echo. Whoever changes how
  loud one of these is changes it there too, and checks `dip not expected` of `score-mixes`. The crossovers of the isolator
  stand in `src/core/plan.ts`, because the analyser measures songs in the same bands. If they move, so must `levels`.
- Low-pass, flanger and stretch at rest give back the input. The isolator and the parked high-pass keep every
  level but shift the phase, so subtracting the input from the output proves nothing there: compare tones.

Then run one real-time smoke test, because offline rendering hides late scheduling. Performance and
memory on a real iPhone cannot be measured here: list them for the owner.
