# The Producer

Ideas for a third DJ that makes new songs. The Selector plays whole songs and the Remixer plays parts of them. The Producer would take only
how such songs are built, and fill that with sounds of our own. The owner brought these ideas on 2026-12-25, together with the analysis of their
taste in [influences.md](influences.md).

**This is a direction and not an approved plan.** Nothing here is built, and `decisions.md` wins where the two disagree. What the text said
about the code was checked on the same day, and corrected where it was different.

## What is there already

| There                                                                                                                                                          | Where                                                                        | Good for                                                                       |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Music in layers: kick, snare, hats, percussion, bass, chords, lead, voice. Bass and chords go together                                                         | `src/core/jam/loops.ts`                                                      | Seven roles that a song can be written for                                     |
| Five fixed tempos and one key for each. Two pairs stand 4 to 3, and 156.25 BPM stands alone                                                                    | `ROOMS` in the same file                                                     | Layers of one tempo are in time. Leads and voices still have to fit the chords |
| For each song that was split: the level of four layers on every beat, the notes of chords and voice on every half beat, its parts, sung lines, hooks and riffs | `~/DJ-Packs/remixer/listen.py`, results in `~/DJ-Packs/read-2` for 412 songs | Most of a map of how the song is built                                         |
| A band with pads for drums, hats, bass, chords, a tune and percussion, played from patterns, with computed and CC0 sounds                                      | `src/core/bridge`, `src/core/pads.ts`, `src/core/dsp`                        | An instrument that may be heard in public                                      |
| Measuring: loudness, peaks, gaps, beat timing, and three bands for every bar                                                                                   | `scripts/listen.ts`, `score-mixes`, `render-jam`, the analyser               | Throwing bad drafts away before anybody hears them                             |

## How a modern song is built

Upwards first, and then by taking away.

1. **Build the peak first.** Stack all seven roles until 8 bars feel like the climax. That is the ceiling.
2. **Carve the rest out of it.** Intro, verse and break are mostly the same 8 bars with layers muted or filtered, so that the listener waits for the
   whole.
3. **Three things at once are enough:** a rhythm, a bed of chords and bass, and one spotlight, which is the voice or the lead and rarely both. The Remixer
   keeps that rule already.
4. **Change something every 4 or 8 bars.** The bass leaves for a bar, a snare is thrown into an echo, everything stops half a beat before the
   downbeat. The Selector's touches and the breaks of our band do exactly this.

A starting point and not a formula. The shapes in [influences.md](influences.md) bend it: the slow bloom has one long rise and no second verse, and
from fragile to crushing goes from the first row straight to the fourth.

| Part            | Bars    | What plays                                                                 | What it is for                                                                                |
| --------------- | ------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Intro           | 8 to 16 | Hats, filtered bass and chords, a little percussion or lead                | Leaves the sub-bass empty, so that the first kick has weight. Sets the mood within seconds    |
| Verse           | 16      | Kick, snare, hats, bass, chords, and a voice or a sparse motif             | The middle stays open around the voice. Percussion from bar 9 on gives the second half a push |
| Before the drop | 2 to 4  | No kick, no sub-bass. Chords that open, a snare roll, an echo of the voice | Falls by 3 to 4 dB, as the breaks of our band do, so that the downbeat hits by contrast       |
| First drop      | 16      | Everything, with the lead or the voice as the hook                         | Bar 1 lands after half a beat of nothing. New hats or a fill in bar 9                         |
| Break           | 8 to 16 | Chords, a voice or lead, light percussion, no kick                         | Rest. Something melodic or a bass stays, so that it sinks and does not collapse               |
| Second drop     | 16      | Everything and one thing more: a sound, an answer, or half-time            | Has what the first drop held back, so that it is earned and not copied                        |
| Outro           | 8       | The drums go, a lead or the chords ring out                                | Lets go, and leaves 8 steady bars for the Selector to mix out of                              |

That adds up to 74 to 92 bars. The text spoke of 96, which last 2:46 at 138.9 BPM and 3:41 at 104.2.

## Finding a sound of our own

The library is an unusual pair: dark, industrial, heavy and melancholic music beside cumbia, vallenato, salsa and dembow. While
others' songs play, those are kept apart, and a guest comes only from a near genre. In a song of our own, crossing them is what makes a signature.

- **The rhythm of one world with the sound of the other.** The scrape of the guacharaca and the off-beat of the llamador, but a saturated bass
  like that of _Discipline_ and a dark pad in place of accordion and upright bass. Nicolas Jaar, Arca and Tainy work like this.
- **A ghost map of a song you love.** Write down only what comes and goes at every line of 4 bars, and no notes: "Bar 1: dry machine kick and distorted bass.
  Bar 17: wide chords, and the hats at half speed." Then fill every place with sounds, chords and a tempo of your own. The pacing is
  a professional's, and the melody is nobody else's.
- **A small palette.** The page works because it has one flat blue on warm off-white and nothing else. The same for sound: three kicks, a handful of Latin
  percussion through a tape, two basses, one melancholic synth or guitar. Five short pieces with nothing else. Limits make a style sooner than
  theory does.

The first of them can be tried without writing any code of the app. In the pack of 2026-12-25 Vallenato, Dembow, Metal and Metalcore all have loops at
93.75 BPM, and Cumbia, Reggaeton, Metal, Rave and Electronic at 104.2. Loops of one tempo have one key as well, so percussion from the one side fits chords from the
other.

## Five stages

They build on each other, and each is of use by itself.

### 1. Remember what the owner likes

- **The idea:** while the Remixer plays, write every tap into a log on the Mac: which songs together got a round of Loop, which were swapped for which,
  when Mix now came early. After some weeks that says more about taste than any name of a mood.
- **There already:** single loops can be banned by name, and the browser remembers the last ten evenings so as not to repeat them.
- **Missing:** the bridge has no route that takes a tap. One line of JSON for each, added at the end of a file, is how the cache of
  measured songs is written too.
- **Careful:** a tap says little without what was playing and for how long. Mix now can mean impatience and not dislike. And one listener makes few taps: enough
  to weigh a draw, not enough to train a network.
- It stays on the Mac. The demo logs nothing.

### 2. Take the skeleton out of the songs

- **The idea:** go one step past splitting. Strokes with their time and strength, the notes of bass and lead (Basic Pitch is one tool for that),
  the roots of the chords, and the loudness of each bar in three bands.
- **There already:** more than the text knew, see the table above. A ghost map of 412 songs is mostly a matter of reading those files.
- **Missing:** strokes with their strength, the notes of the bass by itself, and swing. The beat map follows the beats of a drummer and not how late the
  strokes between them are.
- **Careful:** notes are not free because the recording is gone. **A melody or a bass line that was written down from a song still belongs to whoever
  wrote it.** What we take over is tempo, form, density, loudness and the feel of a rhythm. Notes of others help to learn which chords and
  shapes the owner likes, stay on the Mac, and are never played as they are in anything public.

### 3. Turn our band into an instrument

- **The idea:** the band plays any pattern and not only its own, with small kits that were put together by hand, such as acoustic cumbia
  percussion with industrial kicks, and with synths of our own for bass, pads and plucks.
- **There already:** kicks, basses and drum and bass are computed, the rest are 3.3 MB of CC0 recordings, peaks are rounded off.
- **Missing:** sounds for the four ways in [influences.md](influences.md): an electric piano with sub-bass underneath, a bass in two layers that opens with
  the kick, a voice on pads, and one layer that may be late.
- **Why it matters:** only this makes music that may be in the demo and on GitHub. What is made of loops of the library stays out of both. It
  may go into a video only as a remix that the owner chooses.

### 4. The Producer itself

- **The idea:** pure code in `src/core` that writes a song of 80 to 112 bars with a beginning and an end, chooses which worlds meet by the log of
  stage 1, and throws a draft away when it measures badly.
- **There already:** the split between writing a score and playing it, seeds, and simulated evenings that count broken rules.
- **Missing:** a judge. `listen.ts` measures loudness, peaks, gaps and timing. It cannot say whether two sounds are in each other's way, and a
  valley that is meant looks like a fault to it. It takes a script of its own that compares the rendered song with its plan: does each part have
  the loudness that was planned, does the drop rise above the break, is the sub-bass gone where it should be.
- **Careful:** measuring finds what is broken and not what is good. Only the owner's ear decides that.
- The limit of two decoded tracks in memory holds here too. A song that is rendered beforehand on the Mac is simply one more track.

### 5. Play along, and take it with you

- **The idea:** the listener locks a groove, draws another chord, and changes the song while it plays, because music that comes out of a button gets boring
  soon. When a sketch is good, one tap writes its layers and its notes as files on the Mac, for a guitar, a real voice and the last mix in Logic
  or Ableton.
- **There already:** pads, locking and swapping in the Remixer, and `render-jam`, which writes an evening as one WAV.
- **Missing:** one file for each layer, and MIDI.
- The figures of cables are a check for the eye: where the wires of the shin, the fingers or the smoke never move, a band of the
  sound may be missing. It does not replace measuring.

## Where to start

The first suggestion, kept as it was. The plan that came out of it is in `references/plan.md` of the private `producer` skill, and changes the order: the sketches come first, and the
heavy one uses synths, because the owner found the loops cut from metal songs poor.

The owner found the first recorded remixes fun but monotonous, so something short to listen to should come before anything on the page.

1. **The log of taps,** because it is small and is worth more with every evening that it has run.
2. **Three sketches of a minute or two on the Mac,** from loops that are there: percussion of Vallenato under chords of Metal at 93.75 BPM, one ghost map of
   a favourite song, and one cut-up voice as a riff. The owner listens and says which direction is theirs.
3. **One finished song from sounds of our own,** in the direction that won. It is the first that may be public, and it shows what the band lacks.
4. **Only then the Producer** on the page, beside the other two.
