---
name: conductor
description: When and how caffeine-dj mixes - the autonomous DJ's states, the live Remixer that plays loops in layers, phrase and bar maths, tempo and key matching, the transitions, Mix Next, Build and Drop, the queue and what happens when a track is late or has no beat. Use for any work in src/core or src/app that decides what plays next, when a mix starts, which loop sounds, or which curve a parameter follows, and for "it mixed at the wrong moment", drifting beats, dead air or a stuck set.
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
| [references/jam.md](references/jam.md)               | The other DJ: loops in layers, `src/core/jam/`                 |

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
3. **One bass at a time.** In a Blend or Relay the bass swap finishes exactly on the middle downbeat of the mix (bar 5 of 8,
   bar 9 of 16), in the others on T1. Its ramp takes the quarter beat before it, so the new kick lands at full weight.
4. **The tempo only moves when one track is playing.** After T1 hold the mix tempo for 4 bars, then glide
   home by at most 0.5 % per bar. Without the glide, track one's tempo rules the whole set and later
   tracks stop matching.
5. **Doubt means simplicity.** If either beat grid has confidence below 0.5, fade: `safeFade` takes 4 seconds and
   matches no beats. A plain fade is fine; a mix on the wrong beat is not.
6. **Commit early.** Send the whole plan 4 bars before T0. Mobile timers can fire a second late, and after
   that nothing has to be on time.
7. **Never run out of music.** If the next track is not ready 2 seconds before the live one has to leave, loop
   the 8 bars before its last chance for a short mix until it is, for up to 64 bars, then fade out and wait. The next song
   begins by itself when it comes, for up to 30 minutes. Passing the demo's `maxSoloBars` is no reason to loop: the track
   simply plays on.
8. **Plan the next track first.** Load it the moment the live one starts, not 30 seconds before the end,
   or Mix Next does nothing for most of the song.

## Choosing the transition

Evaluated when the mix locks; the first match wins:

1. Build released with Mix Next pending: `dropCut`
2. Either grid confidence below 0.5: the fade of the taste
3. The chosen style, or on `auto` the first of `tasteFor` for which there is room and in which the music sinks by 2 LU at
   most (`chooseMix` in `transition.ts`, `dipOf` in `foresight.ts`). The bridge needs no tempo match and only a few bars at
   the end of the live song, the others need both.
4. No tempo match, different metres, or not enough bars left on either side, and no bridge: `brakeCut`, or the cut of the
   taste.

Where every style would sink, an automatic mix tries all of them a 4-bar line earlier and then a line later, but not before
the live song has had a phrase alone. If all of those sink too, the one that sinks least is played. A bridge and songs
without `levels`, such as the demo's, are not judged. Mix Next chooses in the same way, but only at its own line. All this is
worked out 4 bars before the earliest T0 that is possible and kept in `next.decision`. It is worked out again only when the
listener changes the style or the leaving, the moment is missed, or the live song glides on to another tempo.

Automatic mixes last 16 bars for Blend and Relay and 8 for the others. They start on 4-bar lines: long ones at `mixOutBar`,
short ones 8 bars before `outroBar`. No overlap and no band plays past `clearUntilBar`; such a pair gets a cut. Mix Next always
takes 8, at the next 4-bar line at least half a second away. A bridge has a length of its own.

On `auto`, the default, `tasteFor` in `src/core/style.ts` draws the order of the five overlaps and the bridge, a cut
(`brakeCut` or `echoCut`) and a fade (`safeFade`, `echoFade` or `sinkFade`) for each pair:

- What suits the pair weighs 1. Blend has 0.3 when keys clash, because it is the only style in which both melodies
  sound together for long. Styles that build up to a drop have 0.3 to 0.5 when the next song has nothing to land on
  (`landingBar` in `grid.ts`). Glitch has 0.1 when either song is calm (`sound.energy` under 0.5).
- The bridge has 8 between songs of two genres, because a set changes its genre only about every fourth song and then the
  band should lead: it does at about 80 % of these changes. Inside one genre it has 0 and is the last resort before a
  cut. It rests for two mixes, also where songs cannot overlap, because nobody overlooks a band. Only `auto` has it.
- The style of the last mix and all that does not suit the pair are in `reserve`. They are tried when nothing in `mixes` has
  room, but not because it sinks. The style before the last has 0.4 of its chances.
- The seed is part of the state and goes up by one with each mix, so the same set can be played again. The studio
  starts with a random one, the demo always with the same.

In 24 simulated hours on the owner's 1,268 songs, blends are 20 % (91 % before there was a taste), relays 19 %, bridges 21 %,
and no style comes twice in a row. The demo's seed has to be chosen again whenever styles, plans or moments of mixes change:
`demo-set.test.ts` says what it has to keep.

After any change to what plays next, or to when and how it is mixed, run `npm run score-set -- ~/DJ-Crates/bpm-cache.jsonl`
before and after. `opensOnTheDrop` says how often a mix opens up on the `landingBar()` of the next song: a Blend or Relay
in its middle, the others at T1. `dropsBuried` says how often that bar passes before: 7 % of the bridges come one bar later on
purpose, with the bass (`isBassLate`). Three nights differ by 10 points from chance alone, so compare 30 (`--seeds 30`).

## Touches

`src/core/conductor/touch.ts` leads into the lifts of the live song (`cues.liftBars`, else `dropBar`) with one of the
four in `src/core/touches.ts`: `throw`, `bassOut`, `riser`, `stutter`. Only on `auto`, with a beat to trust, without Build
and without a waiting Mix Next. The rules that keep it safe:

- It ends exactly on the lift, not in the first 8 bars of a song, 16 bars after the last one at the earliest, and 8 bars
  before the earliest automatic mix at the latest.
- It is sent up to a bar ahead. If a late timer misses that, the song simply goes on.
- While one runs the tempo does not glide, and no mix begins before `touched.endS`: both move the same lanes. Only a
  `dropCut` may, because it comes when the listener lets go. It closes `echoOut` too, or the old bass would echo on.
- Mix Next never waits for one: lifts lie on 4-bar lines, and the bar in which a touch is sent and the touch itself are
  together shorter than a line.
- A mix often begins exactly where one ends. So every plan but `dropCut` starts each lane of the live deck at rest, and a
  test holds that.

**Key** (our addition; the PRD never mentions it). A long blend of two clashing keys sounds sour however
well the beats align, and it is the mistake a non-DJ hears first. If both keys have confidence 0.5 or more and
are not neighbours on the Camelot wheel (same number, one step either side, or the same number with the
other letter), shorten Blend and Relay to 8 bars. The others only ever tease the next track's highs, so they
need no change. At 0.5 the analyser is as often right as wrong about a clash. Otherwise only the order of the tracks depends on key.

**Bridge.** A band of our own plays, in
the genre of the live song and then of the next: over the live song, alone, alone, under the next song. Each of the four
parts lasts 4 bars, or 2 below 110 BPM. The two songs are never heard together. It needs two clear beats in 4 and a song
that has been listened to.

- `genre.ts` chooses the beat from `Sound`, and from whether people or a machine keep the beat, which tells cumbia from
  reggaeton. Its comment has the scores. Songs of a new library can be scored in the same way: by artists you know.
- `pads.ts` has the pads of each genre as text, one letter for each sixteenth, in rows for each column. `routine.ts` has seven
  ways through them: which pad of which genre is lit in each column in each of eight slots. What suits the two songs decides
  which one is drawn (`routineWeights`), and the last one again only where no other fits. The folder `bridge/` turns that into strokes.
- The kick waits until the live song has gone. A groove is played at half speed over a song that is much faster than its home
  tempo. The second rows are the grooves that the owner approved, and `pads.test.ts` holds them note by note. Two
  things have changed since then, see the head of `pads.ts`.
- `lufsIn` says how loud each song is in the 8 bars where it meets the band, at most 3 LU from the common loudness, and every
  slot is turned to that. `isBassLate` moves the landing by one bar, only for a bridge. With `fades` part A has the drums, hats
  and percussion of B1 from the start, without kick and notes, because the entrances of some routines are thin.
- Each routine has its own way in over the live song (A1 and A2 in `SCORES`), or nobody could tell them apart in the first
  bars. Part A ends in the `pickup` of the genre and the turn in its `fill`, so no bar comes twice. A climb needs a genre with a
  roll, and with no key at all only a circle is left: all others would be silent between their strokes.
- Kick and bass leave in the last beats before a line, and what comes back on it is the drop (`moves.ts`). Nobody turns up what
  is left: a break is no further up than what it breaks from, down to 4 dB under its own loudness (`balance.ts`), or the drop
  would be no louder than the break. The swelling cymbal follows the songs as well, and a roll lets go half a beat early. A tune
  goes on to the line.
- Chords change over the turn through one that both keys have (`pivotOf` in `harmony.ts`). Where the keys have none, the live
  chord rings on, or the band would be silent between the strokes. All notes stay inside the five of
  the key, so a tune fits every chord.
- `bandGenres` in `cruise.ts` says which kits a bridge may need, long before it is sent. It answers for every bridge that the
  taste allows, also as the last resort, because Mix Next asks for one without notice.
- The tempo moves in the first part alone, so the next genre begins at its own tempo. If half or double is nearer it goes
  there, and only the counting changes.
- There is no bass under a song whose key is a guess.
- Each style has its own moment: a bridge begins so many bars before the live song goes silent, which is on the line where
  its outro begins and at most 8 bars before its end (`finalBar`), an overlap up to 16 bars before. `cruise.ts`
  takes the styles in the order of the taste, and waits for the moment of the first for which there is room.
- The band changes the tempo as soon as the live song is gone, so a Build that was held before ends there and not at T1.
- The band sets the beat that the screen shows (`beatHeard` in `view.ts`), because the live song has gone silent.

## Two sets of controls

The conductor owns the **deck strips** and the listener owns the **master rack**. They never write the
same parameter, so dragging the pad during a mix needs no special case. Build needs two, because it is timed in
beats: it ends where the music under it changes course (T1, in a bridge where the live song goes silent, and where a hold loop begins or stops to jump back), and the
tempo does not glide while it lasts. A plan names
only deck-strip lanes: `fader`, `low`, `mid`, `high`, `hpf`, `flDepth`, `flFb`, `roll`, `brake`, and for the echo of the
deck `lowEcho`, `midEcho`, `highEcho` (how much of a band goes in, whatever its own gain), `echoFb` and `echoOut`.

## The order of a set

The Remixer's crates have `keepOrder` too. Their tracks are parts of one long mix, so `asPart` takes away every cue but the first bar, and two
parts are only joined by a blend or a relay. When the choice of remixes changes, the order goes on after the part that plays.

A crate with `keepOrder` (the demo, or remixes) plays in its order and starts again, until a mood is chosen. Then the next song is
chosen as in a library, because the order was made for all of its songs. Everything else is one
library: the listener wishes for moods, and playlists only bring songs in. `src/app/` splits the work:

- `src/core/wish.ts` says what the listener can wish for, and which crates that means (`cratesFor`). It is the only place that knows
  the section "Latina": its name, its crates, and that it has moods and switches of its own, which `toggledSection` swaps with the
  usual ones. `wishFor` fits the wish to every new listing: the section is in it exactly while the library has songs for it.
- `library.ts` holds all songs and finds the pool: every crate that takes part, and of those the songs of any
  chosen mood. A song counts once, in the first file that has been analysed. Files are the same song when they
  have the same `songId`, or the same artist and title in `names.ts`, which ignores case, accents and punctuation:
  the owner's library has many songs both as album version and as music video. "(Live)" and "(Remix)" stay other songs.
  The search shows all versions. `sortByMood` compares songs with each other, so it gets all of them before the
  filter, and again only when crates, profiles, `leftOut` or the section change. A song nobody has analysed is in no mood and
  plays only when none is chosen.
- `queue.ts` holds what was tapped and a plan of 20 songs, more than an hour. New songs and profiles never move
  the plan, because somebody may be reading it: only a song that vanished leaves it, and a new one goes before songs that
  would be heard again. When the next song is taken
  and the first of the plan does not go with the one before (after a tap, a broken file, or because more is known
  by now), the plan begins further down, or anew if nothing in it fits. A song that was chosen for exactly the one before it
  stays, even if it does not go with it: then it is the least bad one. A song that is put back or fails does not count as a
  turn, or songs would come back too early after an outage.
- `decks.ts` fills and frees the two decks strictly in turn, so there are never three tracks in memory.
- No song comes twice before all others in the pool have been heard, also across wishes, and then only
  after half of the pool.
- `artist-spread.ts` keeps the songs of an artist apart, by every name in a field such as "A, B & C". Few bands can
  hold much of a library. An artist with one song in `e` of those left rests for three quarters of `e` songs, at most
  8, and then has `e / (e - rest)` times the chances. Without that factor their songs pile up at the end: with 575 made-up
  songs, 40 % of them by three bands, 13 % of the last 230 came right after another of the same band. Now 3 % do.

`chooseNext` in `src/core/set-order.ts` picks one song at a time:

1. The first song is any that has been analysed.
2. Then any song that overlaps well and whose artist is rested: at most 6 % stretch, keys that do not clash. The
   chances of one at 6 % are half of one at 0 %. Two more rules choose among them:
   - Genre: three songs stay in one, then a coin decides about each further one. If none of the wanted genre fits, any may
     come. Songs without `sound` count as a genre of their own. `genre` is part of the profile (`src/core/profile.ts`),
     because it takes the beat map, which a phone does not get.
   - Energy (`sound.energy`): it rises for eight songs and falls for eight. The chances of a song halve with every step of
     0.1 that way, or 0.025 against it.
3. If there is none, the least bad one that can be beat-matched at all. Only stretch beyond 6 % counts against it. Twice
   the same artist in a row is worse than a clashing key, a clashing key is worse than an artist who has rested for more
   than half of their time, and any overlap is better than a cut.
4. If there is none, the beat has to stop anyway: the one of 12 that most others can follow.

Do not go back to the closest neighbour. With 5,000 songs it stayed within about 10 BPM for 50 songs,
gave the same night every time and took a second. Chance reaches as many beat-matched pairs: 100 % in a
library of 500 or more, 0.92 with all of 200 songs, 0.83 with all of 20, against 0.28 in a random pile. At most 1,000
songs are compared, so a new wish takes about 25 ms with 5,000 songs in Node here (a phone is several times slower).
`random` comes in as an option; without it the same library always gives the same set.

## Time

- `now` arrives with each event and is `AudioContext.currentTime`. No `Date`, `performance` or
  `Math.random` in the core; `npm run guard` rejects them.
- Pause is not a state. The app fades out, suspends the context and later resumes it. The audio clock
  stops too, so every scheduled moment is still right.
- Demo mode passes `turnsAtOnce`: after a new mood the session itself presses Mix Next as soon as a song that fits is ready, until one
  is live. It never does so for a song that does not fit, or a mood whose songs are all broken would rush through the others, nor
  while Build is held. The newest wish wins: a tapped song on its way is heard first, and a mood chosen while it plays turns the
  set again. In the studio a new mood waits for the live song to end.
- Demo mode passes `maxSoloBars = 32`, so a visitor hears the first mix after about a minute instead of
  four. The studio passes `Infinity` (`STUDIO_OPTIONS`), and there every song leaves at its end.
