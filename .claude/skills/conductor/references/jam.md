# The live Remixer

Contents: [words](#words) · [rules](#rules-of-the-music) · [what the DJ decides](#what-the-dj-decides) · [wishes](#wishes) · [live taps](#live-taps) ·
[contract](#contract) · [files](#files) · [proving it](#proving-it)

A second DJ that plays loops in layers. It is as pure as the conductor: `stepJam(state, event)` gives the next state and, when something
changes, a `Score`: which sound of which layer goes from which beat to which. `src/audio/loop-rig.ts` plays it.
`src/app/jam.ts` loads what `wantsOf` asks for.

## Words

- **Room**: the styles that share one tempo and one key. Slow, 104.17 BPM: cumbia, reggaeton. Fast, 138.89: rock, metal, metalcore, electronic, tropical.
  Dembow, 93.75, and house, 125, each have one of their own. The word never appears on the screen.
- **Hinge**: the two bars between two rooms, and the only way from one to the other.
- **Layers**: kick, snare, hats, perc, bass, band, riff, voice, and `fx` without a pad. The drum loops have 4 bars, the others 8.
  **Perc** is the whole beat of another song without its kick.
- **Bed**: bass and band, always from the same bars of the same song. Every voice and riff has a list of the beds that it fits (`over`).
- **Hand**: the loops of one variation. The first of each layer is the one it is about, the others are there for a change.
- **Variation**: a style and a hand. **Chapter**: a variation in its place, from when it comes to when it goes. **Phrase**: 8 bars in two halves.
- **Base**: the song that a variation is built around. **Guest**: a voice or a riff of a song that the variation is not made of.
- **Part**: what the listener can swap: `drums` (kick and snare), `hats`, `perc`, `bed`, `riff`, `voice`.
- **Line**: a beat on which something may change.
- **Way**: how the next variation comes in: `carry`, `guest`, `drop`, `cut`, `hinge`.
- **Wish**: a tap about what comes next. **Live tap**: one about what plays.

## Rules of the music

They are filters and not chances: a stack that breaks one is never among the options (`stacks.ts`).

1. One loop in each layer. A loop that joins in bar 5 of a phrase plays its own bar 5, or its own bar 1 if it has 4 bars.
2. Riff and voice never sound together. A voice has at most 16 bars, and then rests for at least 8.
3. The percussion never sounds with the snare or the hats of its own song, because it already contains them. Riff and band are never from the same bars.
4. The same stack lasts 8 bars at most, and on a line two layers change at most: more at once sounds like another song.
5. A stack has to carry (`carries`). Hats alone, or a band without drums and with nothing over it, is a hole and not a quiet place: 5 to 11 LU below
   the whole stack. Exempt are the first 4 bars of an evening and the hinge. The listener may make a hole.
6. Two tempos never sound at once. In the hinge kick, snare, percussion, riff and voice leave, and the rest stays under a high-pass that opens. For the first 8
   beats of the new tempo only drums play, until the echo of the old key has gone, whatever the listener holds.
7. No way and no ending twice in a row, except the hinge and an ending without anything. No two full stops within 8 bars.

## What the DJ decides

Each choice is a draw with chances, multiplied by a temper that is drawn once for the night. Nothing follows a timetable.

- **Next style** (`journey.ts`): a style stays for 3 to 5 variations, or 2 to 4 if several are locked in, and for ever if it is the only one. Then comes one of its
  `near` ones, rather in the same room. No night begins with the same three styles as one of the last ten.
- **Next hand** (`hand.ts`): a base first. Every song of the style is the base once before one is it again. Then the kick, snare and hats of one
  song, rather of the base itself, the percussion of another one, the voice and the riff of the base where they fit, and at most one guest. That makes 2 to 4 songs.
  Loops of the last three nights are rare.
- **Phrases** (`arrange.ts`): groove, sing, thin, break, and after each break a peak. In a break kick and bass leave first. Endings: a gap in the drums,
  no kick in the last bar (`lift`), only hats in it, a stop, a stutter, a throw into the echo.
- **Length**: 78 to 124 seconds in whole phrases, and 54 to 84 for the first one, so that everybody soon hears that this is not one recording.
- **The way** (`ways.ts`, `chapters.ts`): one thing after the other, and something always stays. In a `carry` the old band plays on while the new hats come,
  and 4 bars later the new kick and snare. A `guest` is the voice of the next variation over the band that plays, if it fits both. A cut is rare.

## Wishes

What the listener wants to come next (`wishes.ts`, `next.ts`, `swap.ts`). **Nothing of it is heard at once**: what plays goes on up to a line between two
phrases, and only what lies behind that line is written anew.

- `lock` says which styles may come. An empty list means all. If the next variation is not among them, another one takes its place on the same line. If the
  one that plays is not either, the change comes at the end of the phrase after this one.
- `browse` shows another variation of the same style, on another base, or goes back. A place remembers 12 of them (`seen`, `at`).
- `swap` takes the next song for one part. The songs have one order for the whole night, so whoever goes on swapping hears each one that fits before the
  first is back. With another bed, the voice and the riff stay if they fit it, and change if they do not. More than 4 songs are never used.
- `next` brings the next variation at the next line, but not before the one that plays had one phrase of its own.
- A change needs 2 bars of notice (`NOTICE_BEATS`). What comes later than that, or has files that are not decoded, comes 8 bars later.
- **What is shown as next can be written already.** `nextVariation(state, beat)` finds it: the first chapter whose turn has not begun, or else `state.next`. Use it for everything
  that is about "the next one", or a tap changes the one after it. `NextChapter.after` keeps what was known to follow, or a live tap would forget what the listener chose.
- All of this counts before the start too, except `next`. Then the next variation is the one that opens.
- `canSwap`, `canBrowse` and `canHurry` ask the same functions that do the work, so a button and the DJ can never disagree.

## Live taps

A live tap throws away what was planned from its line on, and plans anew around it (`taps.ts`).

- Out: on the next beat, for 32 bars. In: at the next bar line, for 16 bars. A voice waits up to 3 bars more for its next entry, and a riff as long if it would clash
  with the bed that is about to come. If the tempo changes meanwhile, they wait for the end of that echo too.
- Drums tapped on the first beat of a bar come in on beat 2 or 3 and do not wait a bar.
- Drop: from the next bar line only the band with a riff plays on, and the hats if the band is silent. All comes back on a line of 4 bars, 4 to 7 bars later. It ends all
  holds. During a break it does nothing. If the next variation was to come meanwhile, it comes with the drop.
- Guest: a voice of a near style of the same room, or a riff if no voice fits, or else one of another song of the same style, because house and dembow are alone in
  their rooms. It stays for 8 to 15 bars, up to the end of a phrase.
- "Not heard yet" means that `state.asked` has the layer with a line ahead (`isAsked`). A hold alone does not say so: a held bass is silent between two tempos too,
  and a tap on it there has to bring it in and not take it out for 32 bars. The list is only cleaned when a score is sent, so always compare with the beat.
- In the beats of rest before a line, a tap counts for what is heard and not for what is written. A layer that does not come back after it counts as silent, so the tap brings it in, on the line.
- One tap must not undo another that is not heard yet: `withoutLosses` looks at the very line on which that one was due, and asks again if it is not there.
- `canBringIn` says whether a tap would do anything. The pads ask it, so a pad that says "none fits" and the DJ can never disagree.
- A tap whose loops are not decoded yet waits in `state.waiting` and counts later. A second tap on that pad takes it back. The pad says `loading`.
- Taking out the last layer is allowed: up to 4 bars of silence, then the drums come back.

## Contract

- The DJ writes at least 12 bars ahead, because a locked phone may ask only once a second. Gestures (`throw`, `riser`, `stutter`) go out 8 beats ahead.
  One that begins at `from` of the next score or later, and is missing there, never comes. One that begins before stays as it was.
- It writes only sounds that are in `ready`. If the next variation is not there, the chapter goes on, and `state.next.from` moves with it.
- `wantsOf` is in the order in which things are needed: what is written, one drum loop to come back with, taps that wait, the rises and hits, the hand, the next one.
  A rise or a hit that is decoded after its bars were written still gets its place (`withEffects`).
- **Two hands and the effects fit into 110 MB** (`lean` leaves out what is missed least). Where three hands overlap for a moment, the least urgent files wait.
- Every dice is made from the seed, the place in the night and the number of taps. So the same night can be played again, and a tap changes only what follows it.

## Files

`state.ts` has the types. `jam.ts` is the way in, and hands on everything that others may use. `journey.ts`, `next.ts`, `hand.ts` and `swap.ts` choose what comes, `stacks.ts`,
`arrange.ts` and `ways.ts` what sounds together, `chapters.ts` writes phrase after phrase, `wishes.ts` and `taps.ts` do what the listener asks, and
`course.ts` turns lines into clips. `loops.ts` reads the pack and `score.ts` counts beats and frames. `measures.ts` is for tests and scores only.

## Proving it

- `wishes.test.ts` wishes 1,000 times at any moment and checks that what plays is not touched before its line.
- `describe-jam.test.ts` in `src/app` taps every silent layer and loop at random moments: `out` has to bring something in and `none` nothing.
  Random moments miss rare ones, so what was found by hand has a test of its own.
- `jam.fuzz.test.ts` plays random hours of taps, late loads, a lost Mac and a phone that sleeps, and fails on silence nobody asked for, clashes, or a sound that is not there.
  One fault is known and allowed there: a listener who wishes without a pause can get two drops in a row, 6 times in 87 hours.
- `npm run score-jam -- <pack.json>` plays free evenings and hours that are locked to one style, and holds most of its numbers to a limit. Run it after any change to a chance.
- `npm run render-jam` makes an evening audible, see the `listen` skill. No number says whether it is exciting: give the owner the file.
