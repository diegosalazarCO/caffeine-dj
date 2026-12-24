# The live Remixer

Contents: [words](#words) · [rules](#rules-of-the-music) · [what the DJ decides](#what-the-dj-decides) · [taps](#taps) · [contract](#contract) ·
[files](#files) · [proving it](#proving-it)

A second DJ that plays loops in layers. It is as pure as the conductor: `stepJam(state, event)` gives the next state and, when something
changes, a `Score`: which sound of which layer goes from which beat to which. `src/audio/loop-rig.ts` plays it.
`src/app/jam.ts` loads what `wantsOf` asks for.

## Words

- **Room**: the styles that share one tempo and one key. Fast, 138.89 BPM: rock, metal, metalcore, electronic, tropical. Slow, 104.17: cumbia, reggaeton.
  The word never appears on the screen.
- **Hinge**: the two bars between two rooms, and the only way from one to the other.
- **Bed**: bass and band, always from the same bars of the same song. Every voice and riff has a list of the beds that it fits (`over`).
- **Hand**: the loops of one chapter. **Chapter**: a style from when it comes to when it goes. **Phrase**: 8 bars in two halves.
- **Line**: a beat on which something may change. Beds change on lines of 8 bars, drums and shakers on lines of 4, taps on lines of their own.
- **Way**: how the next style comes in: `carry`, `guest`, `drop`, `cut`, `hinge`, and `now` after a tap.

## Rules of the music

They are filters and not chances: a stack that breaks one is never among the options (`arrange.ts`).

1. One loop in each layer. A loop that joins in bar 5 of a phrase plays its own bar 5.
2. Drums and shakers never come from the same song, riff and band never from the same bars.
3. Riff and voice never sound together. A voice has at most 16 bars, and then rests for at least 8.
4. The same stack lasts 16 bars at most.
   A stack also has to carry (`carries` in `arrange.ts`): shakers alone, or a bass with nothing over it, is a hole and not a quiet
   place. So a break needs a riff or a voice over the band, and nothing that thins the music out goes from a stack that carries to one that
   does not. Only the listener can. Two places are exempt: the first 4 bars of an evening, and the hinge, which keeps whatever sounded of bass, band
   and shakers, or the shakers alone if the band was silent.
5. Two tempos never sound at once. In the hinge the drums, the riff and the voice leave, bass, band and shakers stay under a high-pass that opens, and the rise ends where the new
   tempo begins, with a hit. The new bed waits 4 bars, or 2 after a tap, until the echo of the old key has gone, also when the listener
   holds a bass or a band. If they hold out both drums and shakers, the new tempo begins with its band, so that hinge ends without an echo.
6. No way and no ending twice in a row, except the hinge and an ending without anything.

## What the DJ decides

Each choice is a draw with chances, multiplied by a temper that is drawn once for the night. Nothing follows a timetable.

- **Next style** (`journey.ts`): fresh ones first, close in heat, 2 to 5 chapters in the fast room and 2 in the slow one. No night begins with the same three styles as
  one of the last ten.
- **Hand** (`hand.ts`): 2 beds, 2 drums, 2 shakers, riffs and voices that fit the beds, and a voice of another style as a guest. Loops of the last three nights are rare.
- **Phrases** (`arrange.ts`): groove, sing, thin, break, and after each break a peak.
- **Length**: 4 to 6 phrases at first, so that the first change comes after a minute or so, then 6 to 11, or 5 to 8 in the slow room.

## Taps

A tap throws away what was planned from its line on, and plans anew around it (`taps.ts`).

- Out: on the next beat, for 32 bars. In: at the next bar line, for 16 bars. A voice waits up to 3 bars more for its next entry, and a riff as long if it would clash
  with the bed that is about to come. If the tempo changes meanwhile, they wait for the end of that echo too.
- Drums and shakers tapped on the first beat of a bar come in on beat 2 or 3 and do not wait a bar.
- A tap on a style, or on Drop, is the newest wish for everything and ends all holds.
- Drop: from the next bar line only the band with a riff plays on, and the shakers if they sounded. All comes back on a line of 4 bars, 4 to 7 bars later. During a break it does
  nothing.
- Guest: a voice of another style, or a riff if no voice fits, for 8 to 15 bars up to the end of a phrase.
- "Not heard yet" means that `state.asked` has the layer with a line ahead (`isAsked`). A hold alone does not say so: a held bass is silent between two tempos too,
  and a tap on it there has to bring it in and not take it out for 32 bars. The list is only cleaned when a score is sent, so always compare with the beat.
- In the two beats of rest before a line, a tap counts for what is heard and not for what is written. A layer that does not come back after it counts as silent, so the tap brings it in, on the line.
- One tap must not undo another that is not heard yet: `withoutLosses` looks at the very line on which that one was due, and asks again if it is not there.
- `canBringIn` says whether a tap would do anything. The pads ask it, so a pad that says "none fits" and the DJ can never disagree.
- A style of the same room brings its drums at the next bar line and its bed at the next line of 4 bars, one of the other room begins with a hinge at the next bar line.
- Whose loops are not decoded yet, waits in `state.waiting` and counts later. The pad says `loading`.
- A second tap on a waiting layer takes it back. A second tap on a waiting style leaves it waiting. It waits with its hand (`Wait.hand`), and
  a chapter that a tap opens again keeps the hands of all styles (`isDealt`), or every tap would send the phone for other files.
- Taking out the last layer is allowed: up to 4 bars of silence, then the drums come back.

## Contract

- The DJ writes at least 12 bars ahead, because a locked phone may ask only once a second. Gestures (`throw`, `riser`, `stutter`) go out 8 beats ahead.
  One that begins at `from` of the next score or later, and is missing there, never comes. One that begins before stays as it was.
- It writes only sounds that are in `ready`. If the next style is not there, the chapter goes on.
- `wantsOf` is in the order in which things are needed: what is written, one drum loop to come back with, taps that wait, the rises and hits, the hand, the next style.
  The effects stood last once, and most changes of tempo had none because the memory was full. A rise or a hit that is decoded after its bars were
  written still gets its place (`withEffects`).
- Every dice is made from the seed, the place in the night and the number of taps. So the same night can be played again, and a tap changes only what follows it.

## Files

`state.ts` has the types. `jam.ts` is the way in. `journey.ts`, `hand.ts` and `arrange.ts` choose, `chapters.ts` writes phrase after phrase, `taps.ts` does what the listener asks, and
`course.ts` turns lines into clips. `loops.ts` reads the pack and `score.ts` counts beats and frames. `measures.ts` is for tests and scores only.

## Proving it

- `describe-jam.test.ts` in `src/app` taps every silent layer and loop at random moments: `out` has to bring something in and `none` nothing. Guest and Drop have to answer at once.
  Style pads and layers that sound are tested in fixed states only. Random moments miss rare ones, so what was found by hand has a test of its own.
- `jam.fuzz.test.ts` plays random hours of taps, late loads, a lost Mac and a phone that sleeps, and fails on silence nobody asked for, clashes, or a sound that is not there.
- `npm run score-jam -- <pack.json>` plays 400 evenings, prints 38 numbers and holds 35 of them to a limit. Run it after any change to a chance.
- `npm run render-jam` makes an evening audible, see the `listen` skill. No number says whether it is exciting: give the owner the file.
