# The live Remixer

Contents: [words](#words) · [rules](#rules-of-the-music) · [what the DJ decides](#what-the-dj-decides) · [wishes](#wishes) · [live taps](#live-taps) ·
[contract](#contract) · [files](#files) · [proving it](#proving-it)

A second DJ that plays loops in layers. It is as pure as the conductor: `stepJam(state, event)` gives the next state and, when something
changes, a `Score`: which sound of which layer goes from which beat to which. `src/audio/loop-rig.ts` plays it.
`src/app/jam.ts` loads what `wantsOf` asks for.

## Words

- **Room**: one tempo and one key. There are five: dembow 93.75 BPM, slow 104.17, house 125, fast 138.89 and rush 156.25. A style has loops in one or more
  of them, `pack.rooms` says in which, and every loop names its own. So do not ask for the room of a style. The word never appears on the screen.
- **Home**: a style in one room. A variation has one, and everything that is looked up in the pack is looked up by home.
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
2. Riff and voice never sound together: a riff leaves where the pickup of the next voice begins. Only the last word of a voice may ring on over a riff, and over the pickup of the same voice when it sings a second round (`mayFinish` in `strand-plan.ts`): a cut word is worse. Where ending and pickup lie over each other for more than half a second, whole lines would be sung at once, so there the first round leaves. A voice has at most 16 bars, and then rests for at least 8.
3. The percussion never sounds with the snare or the hats of its own song, because it already contains them. Riff and band are never from the same bars.
4. The same stack lasts 8 bars at most, and on a line two layers change at most: more at once sounds like another song.
   Exempt are a drop or a cut, the way into another variation up to its own bed, and the hinge.
5. A stack has to carry (`carries`). Without a kick it needs the band and one of riff, voice, bass or percussion, and with a kick one more layer. Snare and hats
   are no beat of their own: with a band alone they are 6 to 7 LU below the evening, and up to 17. Only the hinge is exempt. The listener may make a hole.
   `holes` in `measures.ts` reports every one of 2 bars or more.
6. Two tempos never sound at once. In the hinge kick, snare, percussion, riff and voice leave, and the rest stays under a high-pass that opens. Where
   both rooms share an echo (slow with fast, dembow with house, rush with none), it ends with a throw, and for the first 8 beats of the new tempo only drums play, whatever the listener
   holds. Between the others the old echo is cut on the line, so there is no throw, and no tap waits for one. The DJ itself always begins with 4 bars of drums.
7. No way and no ending twice in a row, except the hinge and an ending without anything. No two full stops within 8 bars.
   A carry may follow a carry while the last cut is less than 800 bars ago, because two cuts near each other are worse.

## What the DJ decides

Each choice is a draw with chances, multiplied by a temper that is drawn once for the night. Nothing follows a timetable.

- **Next style** (`journey.ts`): a style stays for 3 to 5 variations, or 2 to 4 if several are locked in, and for ever if it is the only one. Then comes one of its
  `near` ones, rather one that has the tempo that plays, and not the one before the last. Of several that are locked in, one with the fewest turns lately comes, so that each gets its turn. No night begins with the same three styles as one of the last ten.
- **Next tempo** (`spotAmong`): a new style begins in the tempo that plays with a weight of 3 to 1 if it has it, or else in the nearest one. A style stays in a tempo for 2 variations
  at least. Then going on and moving are even, and it moves at the latest when the songs of that tempo would come round again. The chance of a tempo halves with about every 9 % that
  it is away, and turning back counts 0.35. A tempo is not entered for the last variation of a style, because it would be gone at once.
- **Next hand** (`hand.ts`): a base first. Every song that the style has in this tempo is the base once before one is it again. Then the kick, snare and hats of one
  song, rather of the base itself, the percussion of another one, the voice and the riff of the base where they fit, and at most one guest. That makes 2 to 4 songs.
  People know a song by its singer, so of the beds of the base those that its own voice fits come first three times as often (`OWN_VOICE`), and over a bed for which
  there is a voice that was sung over these very bars, the DJ takes no other (`voicesOver` in `arrange.ts`). Only in a turn the voice of one
  variation sounds over the bed of the other, a guest goes on after it, and what the listener taps in is always heard.
  A guest never joins the base's own voice, because the card names one song for each part. One guest in five may be of a near genre, and more where only those fit.
  Loops of the last three nights are rare, and so are those of tonight: the more often and the shorter ago, the rarer, over eight variations.
- **Phrases** (`arrange.ts`): groove, sing, thin, break, and after each break a peak. In a break kick and bass leave first. Endings: a gap in the drums,
  no kick in the last bar (`lift`), no drum but the hats and no bass in it (`hats`), a stop, a stutter, a throw into the echo.
  A song on the card is heard: one that the listener swapped in comes as soon as it may (`swapped`), and a riff or percussion that nobody has heard yet is favoured after the first phrase.
- **Length**: 78 to 124 seconds in whole phrases, and 54 to 84 for the first one, so that everybody soon hears that this is not one recording.
- **The way** (`ways.ts`, `chapters.ts`): in a carry and a guest one thing after the other, and something always stays. In a `carry` the old band plays on while the new hats come,
  and 4 bars later the new kick and snare. A `guest` is the voice of the next variation over the band that plays, if it fits both. After a cut there
  is no other one for 800 bars, so there are three an hour at most.

## Wishes

What the listener wants to come next (`wishes.ts`, `next.ts`, `swap.ts`). **Nothing of it is heard at once**: what plays goes on up to a line between two
phrases, and only what lies behind that line is written anew.

- `lock` says which styles may come. An empty list means all. If the next variation is not among them, another one takes its place on the same line. If the
  one that plays is not either, the change comes at the end of the phrase after this one.
- `browse` shows another variation of the same style, on another base, or goes back. A place remembers 40 of them (`seen`, `at`): with 12, a listener could browse for ever and not reach every tempo.
- `swap` takes the next song for one part. The songs have one order for the whole night, so whoever goes on swapping hears each one that fits before the
  first is back. With another bed, the voice and the riff stay if they fit it, and change if they do not. The DJ
  never deals more than 4 songs. Whoever swaps single parts can get up to 6, because a limit would leave them 2 songs for the hats and not 11.
- `next` brings the next variation at the next line, but not before the one that plays had one phrase of its own.
- `again` is Loop on the screen: the line of the next variation moves by a round of 32 bars, and the DJ goes on with the hand that plays, in new phrases.
  Nothing repeats bar by bar. At most four rounds are ahead (`MOST_ROUNDS`), and the tap after that brings the planned line back. `state.again`
  names the variation by its number, so it means nothing for the ones after it, and `againOf` works out how many rounds are left from the distance to the
  line. Mix Next ends it. A lock does not: the genre that is locked in then comes after the rounds. While two variations are mixed, it counts for the one that comes in.
- A change needs 2 bars of notice (`NOTICE_BEATS`). What comes later than that, or has files that are not decoded, comes 8 bars later.
  A change of tempo that is written already is taken back in its last bar if what follows is not decoded.
- **What is shown as next can be written already.** `nextVariation(state, beat)` finds it: the first chapter whose turn has not begun, or else `state.next`. Use it for everything
  that is about "the next one", or a tap changes the one after it. `NextChapter.after` keeps what was known to follow, or a live tap would forget what the listener chose.
- All of this counts before the start too, except `next` and `again`. Then the next variation is the one that opens.
- `canSwap`, `canBrowse` and `canHurry` ask the same functions that do the work, so a button and the DJ can never disagree.

## Live taps

A live tap throws away what was planned from its line on, and plans anew around it (`taps.ts`).

- Out: on the next beat, for 32 bars. In: at the next bar line, for 16 bars. A voice waits up to 3 bars more for its next entry, and a riff as long if it would clash
  with the bed that is about to come. If the tempo changes meanwhile, they wait for the end of that echo too, where there is one.
- Drums tapped on the first beat of a bar come in on beat 2 or 3 and do not wait a bar.
- Drop: from the next bar line only the band with a riff plays on, or with the percussion where no riff fits, and the hats if they sounded. A band that was silent comes in, unless the
  listener took it out. While the echo of an old key rings, it is the hats and the percussion. All comes back on a line of 4 bars, 4 to 7 bars later. It ends all
  holds. During a break it does nothing. If the next variation was to come meanwhile, it comes with the drop. Between two tempos it does nothing
  if the next variation is not decoded.
- Guest: a voice of a near style of the same room, or a riff if no voice fits, or else one of another song of the same style, because a home such as dembow at 93.75 has
  no near style in its tempo. One that can stay for its 8 bars goes before one of a near style that cannot. It stays for 8 to 15 bars, up to the end of a phrase. `canCallGuest` says whether a tap
  would do anything, with the same search.
- "Not heard yet" means that `state.asked` has the layer with a line ahead (`isAsked`). A hold alone does not say so: a held bass is silent between two tempos too,
  and a tap on it there has to bring it in and not take it out for 32 bars. The list is only cleaned when a score is sent, so always compare with the beat.
- In the beats of rest before a line, a tap counts for what is heard and not for what is written. A layer that does not come back after it counts as silent, so the tap brings it in, on the line.
- One tap must not undo another that is not heard yet: `withoutLosses` looks at the very line on which that one was due, and asks again if it is not there.
- `canBringIn` says whether a tap would do anything. The pads ask it, so a pad that says "none fits" and the DJ can never disagree.
- A tap whose loops are not decoded yet waits in `state.waiting` and counts later. A second tap on that pad takes it back. The pad says `loading`.
- Taking out the last layer is allowed: up to 4 bars of silence, then the drums come back. A voice or a riff that the next phrase would bring into that silence
  waits until they are back and comes in over them, in bar 5 of that phrase at the earliest: alone it would play on without the drums.

## Contract

- The DJ writes at least 12 bars ahead, because a locked phone may ask only once a second. Gestures (`throw`, `riser`, `stutter`) go out 8 beats ahead.
  One that begins at `from` of the next score or later, and is missing there, never comes. One that begins before stays as it was.
- It writes only sounds that are in `ready`. If the next variation is not there, the chapter goes on, and `state.next.from` moves with it.
- A next variation whose opening file is gone for good is replaced by `Jam.replaceLost` in `src/app` with a `browse`, and the card does not count that as a choice of the listener.
  By itself the DJ looks at that only in the last phrase before the line (`withinReach`).
- `wantsOf` is in the order in which things are needed: what is written, the first kick, snare, hats and percussion of the variation that still plays while the next one is written already, taps that wait, the rises and hits, the hand, the next one.
  A rise or a hit that is decoded after its bars were written still gets its place (`withEffects`).
- **Two hands and the effects fit into 110 MB** (`lean` leaves out what is missed least). Where three hands overlap for a moment, the least urgent files wait.
- Every dice is made from the seed, the place in the night and the number of taps. So the same night can be played again, and a tap changes only what follows it.

## Files

`state.ts` has the types. `jam.ts` is the way in, and hands on everything that others may use. `journey.ts`, `next.ts`, `hand.ts` and `swap.ts` choose what comes, `stacks.ts`,
`arrange.ts` and `ways.ts` what sounds together, `chapters.ts` writes phrase after phrase, `wishes.ts` and `taps.ts` do what the listener asks, and
`course.ts` turns lines into clips. `loops.ts` reads the pack and `score.ts` counts beats and frames. `measures.ts` is for tests and scores only.

## Proving it

- `wishes.test.ts` wishes 1,000 times at any moment and checks that what plays is not touched before its line.
  `wishes-card.test.ts` holds which variation and song the card shows, and that it says the same however often it is asked.
- `taps.test.ts` and its five siblings (`taps-layers`, `taps-silence`, `taps-drop`, `taps-guest`, `taps-guest-next`) tap at any moment. They are split so that the cores share them: together they are the slowest proof of the core.
- `stacks.test.ts` holds `stacksOf` to a plain reference: every stack that the rules allow, no other, in the order of the options.
- `describe-jam.test.ts` in `src/app` taps every silent layer and loop at random moments: `out` has to bring something in and `none` nothing.
  Random moments miss rare ones, so what was found by hand has a test of its own.
- `jam.fuzz.test.ts` plays random hours of taps, late loads, a lost Mac and a phone that sleeps, and fails on silence nobody asked for, clashes, or a sound that is not there.
  One fault is known and allowed there: a listener who wishes without a pause can get two drops in a row, 6 times in 87 hours.
- `npm run score-jam -- <pack.json>` plays free evenings and hours that are locked to one style, and holds most of its numbers to a limit. Run it after any change to a chance.
- `npm run render-jam` makes an evening audible, see the `listen` skill. No number says whether it is exciting: give the owner the file.
