---
name: conductor
description: When and how caffeine-dj mixes - the autonomous DJ's states, phrase and bar maths, tempo and key matching, the three transitions, Mix Next, Build and Drop, the queue and what happens when a track is late or has no beat. Use for any work in src/core or src/app that decides what plays next, when a mix starts, or which curve a parameter follows, and for "it mixed at the wrong moment", drifting beats, dead air or a stuck set.
---

# Conductor

The listener has never touched DJ gear and will press buttons at the wrong moment. The conductor makes
every one of those moments sound intended. It is a pure function, `step(state, event) -> [state,
commands]`, so each promise below is a test with exact numbers and no sound card.

It is built: `src/core/conductor.ts` and its folder decide when, `src/core/transition.ts` chooses the mix
and `src/core/plans.ts` holds the curves. `conductor.fuzz.test.ts` plays 100 random hours of late loads,
failures and button mashing, and fails on silence, a third loaded track, a late order or two beats more than
5 ms apart. Set its `SETS` to 1000 after changing the conductor; that takes about a minute.

| Read                                                 | For                                                            |
| ---------------------------------------------------- | -------------------------------------------------------------- |
| [references/states.md](references/states.md)         | State table, events, timing formulas, buttons, queue, failures |
| [references/plans.md](references/plans.md)           | Each transition bar by bar, with measured levels               |
| [references/acceptance.md](references/acceptance.md) | What replaces the PRD's untestable criteria                    |

## Vocabulary

- **live** and **next** are roles. After the first mix the live track sits on physical deck B, so never
  write "Deck A" for "the one playing".
- **Beat** is the unit for every length inside an effect or plan. The PRD's 1, 1/2, 1/4, 1/8 are beats.
- **Bar** is `grid.beatsPerBar` beats, 4 or 3. **Phrase** is 8 bars, counted from the track's first downbeat.
- **T0** is where a transition starts and **T1** where the incoming track stands alone. Both are downbeats
  of the live track.
- **Rate** is source seconds per second heard: 1 is native speed.

## Rules that make it impossible to sound bad

1. **Never clamp a tempo.** If neither the plain, half nor double ratio lands within ±10 %, the tracks do
   not match, and forcing them drifts audibly within a bar. Use `brakeCut`: the live track stops like a
   record and the next one starts on the following downbeat at its own speed, rate 1. A `dropCut` has no such
   pause, so it keeps the live tempo when the two match. Two unmatched tracks are
   never audible together.
2. **Follow the drummer.** Rock, metal, jazz and pop drift. When a track has a beat map, warp the next track onto
   the live one beat by beat. See "Tracks played by people" in `references/states.md`.
3. **One bass at a time.** The bass swap finishes exactly on the middle downbeat of the mix (bar 5 of 8,
   bar 9 of 16). Its ramp takes the quarter beat before it, so the new kick lands at full weight.
4. **The tempo only moves when one track is playing.** After T1 hold the mix tempo for 4 bars, then glide
   home by at most 0.5 % per bar. Without the glide, track one's tempo rules the whole set and later
   tracks stop matching.
5. **Doubt means simplicity.** If either beat grid has confidence below 0.5, use `safeFade`: 4 seconds,
   no beat-matching. A plain fade is fine; a mix on the wrong beat is not.
6. **Commit early.** Send the whole plan 4 bars before T0. Mobile timers can fire a second late, and after
   that nothing has to be on time.
7. **Never run out of music.** If the next track is not ready 2 seconds before the live one has to leave, loop
   the last phrase until it is, for up to 64 bars, then fade. Passing the demo's `maxSoloBars` is no reason to
   loop: the track simply plays on.
8. **Plan the next track first.** Load it the moment the live one starts, not 30 seconds before the end,
   or Mix Next does nothing for most of the song.

## Choosing the transition

Evaluated when the mix locks; the first match wins:

1. Build released with Mix Next pending: `dropCut`
2. Either grid confidence below 0.5: `safeFade`
3. No tempo match, different metres, or not enough bars left on either side: `brakeCut`
4. Otherwise the chosen preset. Automatic mixes last 16 bars for Blend and 8 for Sweep and Glitch.
   Mix Next always takes 8, at the next 4-bar line at least half a second away.

**Key** (our addition; the PRD never mentions it). A long blend of two clashing keys sounds sour however
well the beats align, and it is the mistake a non-DJ hears first. If both keys have confidence 0.5 or more and
are not neighbours on the Camelot wheel (same number, one step either side, or the same number with the
other letter), shorten Blend to 8 bars. Sweep and Glitch only ever tease the next track's highs, so they
need no change. The 0.5 only means something if the analyser reports how often it is right: the correlation the
prototype calls `keyConf` passes 0.5 on six of ten random inputs. Nothing else depends on key, because key detection is still unvalidated.

## Two sets of controls

The conductor owns the **deck strips** and the listener owns the **master rack**. They never write the
same parameter, so dragging the pad during a mix needs no special case. Build needs two, because it is timed in
beats: it ends where the music under it changes course (T1, and where a hold loop begins or stops to jump back), and the
tempo does not glide while it lasts. A plan names
only deck-strip lanes: `fader`, `low`, `mid`, `high`, `hpf`, `flDepth`, `flFb`, `roll`, `brake`.

## The order of a set

`src/app/` owns the queue. "Queue Next" taps play first, in tap order; then the crate, wrapping round.
Once the listener has chosen between mix order and the crate's own, that holds for every crate they open. Until then
the crate decides: when its order is free (`keepOrder` is false), `src/core/set-order.ts` sorts by a greedy walk:
from the current track choose the unplayed one with the lowest cost, where tempo distance counts most,
then key, then the jump in loudness, which stands in for energy because the analysis has no such number. A
dropped file has no analysis until it has been loaded once, and one in the library none until the Mac has got to it.
Tracks without one keep their order at the end. What is left is put in order again only when the next track is taken,
if songs or analyses have arrived, a song was tapped or one failed: a list that somebody reads must not jump, and
sorting 4,000 tracks takes half a second. In a random pile only about a third of pairs can be beat-matched, so
ordering does more for the sound than any effect. Never reorder a playlist without showing it, and keep
its original order one tap away.

## Time

- `now` arrives with each event and is `AudioContext.currentTime`. No `Date`, `performance` or
  `Math.random` in the core; `npm run guard` rejects them.
- Pause is not a state. The app fades out, suspends the context and later resumes it. The audio clock
  stops too, so every scheduled moment is still right.
- Demo mode passes `maxSoloBars = 32`, so a visitor hears the first mix after about a minute instead of
  four. The studio passes `Infinity` (`STUDIO_OPTIONS`), and there every song leaves at its end.
