# States, events and timing

Contents: [states](#states) · [events](#events) · [timing formulas](#timing-formulas) · [buttons](#buttons)
· [queue and failures](#queue-and-failures) · [track data](#track-data)

`src/core/conductor/` implements all of this. The labels are in `src/app/view.ts`.

## States

Four things live beside the state, not in it: paused (the conductor never hears about it), `build` (the running
roll or null), `next` (`loading` or `ready`) and `mixRequested`.

| State           | On entry                                                                | Leaves when                                                   | Goes to         |
| --------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------- | --------------- |
| `IDLE`          | `new`, `starved`, `error` or `noSound`                                  | Start                                                         | `ANALYZING`     |
| `ANALYZING`     | Wait for a song: the first one, or the next one after the music ran out | Loaded: play it, load the next                                | `CRUISING`      |
|                 |                                                                         | Third failed load in a row                                    | `IDLE`          |
|                 |                                                                         | The mixer itself did not start                                | `IDLE`          |
|                 |                                                                         | No song is left to load                                       | `IDLE`          |
|                 |                                                                         | 30 minutes of the audio clock without a song                  | `IDLE`          |
| `CRUISING`      | Hold the tempo 4 bars, then glide home                                  | Mix Next, Build not held, next ready: lock at next 4-bar line | `PHASE_LOCKING` |
|                 |                                                                         | 4 bars before the T0 that was decided, next ready             | `PHASE_LOCKING` |
|                 |                                                                         | The pair cannot overlap: 4 bars before the live track's end   | `PHASE_LOCKING` |
|                 |                                                                         | Next became ready too late for that T0: next 4-bar line       | `PHASE_LOCKING` |
|                 |                                                                         | Build released with Mix Next pending: next downbeat           | `PHASE_LOCKING` |
|                 |                                                                         | 2 s before the last possible T0 and next not ready            | `HOLD_LOOP`     |
| `PHASE_LOCKING` | The whole plan is already sent                                          | T0                                                            | `TRANSITIONING` |
|                 |                                                                         | T0 with a plan of zero bars, or a late tick                   | `DECK_SWAP`     |
| `TRANSITIONING` | Nothing to do, the audio runs by itself                                 | T1                                                            | `DECK_SWAP`     |
| `DECK_SWAP`     | Next becomes live, release the old deck                                 | The deck reports it is free: load the next track              | `CRUISING`      |
| `HOLD_LOOP`     | Loop the 8 bars before the last automatic T0 of an 8-bar mix            | Next ready: next 4-bar line inside the loop, 8 bars           | `PHASE_LOCKING` |
|                 |                                                                         | 64 bars repeated: fade out, and keep what is on its way       | `ANALYZING`     |

`DECK_SWAP` waits for the release because the third track may only load once a buffer is free.

Style and T0 are decided 4 bars before the earliest T0 that is possible, and again after each step of the glide home
(`Decision` in `conductor/state.ts`). On `auto`, with songs that have `levels`, T0 may be the 4-bar line before or after the
usual one.

## Events

| Event                | `CRUISING`              | Locking, transitioning, swapping | `HOLD_LOOP`  |
| -------------------- | ----------------------- | -------------------------------- | ------------ |
| Mix Next             | Remember the request    | Ignored; the button is disabled  | Remember     |
| Queue changed        | Drop next, load the new | Plays after the incoming track   | Reload next  |
| Style changed        | Stored, decided again   | Stored for the mix after this    | Stored       |
| Leaving changed      | Stored, decided again   | Stored for the mix after this    | Stored       |
| Build down, Build up | Master roll             | Master roll, plan unchanged      | Master roll  |
| Load failed          | Try the following track | Try the following track          | Try the next |

## Timing formulas

At 124 BPM a beat is 0.484 s, a bar 1.935 s, 4 bars 7.74 s, 8 bars 15.48 s and 16 bars 30.97 s.

- Next line of `q` beats: `beat = max(0, ceil(beatOf(now + 0.5 s) / q) * q)`, then convert that beat back to
  audio time. The half second is lead time for the stretch deck. Nothing for a deck is ever sent less than
  0.2 s ahead: that includes the very first play and a `dropCut`.
- The formulas below assume steady tracks in 4. For the rest, a bar is `beatsPerBar` beats and every time comes
  from the beat map: see [tracks played by people](#tracks-played-by-people).
- The next track starts at T0 from source second `firstDownbeat + entryBar * 4 * 60 / bpm`, at rate
  `masterBpm * k / bpm`, where `k` is 1/2, 1 or 2 next-track beats per master beat.
- `masterBpm` is the live track's BPM times its current rate, never a separate variable.
- `T1 = T0 + N * 240 / masterBpm`. The next track covers `N * k` of its own bars in that time.
- Automatic T0 bar: `min(cue, floor((clearBars - N) / 4) * 4)`, capped by `maxSoloBars` after entry. `clearBars` is
  `wholeBars`, or `clearUntilBar` if that comes first and the beat is sure. The cue is `mixOutBar` for 16 bars and
  `outroBar - 8` for 8. A song that a mix of 8 bars could leave more than 24 bars later gets the short mix: one shaky
  passage can push `mixOutBar` back by minutes. A song without an `outroBar`, as all of the demo, has `mixOutBar` for
  both. Ignore a cue less than 8 bars after entry: a track that came in at its drop may already be past it.
- **A pair that cannot overlap** needs no room for a mix, so the live track plays on (`finalBar` in `deck.ts`). It
  leaves on its last bar, or 4 to 6 s before its end for a fade. With `leaving: 'cooldown'` it leaves at its
  `mixOutBar`, where the song has cooled down. `maxSoloBars` and Mix Next still make it leave earlier.
- **A bridge** needs only the bars that our band plays over the live song: 4, or 2 below 110 BPM (`barsWith`). It starts
  so many before the song goes silent: at `outroBar`, but at most 8 bars before the end of the last whole bar, at
  `clearUntilBar` at the latest, and always on a 4-bar line. With `leaving: 'cooldown'` it is silent at
  `mixOutBar`. The next track comes in so many bars of its own before T1 that its `landingBar` lands there, else at `mixInBar`.
- `landingBar` is the moment that a mix leads to: the drop up to bar 32, else the last lift up to bar 32, else a later
  drop at which `mixInBar` also lies.
- `entryBar`: Echo, Sweep and Glitch use `landingBar - N * k`, so it lands on T1. Blend and Relay use
  `min(mixInBar, landingBar - N * k / 2)`, so it lands in the middle at the earliest. A negative entry bar means that the
  next deck starts so many of its bars after T0. Cuts start at `landingBar`. Without a landing all of them start
  at `mixInBar`, else 0, as fades always do. Ignore a cue that leaves fewer than 16 bars.
- Fit: use the largest N of 16 and 8 where `N <= bars left in live`, counted to `clearBars`, and
  `N * k + 8 + N <= bars left in next`: the mix, a phrase alone and the mix out. The mix out takes 8 bars when 16
  would leave less than a phrase alone.
- Glide: at each downbeat move the rate towards 1 by at most 0.5 %. From 1.10 that takes 20 bars.
- A next track that is ready too late for T0 comes in on the next 4-bar line if 8 bars are left after it, else
  on the next downbeat.
- One tempo change is queued per deck at a time, just in time. Work out later moments from the pending
  clock, not the current one.

## Tracks played by people

`sourceAtBeat` and `beatAtSource` in `src/core/grid.ts` interpolate in `beatsS` when it exists. No other code may
turn beats into seconds with a BPM, because on these tracks no two bars last equally long: T1, the commit time
and the length of a build come from the beats too. A plan therefore carries `beatTimesS`, the audio time of each
of its beats, and `src/audio` places every lane point with it.

- The live track always plays at its own natural pace. The next one is warped onto it, beat by beat: for each
  beat of the mix, `rate = length of the next track's k beats in its file / length of the live beat as heard`.
  "As heard" includes the rate the live track plays at. At `k = 2` pin each half beat, or every second beat of
  the next track drifts. The plan carries those rates, up to 129 segments for 16 bars at `k = 2`.
- The ±10 % limit applies to every beat of the mix, not to the average. An unsmoothed map breaks it: with strokes
  8 ms early or late, 2 of 400 pairs of drummers were refused, and 93 of 400 with 12 ms.
- After T1, stop warping: keep the average rate of the last bar, then glide home as usual.
- Two metres never overlap: 3/4 against 4/4 is a `brakeCut`. Two waltzes do overlap, for the same number of bars
  with 3 beats each. A 6/8 song counts as 4 with a triplet feel, so it
  can ride over a straight beat, which sounds like a shuffle.
- For a triplet feel, rolls go 1, 1/3, 1/6, 1/6 of a beat. Halves and quarters would fight the song.

## Buttons

- **Mix Next** counts once however often it is tapped. While the next track loads it says `Loading next…`,
  then `Mixing in 3 bars`. Waiting can take 4 bars, so the countdown appears within 100 ms of the tap.
  There is no cancel.
- **Build** starts on the next beat: 4 beats each of 1, 1/2 and 1/4, then 1/8, while the high-pass rises
  from 20 to 800 Hz over 16 beats. The deck keeps running silently underneath, so phase is never lost.
  Releasing returns to the same track on the next downbeat. If Mix Next was tapped before the release, it
  cuts to the next track instead. Force the release at the first downbeat after 16 beats: an endless 1/8
  roll sounds broken, and a lost touch would otherwise leave it stuck.
- While Build is held it owns the master filter. The pad's left-right axis is ignored; up-down still works.
- **Pad**: follows the finger at once, with 20 to 30 ms of smoothing and no quantising. On release the ramp
  home starts at once and lands on the first quarter-beat line at least 100 ms away.

## Queue and failures

- Order: queued taps, then the plan (`SKILL.md`, "The order of a set"). A library of one song mixes into itself, so
  name a loaded track by its deck and never by its id. A load that was replaced can still finish: count loads and drop
  all but the latest. When nothing fits the wish, Start is disabled and the message says why.
- No song follows itself, unless somebody taps it or nothing else plays. That can happen when all songs have been
  heard, when the wish changes during a mix, and when a waiting track is tapped twice. A tap on the track that is next
  anyway counts as a tap: later taps wait for it.
- The library can grow at any time, as during a download. `refresh` takes over what is new and never touches the next
  track that is loaded or on its way. It does nothing at all when nothing has changed, and one listing waits for the
  other, so that an old answer cannot arrive last.
- A new wish replaces the next song in `CRUISING` and lets the live one go on, except in the demo (`turnsAtOnce` in `SKILL.md`). While no song that fits will play, the
  set goes on with the songs from before, or with any song of the library if none of those is left, and the message says
  so, until something does.
- A tapped track replaces the loaded next one in `CRUISING`, and the old one is freed before the new one is
  decoded. From `PHASE_LOCKING` on it waits its turn.
- A file that fails is skipped until it is tapped, and `problems` has the reason. So is one under 8 bars.
- A mixer that does not start is no song's fault: the song goes back into the queue. A worklet that did not arrive
  counts as a lost connection, anything else ends in `IDLE` with `noSound`.
- If the bridge disappears, what is loaded keeps playing. Retry every 5 seconds of the audio clock, which
  stands still before Start and while paused. When the loop has run out as well, the session goes on trying in silence, and
  the song that comes starts once the old one has faded away. If nothing is on its way then, it asks the queue once more and
  says `nothingLeft` when that is empty, so that the set ends in `IDLE` where Start works. After a miss the
  session also asks for the list of songs. If that came after two misses in a row, the third is the song's fault, and it is
  skipped like a broken file. While the Mac is away no list comes, so the song keeps its place. A wish
  or a tap leaves a ready song on its deck then (`StudioWatch` tells the session with `lose()`), and the listing after it
  makes up for that. The demo never blames a
  song, because its list can come out of the browser's cache. A listing that failed is retried the same way. In the studio
  `StudioWatch` has a clock of its own and calls `refresh` when the Mac is back. It also does so while the Mac adds or
  analyses songs, but after a listing that took t seconds it waits 50 t, and 5 s at least, because thousands of songs
  keep a phone busy. Only the end of the work does not wait. The mode is found out once, when the
  page opens, so a set never turns into the demo.

## Track data

The type is `TrackAnalysis` in [`src/core/track.ts`](../../../../src/core/track.ts).

- Store the measured loudness, not the gain, so the target can change without analysing 4,000 tracks again.
  `trimDb = clamp(-14 - integratedLufs, -12, +6)`, lowered further until `trimDb + samplePeakDb <= 1`. The
  limiter holds -1, so it takes at most 2 dB off a few strokes. With -1 here, one stroke decided how loud a whole song was,
  and 9.9 % of the library played more than 1 LU too quiet. Now it is 3.5 %.
- Round BPM only on screen. At 124 BPM an error of 0.05 is 121 ms after five minutes.
- A track without a beat gets a 120 BPM grid at offset 0 and confidence 0, so effects still land on
  something regular. The screen shows `-- BPM`.
- Set the demo tracks' cues by hand from their spectrograms. The songs of the library get them from
  the energy curve.
