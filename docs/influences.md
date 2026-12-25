# Influences

What the owner's favourite songs have in common, and what that could mean for the DJ. The owner brought this analysis of
a list of their songs on 2026-12-25. The musical part is kept as it came, only shorter. What it said about this project was checked
against the code and the library on the same day, and corrected where the app has moved on.

**These are taste and ideas, not decisions.** Nothing here is approved or built unless it says so, and `decisions.md` wins where the
two disagree. An idea that gets built moves there with its reason. How to get from here to songs of our own is in
[producer.md](producer.md).

## What the songs share

Daft Punk, Charles Mingus, James Blake, Radiohead, Jon Hopkins and Lamb of God look like unrelated worlds. Bright, crowded pop
and the usual four-chord song hardly appear among them. Four instincts do, again and again.

| Instinct                                | What happens                                                                                                                                                                                                                            | Listen to                                                                                                                                                             |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Empty space against physical weight** | One dry, fragile sound stands in a huge empty room: an electric piano, a clean guitar, a whisper. Then a sub-bass, a wall of synths or a down-tuned riff fills the floor                                                                | James Blake's Harmonimixes of _Changes_ (Mala) and _Bills, Bills, Bills_, _Retrograde_, _Death of Love_, _Collider_, _CHIHIRO_, _Falling Away From Me_                |
| **The voice as an instrument**          | Cut into syllables, pitched, vocoded, shifted or looped as a choir, until it works like a lead synth that still aches like a person                                                                                                     | _Everything In Its Right Place_, _Bills, Bills, Bills_, _About You_, _Never Be Like You_, _Nightcall_, _Something About Us_, _Can You Feel My Heart_                  |
| **One riff that hypnotises**            | A single riff or a loop of two or three chords, and no busy changes. The drama is in the pocket and in how the sound mutates. Tension comes from pushing and pulling against the grid: odd groups, swung triplets, accents off the beat | _Open Eye Signal_, _I Might Be Wrong_, _Money Trees_, _Topdown_, _Cocaine Model_, _Ruin_, Slipknot. Mingus belongs here: _Pyramid Song_ was modelled on his _Freedom_ |
| **The pressure cooker**                 | Full drums or full distortion are held back for a long time, layer after layer is added, and then everything is released once                                                                                                           | _Retrograde_, _Pyramid Song_, _Open Eye Signal_, _Do Me a Favour_, _On My Knees_                                                                                      |

_Death of Love_, from James Blake's album of 2026, has the first two at once: trombones, a choir sampled from Leonard Cohen's _You
Want It Darker_ and a pulse in Morse code, with much space between them, over dark synths that keep moving.

## Three shapes of a song

Verse, chorus and drop cover only a small part of this list. These three cover most of it. The numbers of bars stretch with tempo and feel.

### The slow bloom

_Retrograde_, _Open Eye Signal_, _Pyramid Song_, _Do Me a Favour_, _CHIHIRO_

- One cycle of chords or bass repeats for almost the whole song.
- It starts bare: a Rhodes, a hummed voice or a muted analogue bass.
- Percussion comes after about a third.
- The climax is no new chorus. Over the same chords the filters open, the octaves distort, or one huge detuned swell breaks loose. Then it
  strips back to silence.

### The Harmonimix pocket

_Everything In Its Right Place_, the two Harmonimixes, _About You_, _Money Trees_, _WHERE SHE GOES_

- Space is the main instrument.
- The floor is a pure mono sub-bass with few, syncopated drums: rims, late claps, a bouncing club kick.
- A sung phrase of 1 to 2 seconds is cut into 4 to 6 syllables, and those are played as a rhythm. That is the hook. The tails of the
  reverb fill the gaps.

### From fragile to crushing

_Falling Away From Me_, _Can You Feel My Heart_, _Collider_, _Ruin_, _Watch The World Burn_

- Two extremes meet with hardly a warning.
- It opens with an eerie, narrow motif above 400 Hz and no sub-bass at all: a clean guitar, a music box, a breath of voice.
- Then a heavy riff hits, with the kick, the sub-bass and the distorted middle on exactly the same accents.

## Four ways to get that sound

None of this needs much theory. The weight comes from voicing, tiny shifts in time, and contrast between low and high.

1. **The chords.** Start on a warm electric piano: Rhodes, Wurlitzer, or something like a Prophet-5. Minor ninths and suspended chords
   instead of plain triads, and a borrowed chord for tension, such as a major IV or a flat II in a minor loop. High-pass the chords
   at 130 to 180 Hz and put a pure sine with the root underneath. That split is why James Blake and ZHU sound huge and not muddy.
2. **Your own voice as pads.** Hum a line into the phone, without words. Cut four short vowels, put them on four pads, move one up a
   fifth or down an octave, send them through a dark reverb, and play a stutter before any lead synth is written.
3. **Break the four bars.** Keep kick and snare in 4/4, and let the bass or an arpeggio go round every 3, 5 or 6 beats, so its accent falls
   somewhere else each time. For the feel of Flume, XXYYXX and Mingus, play the off-beat hats or the snare 15 to 30 ms late, and keep the
   sub-bass on the downbeat.
4. **Metal weight without a guitar amp.** Split the bass in two: a clean mono sine below 90 Hz for the chest, and a heavily distorted layer
   from 150 Hz to 2.5 kHz, synth or down-tuned guitar, that opens only with the kick.

## What the library says about these songs

Of the 24 songs that the analysis names, 10 are in the library, by the names of the files. These are the tempos that our own analyser measured.

| Song                    | BPM | Nearest room  | Change | Loops of it in the pack of 2026-12-25      |
| ----------------------- | --- | ------------- | ------ | ------------------------------------------ |
| _Something About Us_    | 100 | 104.2         | +4 %   | None                                       |
| _About You_             | 100 | 104.2         | +4 %   | None                                       |
| _CHIHIRO_               | 110 | 104.2         | -5 %   | None                                       |
| _Topdown_               | 120 | 125           | +4 %   | Funk, at 125                               |
| _Ruin_                  | 126 | 125           | -1 %   | None. The analyser is only just sure of it |
| _Can You Feel My Heart_ | 64  | 125, as twice | -2 %   | Dubstep, at 138.9                          |
| _WHERE SHE GOES_        | 144 | 138.9         | -4 %   | None                                       |
| _Nightcall_             | 91  | 93.75         | +3 %   | None                                       |
| _Falling Away From Me_  | ?   |               |        | None. Its beat is a guess                  |
| _Watch The World Burn_  | ?   |               |        | None. Its beat is a guess                  |

- **Not everything calm lies at 125.** The analysis put _CHIHIRO_ and _Something About Us_ there, but it would pull them by 14 and 25 %. The room at 104.2 is their home.
- **14 of the songs are missing**, among them the ones that define the taste most: _Retrograde_, _Death of Love_, both Harmonimixes, _Collider_, _Open
  Eye Signal_, _Everything In Its Right Place_, _Pyramid Song_, _I Might Be Wrong_, _Money Trees_, _Cocaine Model_, _Never Be Like You_, _Do Me a
  Favour_ and _On My Knees_. There is nothing at all by Mingus or Jon Hopkins. A playlist of them would bring the DJ closer to this page than
  any change of the code. Until then their tempos are not measured.

## What it could change in the DJ

The analysis had four ideas. Each stands here with what is already there.

### Half-time as a choice

- **The idea:** 138.9 BPM can also be felt as 69.4, with the snare half as often. That is the home of the Harmonimixes, _Retrograde_, Flume, XXYYXX and _Money
  Trees_, on the same grid of samples as _WHERE SHE GOES_ and metalcore.
- **There already:** songs that are slow and heavy are counted twice as fast, and Dubstep lives on that at 138.9 and 156.25 BPM.
- **Missing:** a loop does not say whether its beat is in half-time, so the DJ cannot choose it. The Mac could mark each beat by where its snare
  falls. Then a variation could keep its bass and chords and drop into half-time, and come back. That would be the cheapest new contrast there is.
- **Also missing:** all five rooms are straight (`feel` in `ROOMS`), so slow triplets as in _Retrograde_ have no place yet.

### Valleys that are meant

- **The idea:** let the music fall by 8 to 14 LU on purpose, so that a bare Rhodes or a cut-up voice stands almost in silence before the wall comes.
- **There already, and it stays:** the Selector takes a mix that sinks by 2 LU at most, and the Remixer never leaves chords alone with hats, because that lay 7
  LU below the evening. Both are right for a party.
- **Missing:** a place where a valley is right. That is a finished song with a beginning and an end, see [producer.md](producer.md). There a valley
  has to be written into the plan, begin on a line of 8 bars and end in the release. The `listen` skill counts a dip of more than 3 LU as a hole, so
  whatever judges a song has to know the plan.

### The voice cut into pads

- **The idea:** besides whole sung lines, take clean vowels of 150 to 400 ms from favourite songs that are not Latin, tune them to the key of the room,
  and play them as a rhythm over the chords.
- **There already:** a voice is a loop of 8 bars that starts where a line is sung.
- **The short way:** let the Mac write such a rhythm as a finished loop of 8 bars and put it in the layer `riff`. The app needs no change for that:
  a riff has to fit the chords, and it leaves by itself when a real voice comes, so the two never fight.
- **The long way:** single syllables on pads, with a pattern that the DJ draws. It gives a new hook each time, but needs a player for single
  strokes beside the loops.
- Vowels from songs of the library stay on the Mac like all loops. The owner's own humming may go anywhere.

### Loops that are not 8 bars long

- **The idea:** a synth or a riff that goes round every 5 or 6 beats inside the usual 8 bars, for the tension of Radiohead and Jon Hopkins.
- **There already:** the player goes round every loop by its own length (`loopOf` in `src/audio/strand-plan.ts`), so it could play one of 5 beats today. `closeSeam`
  is not in the way. It only smooths the last 10 ms.
- **The short way:** write the figure into a file of 32 beats. It works at once, but figures of 3, 5 and 6 beats all leave 2 beats over, so each
  starts again every 8 bars.
- **The better way:** a file of 5 or 6 beats. `beatsOf` gives every layer a fixed length now, so the pack would have to say it for each loop. Then the accent
  really wanders: 3 or 6 beats meet the bar line again after 3 bars, 5 beats after 5 bars. It also takes less than a fifth of the memory.
- **Late hats and snares** go against two things we do on purpose: the Mac pulls strokes onto the grid so that loops of different songs agree, and we count
  more than 20 ms between two drummers as a fault. So lateness must be put in, on one layer and for a whole variation, and
  never be left over by accident. Our own band can already swing (`swing` in `src/core/pads.ts`).
