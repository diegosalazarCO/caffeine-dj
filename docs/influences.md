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
- Then a heavy riff hits, with the kick, the sub-bass and the distorted middle on exactly the same accents. That is one of two ways, see [Sleep Token](#what-sleep-token-adds).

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

Of the 24 songs that the analysis names, 18 are in the library, by the names of the files. The owner added eight of them on 2026-12-25. The tempos are those that our own
analyser measured, except where the last column says otherwise.

| Song                            | BPM | Nearest room    | Change | Known about it                                                                                   |
| ------------------------------- | --- | --------------- | ------ | ------------------------------------------------------------------------------------------------ |
| _Something About Us_            | 100 | 104.2           | +4 %   |                                                                                                  |
| _About You_                     | 100 | 104.2           | +4 %   |                                                                                                  |
| _CHIHIRO_                       | 110 | 104.2           | -5 %   |                                                                                                  |
| _Topdown_                       | 120 | 125             | +4 %   | Loops of it in Funk, at 125                                                                      |
| _Ruin_                          | 126 | 125             | -1 %   | The analyser is only just sure of it                                                             |
| _Can You Feel My Heart_         | 64  | 125, as twice   | -2 %   | Loops of it in Dubstep, at 138.9                                                                 |
| _WHERE SHE GOES_                | 144 | 138.9           | -4 %   |                                                                                                  |
| _Nightcall_                     | 91  | 93.75           | +3 %   |                                                                                                  |
| _Open Eye Signal_               | 122 | 125             | +2 %   | 122.50, one tempo for the whole song                                                             |
| _Collider_                      | 115 | 125             | +9 %   | 115.00 and steady. The analyser hears it wander, which is wrong                                  |
| _Changes_, Harmonimix           | 139 | 138.9           | 0 %    | Felt as 69.5. The analyser says 96.6, which is wrong                                             |
| _Never Be Like You_             | 120 | 125             | +4 %   | Felt as 60, with one snare in each bar                                                           |
| _Money Trees_                   | 72  | 138.9, as twice | -4 %   |                                                                                                  |
| _I Might Be Wrong_              | 103 | 104.2           | +1 %   | One riff of 4 beats carries the song. It falls away once, by 8 LU, near four fifths of it        |
| _Everything In Its Right Place_ | 124 | 125             | +1 %   | Everything goes round every 10 beats                                                             |
| _Pyramid Song_                  | ?   |                 |        | Five strokes in 16 parts, 3 3 4 3 3, and no drums for the first two minutes. Its beat is a guess |
| _Falling Away From Me_          | ?   |                 |        | Its beat is a guess                                                                              |
| _Watch The World Burn_          | ?   |                 |        | Its beat is a guess                                                                              |

- **Not everything calm lies at 125.** The analysis put _CHIHIRO_ and _Something About Us_ there, but it would pull them by 14 and 25 %. The room at 104.2 is their home.
- **6 of the songs are missing:** _Retrograde_, _Death of Love_, _Bills, Bills, Bills_, _Cocaine Model_, _Do Me a Favour_ and _On My Knees_. There is nothing at all by Mingus.
- **Two songs show faults of our analyser**, the Harmonimix and _Collider_. It was unsure of both, and said so.

## What Sleep Token adds

On 2026-12-25 the owner asked for a heavy influence of Sleep Token, with _Chokehold_ as the example, and most of all for how their songs change in weight. Nine such changes in
seven of their songs were measured. They make the third shape above more exact, and correct it in two places.

| What happens at the change                  | Measured                                                                                     |
| ------------------------------------------- | -------------------------------------------------------------------------------------------- |
| It gets louder                              | By 6 to 15 LU, 10 in the middle case. By 23 out of a bare intro                              |
| The floor goes away first                   | In 8 of 9 changes everything under 90 Hz lies 20 to 45 dB lower just before the blow         |
| The middle gets rough and hardly any wider  | The width comes from above 4 kHz                                                             |
| The tempo stays, and often the snare halves | It falls on beat 3 of each bar, so the same tempo is felt as 47 to 74 BPM                    |
| The voice waits                             | It is silent or far behind for the first bars, and then sings under the wall and not over it |
| Each state has time                         | About 30 s fragile, 36 s heavy. The first heavy part comes after more than two minutes       |

- **The same accents for kick, sub and wall** hold in _Granite_ and _Caramel_. In _Chokehold_ the wall stands still while the kick plays inside it. Both work.
- **_Caramel_ joins this world to the owner's Latin one.** Its light part has almost the drum pattern of _LA VILLA_ (3 + 3 + 2), at 94 BPM against 90, and its heavy part keeps that tempo.

## The voices the owner wants to hear

Four songs, named by the owner on 2026-12-25 for the songs of the Producer. All are in the library.

| Song                                          | BPM | What the voice is like, as measured                                                                                                                                |
| --------------------------------------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Ryan Castro and Kapo, _LA VILLA_              | 90  | Quick, right on the beat, on five notes, with hardly a gap. Good as a moving texture and for a hard stop                                                           |
| Andrés Cepeda, _Besos Usados_                 | 86  | Long notes with real gaps, free in time. The best for new chords                                                                                                   |
| Kaleth Morales, _Todo de Cabeza_              | 126 | One singer in the lines before the chorus, two in the chorus, a sixth or a third apart. Played without a click, so its beats wander                                |
| Silvestre Dangond, _10000 Litros de Old Parr_ | 112 | Much is called out, but several lines are sung and end on a long held word. Then the accordion figure comes in, about every 21 s. The owner hears it as the chorus |

They heard the first sketches and found the singing in _LA VILLA_ too urban for what they like. These are the voices of their own choice, all in the library:

| Song                                            | Who sings                                                            |
| ----------------------------------------------- | -------------------------------------------------------------------- |
| Manuel Medrano, _Si Pudiera_, in a live session | Deep and warm, 80 BPM, steady                                        |
| Manuel Medrano, _Afuera del Planeta_            | The same voice in a studio, 86 BPM                                   |
| Zoé, _10 A.M._                                  | 77.5 BPM                                                             |
| Nina Simone, _I Put a Spell on You_, live       | Free in time, piano and band around it                               |
| Beéle, _No Tiene Sentido_                       | 122 BPM, exactly in tune, an echo in every rest                      |
| Izal, _La Mujer de Verde_                       | 152 BPM, a wordless chant of 8 bars, and one man alone in the verse  |
| Dekko, _Mapalé_                                 | Named on 2026-12-30 for the bounce. A higher voice, around D sharp   |
| Manuel Medrano, _El Malo_                       | The same day. His deep voice, 90 BPM, very steady                    |
| Julio Jaramillo, _Ódiame_                       | Named on 2027-01-02. A tenor over two guitars, a waltz, free in time |

How a voice should sound there, said the same day: "keep the voice in the low spectrum and if possible the voice effects and similar to Fontaines DC". They mean the cover of _Can You Feel My Heart_ for Like A Version. Measured: dark, wide, in a long dense room of 2 to 2.6 s, without an echo that stands out.

## What makes them dance

On 2026-12-27 the owner asked for a strong influence of Fred again, Kapo, Ryan Castro's _SANKA_, _LA VILLA_ and _Ba Ba Bad_ on songs to dance to. Four of these are in the library and were measured. Nothing by Fred
again is, and _Ba Ba Bad_ is not.

| Song                          | BPM | Deep bass, 20 to 60 Hz  | The lows in a bar                   |
| ----------------------------- | --- | ----------------------- | ----------------------------------- |
| Ryan Castro, Dongo, _SANKA_   | 94  | 32 % of all that sounds | A line that moves between the beats |
| Ryan Castro, Kapo, _LA VILLA_ | 90  | 11 %                    | Off the beat                        |
| Kapo, _UWAIE_                 | 103 | 12 %                    | A kick on every beat                |
| Kapo, _OHNANA_                | 105 | 19 %                    | A kick on every beat                |

All four are straight, between 90 and 105 BPM, and their high sounds strike 3 + 3 + 2 twice in every bar. In _SANKA_ and _LA VILLA_ the deep bass sounds in four seconds of five. So the weight is in the bass that
does not stop and in that one rhythm on top, and not in a fast tempo.

## The bounce

On 2026-12-30 the owner handed over a DJ set of Bapari at Boiler Room LA and Travis Scott's _FE!N_, for their bass, their percussion and their rhythms: "the bass is also repeatitive but more dynamic than what you gave me, the
voice sync a lot with sub and bass. I think this is more latin, and could be a good mix with our synth and voices".

| Record               | BPM        | Kick                                      | Bass                                                    | Under 60 Hz             |
| -------------------- | ---------- | ----------------------------------------- | ------------------------------------------------------- | ----------------------- |
| Bapari, the set      | 140 to 143 | Five in a bar, as 4 + 4 + 3 + 3 + 2       | Pure sub, strikes with every kick, falls in each stroke | 83 % of all that sounds |
| Travis Scott, _FE!N_ | 148        | On the even steps, with a hole in the bar | Sub with body above it, long strokes                    | 46 %                    |

The bass is dynamic because it strikes again with the kick, not because it gets louder and softer. The voice lands on the kick about twice as often as chance would have it, in short pieces, like a drum. Little
else sounds, so there is room above for synthesizers and a far voice.

## Pop Smoke

Handed over on 2027-01-02, for the Producer in general and not for one song: "the melody of DIOR as heavy influence that can match in a voice could be used. Some bass lines inspiration, and production". Measured from the files:

| Record          | BPM | Drums                                               | Bass                                                     | What carries it                                                      |
| --------------- | --- | --------------------------------------------------- | -------------------------------------------------------- | -------------------------------------------------------------------- |
| _DIOR_          | 142 | Hats on 3 + 3 + 2 twice, the snare on 12, then on 8 | Three notes, long, distorted, sounds 38 % of the time    | A high, wide tune in G minor whose fourth is raised by a half tone   |
| _GATTI_         | 143 | The same hats, the snare on 8, then on 12           | Nearly all on the root, slides, 77 % of it under 60 Hz   | The bass and the empty space over it                                 |
| _For The Night_ | 126 | Few hats, hardly a kick: the bass does its work     | Six notes that move with the chords, 1.5 dB under it all | A plucked guitar, alone for 15 s, that never stops under the singers |

Our way with it: one foreign note in a minor tune, a bass that slides and then rests, a snare that changes its place every bar, and a guitar that stays under the singer.

## Three teachers of tension

On 2026-12-26 the owner named three more influences: Nils Frahm for tension, synth sounds, melody, chords and progression, The Blaze for structure, sounds, instruments and above all voices and their pitch (_EYES_), and _Nada_ by Zoé with Enrique Bunbury for tension, emotion and voice. We measured the songs, _EYES_ from a live performance and not from the record. They teach how something works. No melody, chord sequence, riff or bass line of theirs goes into a song of ours.

| Who        | What happens there                                                                                                                                                                        | What it means for our songs                                                         |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Nils Frahm | He keeps back one thing at a time. In _All Melody_ the kick comes at 2:14 and the bass at 3:50. The chord stands, and one day the ground under it moves                                   | Fewer events. The first new bass note is a moment of its own                        |
| Nils Frahm | He cuts the kick on one beat, for whole rounds. At the summit it is gone, and its return is the reward                                                                                    | A peak may lose something instead of adding more                                    |
| The Blaze  | In _EYES_ nothing pumps before the release and then everything does, though it gets only 3.8 LU louder. At its height there is no kick, and the music still breathes as if there were one | The pump can be kept back like a drop                                               |
| The Blaze  | Voices lower and bigger than life, two at a time (one reading), in a long room that falls and is never cut to nothing                                                                     | A changed voice that sings in front keeps its slides, its breath and its consonants |
| _Nada_     | The voice hovers between two neighbouring half tones while the chords move                                                                                                                | A tune can be two notes if the harmony travels                                      |
| _Nada_     | Two singers take turns and sing together for the first time after two thirds of the song (one reading). Nobody fills their rests                                                          | Two voices may each have half of a song, and their meeting is the climax            |

**How long they wait:** _Nada_ and Frahm more than two minutes (145 s in _Nada_, 198 in _All Melody_), The Blaze about one (67 and 64 s), like the owner's favourite of our sketches (64). A longer wait is a choice and no rule.

**Where they disagree** a song has to choose. The Blaze sing in thirds and _Nada_ does not. _All Melody_ counts rounds of 18 beats, the others bars of four.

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
