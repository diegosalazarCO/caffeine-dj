# Decisions

`PRD.md` is the original brief. This file says where we do something else and why. Where the two
disagree, this file wins. The owner can overrule any of it: change the entry, then the skill for that area.

Three promises from the brief are untouched: no copyrighted audio in git, downloads happen only on the
owner's Mac, and hosting costs nothing.

## Ideas added to the brief

| Idea                                          | Why                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Mix by key as well as tempo**               | The brief never mentions key. Two tracks can be perfectly in time and still sound sour together. It is the first thing a non-DJ hears.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| **Order the set for the listener**            | Only about 3 in 10 random pairs of tracks are close enough in tempo to overlap. A better order improves the sound more than any effect.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| **Moods, not playlists**                      | The owner's call: a grid of tiles, as in a Launchpad app, with names like Hacker, Underground, Heavy, Training, Indie and Melancholic. Pick one or more, and the app mixes from everything they have. A playlist is only a way to bring songs in, and its order no longer matters.                                                                                                                                                                                                                                                                                                                                                                          |
| **The Mac listens for the mood**              | A small open model, musicnn, hears what kind of music a song is, and our own measurement adds how full and busy it sounds. It runs in our own TypeScript, with weights of 0.9 MB, because a ready-made AI runtime takes 150 to 300 MB. Songs never leave the Mac.                                                                                                                                                                                                                                                                                                                                                                                           |
| **A mood plays the best 15 %**                | Each tile plays the 15 % of the library that fit it best, and nothing that fits badly. Only a song that would be in no tile goes where it fits best, so that every song can be found. Metal does not fill a metal library, and a tile with few but right songs beats a full one with wrong ones.                                                                                                                                                                                                                                                                                                                                                            |
| **The demo has moods too**                    | The owner's call: a visitor should see what the moods do. The Mac listened to the twelve songs once, and what it heard is in the manifest, so the page needs no model. A tile that no song fits is not shown. That is Sunny.                                                                                                                                                                                                                                                                                                                                                                                                                                |
| **In the demo, a mood has all its songs**     | 15 % of twelve songs is two. They were chosen for their moods, so a tile has every song that fits it well, and a song can be in any number of tiles.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| **In the demo, a mood is heard at once**      | In the studio the live song plays on, because it is one that the owner likes. A visitor stays for a minute or two, so there the next song comes in on the next line of 4 bars. A song that somebody tapped is heard first, and a mood chosen while it plays is the newer wish.                                                                                                                                                                                                                                                                                                                                                                              |
| **Moods without tempo**                       | Training sounds like it needs a fast beat, but on 153 test songs tempo said almost nothing about it, and how full and busy the sound is said a lot. Songs with an unsure beat are now sorted as well as the others.                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| **In doubt, a fade**                          | The analyser says how sure it is, and only a grid that is likely right is mixed on. It also doubts when the off-beats could as well be the beats. A wrong first beat of the bar does not count as doubt: the kicks still land together.                                                                                                                                                                                                                                                                                                                                                                                                                     |
| **A band is judged where the DJ mixes**       | One shaky break or ending used to condemn a whole song, so 31 % of the owner's library never came up on Auto, most of it rock and cumbia. Now a song counts as sure when its beat is clear for 16 bars where it comes in and for 16 where it leaves: 1,037 of 1,268 songs instead of 873. The price is that songs leave a little earlier, before their beat becomes a guess, and that Mix Next at any moment is off the beat in 1 of 4 places of the songs that were gained, against 1 of 9 in the others.                                                                                                                                                  |
| **Published tempos are not the truth**        | The analyser is judged by tempos measured from the sound. Of 52 songs whose maker states a tempo, 18 were off by more than 0.5 %.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| **Room for 5,000 songs**                      | The owner's goal. Lists, search, storage and the choice of the next song have to stay quick with that many, on a phone too.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| **A Mix is known by its link**                | Most of the owner's playlists are YouTube Mixes, which show other songs and sometimes another title each time. The id in the link stays, so a second look adds to the same crate, up to 50 songs a time.                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| **What you delete stays away**                | A song in the Trash does not come back through another playlist that has it. Only deleting a whole crate forgets its songs.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| **One line per measured song**                | Writing the whole cache after each song held up the server for 600 ms at 4,000 songs. Adding a line takes 0.2 ms, and a program that is stopped half way loses nothing.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| **Three refusals and stop**                   | When a site refuses three songs in a row, the download stops and says to wait an hour or two. Knocking on makes it worse.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| **The next song is drawn, not computed**      | Any song that overlaps well may come next, at random, with a mild preference for less stretch. Genre and energy only say which of them are welcome. Always taking the closest one stayed within 10 BPM for 50 songs and gave the same night every time.                                                                                                                                                                                                                                                                                                                                                                                                     |
| **A set is a journey**                        | A few songs of one genre, then another one on purpose, mostly led by our own band, while the energy rises and falls in waves of a bit less than an hour. On the owner's library 24 % of the mixes change the genre instead of 76 %, our band leads about 80 % of those changes instead of 27 %, and the energy moves by 0.08 from song to song instead of 0.21.                                                                                                                                                                                                                                                                                             |
| **The DJ changes its way of mixing**          | The owner's call: the set had become monotonous. On their library 91 % of the mixes were blends, up to 57 in a row. Now the DJ draws a style for every pair, by what suits the two songs, and never the last one again: 20 % blends, 21 % with our own band, none twice in a row. Cuts and fades take turns too.                                                                                                                                                                                                                                                                                                                                            |
| **The music does not drop out in a mix**      | On the owner's songs many mixes sank by 3 to 10 LU in the middle, because the curves were made with loops that never end or rest. Now the bass changes in the middle in a relay too, a blend stays near full level, a sweep leaves the lower voices in, and an echo keeps its bass until the last two beats. Songs are also equally loud more often, because a single stroke no longer decides their level. Of 120 real pairs, the tenth that sinks deepest did so by 7.1 LU or more, now by 4.6.                                                                                                                                                           |
| **The DJ hears a mix before it plays it**     | The worst mixes that were left sank because the plan did not know what the two songs do at that very place. Now the analyser stores how loud every bar is in three bands, and on Auto the DJ takes the first style of its taste in which the music sinks by 2 LU at most, if need be a line of 4 bars earlier or later, or else the one that sinks least. On 102 mixes that had no part in choosing that limit, 5 sank by more than 3 LU instead of 30. Over a night of 120 mixes with songs of its own choice, the old DJ sank by more than 3 LU 42 times and the new one 12 times. Our own band, cuts and a style that the listener chose are not judged. |
| **Follow a machine that slips**               | A song made on a computer can leave its own grid, at an edit or where a loop lies late, and then both drummers are heard apart. Such a song gets a map of its beats too, but does not count as played by people. Of 140 pairs that had no part in building it, 2 of 108 with clear drums were more than 20 ms apart instead of 9 of 105.                                                                                                                                                                                                                                                                                                                    |
| **The DJ touches the songs up**               | Just before a song gets fuller, as at a chorus, the DJ may throw a beat into an echo, take the bass away for a bar, thin the song out or let it stumble, and lets go exactly on the downbeat. At most every 16 bars, about 15 an hour in the owner's library, or it would be about the DJ and not the song. Mix Next never waits.                                                                                                                                                                                                                                                                                                                           |
| **Styles of their own stay with the DJ**      | Relay and Echo exist only on Auto. On a phone there is room for four words beside Moods and Keep effect, and nobody could tell from the word Relay what it does. Whoever chooses a style gets only that, without touches.                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| **The band plays pads, like a launchpad**     | The owner's wish: transitions like those of real DJs on a launchpad, with combinations of the sounds. Before, every bridge was the same two grooves with a bass. Now the band has rows of pads for drums, hats, bass, chords, a tune and percussion in each genre, and seven routines through them, such as changing one column after the other, a tune that two genres play in turns, or a stop before the drop. It does not play the same routine twice in a row, unless no other one fits, as between two songs whose keys nobody knows.                                                                                                                 |
| **The band goes along with both songs**       | It used to play at one loudness, and on real songs it was 1.5 LU louder than them, so the next song arrived as a step down. Now it begins halfway between the two songs and ends as loud as the next one is at its drop. It leaves one bar later for the 7 % of songs that keep their bass back that long, and where the live song has already faded it is there at once instead of joining in slowly.                                                                                                                                                                                                                                                      |
| **The band is recorded**                      | The owner heard both and chose the recordings for all six styles. They come from four libraries that are free for everyone (CC0) and take 3.3 MB as six files, of which a bridge needs two at most. The demo loads 1.1 MB of them right after Start and 1.7 MB at most, because a bridge comes whenever there is no room for the styles before it. A sound that has not arrived after 3 seconds is computed as before, and replaced if it still comes, so the band never waits for the network. Drum and bass, and the kicks and basses that a machine makes anyway, stay computed.                                                                         |
| **The band's peaks are rounded off**          | It plays alone about as loud as the songs, which was 2 LU more than before. Single drums have much taller peaks than a finished song, and the limiter pulled everything down by 4 dB in a usual bridge and by 11 in the worst. A studio rounds them off first, and so do we: now it is 0.4 dB in the median and 2.5 dB at worst beside songs of the usual loudness.                                                                                                                                                                                                                                                                                         |
| **The break before a drop stays quieter**     | Every part of the band was turned to one loudness, so when kick and bass left, the rest was turned up, and in half of the bridges the drop was no louder than the break before it. Now the break may be up to 4 dB under its loudness, the swelling cymbal follows the songs and stays under the drop, and a roll lets go half a beat before it.                                                                                                                                                                                                                                                                                                            |
| **Each routine has its own way in**           | All but one began with the same hats, drums and fill, and shared 88 % of their strokes over the live song. Now they share about half, and hardly any in the first bars. In a talk the next genre now answers before the turn as well, in every bridge. Before, it said nothing in two of three.                                                                                                                                                                                                                                                                                                                                                             |
| **A second fill for each genre**              | A quarter of the bridges played the same bar twice within 7 seconds. The fill that the owner approved is kept for the turn, and another one leads in.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| **A gentle song gets a gentle band**          | The backbeat of the hush was 1 to 4 dB louder than in a full groove. Now it is 1 to 6 dB softer, with recordings that were played softly. The keyboard of jazz plays lower, because the horn has the range of a right hand.                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| **One song, one time**                        | Two videos of a song count as one, and a band rests for up to 8 songs. In the owner's library a few bands hold 40 % of the songs.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| **Moods stay on the main screen**             | Where there is room, and one tap away on a phone, because they are the main way to steer. Leaving a playlist out is a switch further back.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| **Latina, a section for the end of the year** | The owner's wish: only their Latin party music, with one tap. It is one large tile beside the moods and plays only the playlists whose names begin with `Latina - `. Without such playlists there is no tile, so the demo has none. The name is a working title, and it stands only in `SECTION` in `src/core/wish.ts`. See below.                                                                                                                                                                                                                                                                                                                          |
| **Two DJs to choose from**                    | The owner's idea after hearing the first remixes: the first DJ only leads from song to song, and the new one makes something new out of parts of them, so the listener chooses who plays. The Selector plays whole songs, the Remixer plays remixes. Without remixes or loops there is nothing to choose. The demo has both since 2026-12-31.                                                                                                                                                                                                                                                                                                               |
| **Pad with four effects**                     | Left underwater, right thin, up echo, down flanger, silent in the middle. The brief's flanger had no neutral side on a two-way axis.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| **Songs with character, any genre**           | The owner's call. First _House of the Rising Sun_ or that level, but covers of old tunes turned out boring. Now heavy, electronic and melancholic songs by real artists who share them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| **Follow human drummers**                     | Those genres are played by people, and a fixed tempo grid is 85 to 219 ms off on them. We track every beat and bend the next song to it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| **Shorter solos in the demo**                 | A portfolio visitor should hear a mix after about a minute, not four. In the studio, tracks play in full.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| **Numbers instead of ears**                   | Agents cannot hear. `scripts/listen.ts` measures loudness, peaks, gaps and beat timing, and draws a picture, so quality can be checked.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| **Score the DJ on the real library**          | `npm run score-set` plays simulated nights and counts what the DJ decides. `npm run score-mixes` renders real pairs and measures them. A change of the DJ stays only if these numbers get better.                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| **A figure made of cables**                   | The owner's idea for the look: a leg and foot drawn as audio cables, with jack plugs for toes. It dances to the beat and plays the music. See below.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

## The look

The owner's idea, sent as a picture on 2026-12-22. It replaces the black interface in the brief.

- A leg and foot drawn as a bundle of audio cables, thick and hair-thin, with jack plugs for toes. Waves
  run through the cables to the beat, and the cables play the music that is heard.
- One flat blue on an empty, warm off-white page. No outlines, no shading. Since 2026-12-26 the page is dark and the
  one colour is orange, see "Dark, with one orange" at the end of this chapter. Where the points below say blue or the
  colour of the page, they mean those two.
- The current song on the left, the next one on the right, and few controls.

The picture is a reference and may be somebody else's work, so it is not in this repository, and the figure
is drawn from scratch. The owner asked for it before the launch, on 2026-12-23. Out of three versions they chose
the leg that stands on the ball of its foot, with thinner lines, and suggested that it turns.

- **It is a body, not a picture.** `src/ui/leg/body.ts` holds a leg in centimetres, seen by a camera. That is what
  lets it bend, tap and turn without one drawing for each position.
- **It plays the music.** Later that day the owner asked for "a much cooler animation", "maybe adapted to music or
  frequencies", with more beautiful cables, and to keep the movement: "the movement of the leg i like, we should keep that,
  it should not be still". So the turn, the tapping foot and the waves are the same as before, and the sound comes on top
  of them. This overrules the first plan, in which the browser did not listen to the sound.
- **Each kind of cable has its part of the sound.** A sound runs from the thigh to the toes in half a second. The kick opens
  the strong cables into fine lines, voices and guitars take the ropes apart, cymbals lift the hair-thin wires off the skin,
  and the toes are five keys from bass to treble. A strong cable opens and never gets fat, because the owner chose thin
  lines. Three complete versions were built and judged first, and this one takes the best of each.
- **Loud and calm.** What counts is how loud a passage is against the loudest of the same song, or a quiet piano piece would
  never move and a loud song always.
- **A mix is a plug that is pulled out and one that is plugged in.** They run down one cable after another, and what is
  behind them moves to the next song. That can be read in a still picture too.
- **Few strong lines and many fine ones.** On each side one strong cable lies on the edge that the camera sees and is
  never broken, because even hairs look like a stocking and not like a leg. A phone gets fewer cables inside.
- **Each song has a wave of its own**, worked out from its id, and comes in half a crest away from the one that plays.
  In a mix both songs are on the same beat, so with the same wave nobody could see one cable after the other go over.
- **It has the whole page.** At first it stood in the area of the pad, small and lying down on a Mac. The owner
  drew an oval over the page and asked for "max space", behind everything else if need be. Now it stands on the buttons
  and reaches the top of the page on every phone, tablet and Mac. Only a narrow, high window beside another one leaves
  room above it. The wider the page, the further it leans back: on a Mac as in that oval, with the thigh between the
  names of the two songs, and on a phone nearly upright, on its toes.
- **What is in front of it stays readable.** The cables fade out around words, and keep a small distance from the
  wires and plugs. A box behind each word, as before, cut holes into the leg. Only the hint in the corner of the pad
  keeps one.
- **It is WebGL2, in one drawing call.** SVG cannot draw ropes, sleeves and cables that open for every frame. With the
  processor slowed 4 times a frame takes 1 to 2 ms on the size of a phone and of a Mac, half as long as the simpler
  leg in SVG did, and the graphics chip of a Mac needs less than 1 ms. Points are worked out in plain code, so that tests can look
  at each of them.
- **No graphics chip, no leg.** Drawn by the processor it took about 60 ms for each picture, and the buttons waited with it for
  more than a second. The page is whole without it, and the music comes first.
- **The words of the pad moved** into the corner that the leg leaves free, and "Echo" and "Swirl" to the left of
  their cable.
- **The leg waits for slow speakers.** Bluetooth can be 0.2 s behind, and the leg moves when the sound is heard, as far as
  the browser knows that delay. Safari may not say it, and then the leg is a little early.
- **There is a second figure: two crossed legs that sit.** The owner asked for it on 2026-12-24, with a picture of such legs:
  "the same kind of lines of our original leg animation, the waves keep following the music, consider some realistic
  shape 5 fingers and female feminine, the movements the posture should keep the same just smooth movements of feet with
  the tempo / drum bass". So the pose never changes. The foot in the air comes down on every beat and the one below it on
  every other, a kick gives both a soft blow and the bass holds them down. In a song above 132 BPM both take twice as
  long, or they would tremble. That picture is a reference too: the legs are a body of their own, with five toes on each foot,
  and it is not in this repository. On a phone they are as wide as the page, so they do not reach the top of it as the one
  leg does, and the words of the pad stand at its lower edge, as a foot is in the corner where they are otherwise.
- **Its hips are narrow and hardly move, and the dance is in the lower legs and the feet.** The owner saw the first version on
  2026-12-24 and found the hips too wide and too lively, with the movement better in legs and feet. They were 2.4 times as
  wide as the crossed knees and are 1.7 times now. Before, the waves were highest at the hip and every kick threw lines off it.
  Now the waves grow from the knee on, the kick throws its lines off the shin, and both lower legs swing a little at the knee
  with their foot. In a loud song the hips move 0.6 cm instead of 1.9, and the feet 2.8 cm instead of 1.1.
- **All figures are the same machine.** A figure is a `Design`: its limbs, the cables on them, how they stand and how they
  dance. What a limb hears, how its cables open and how a mix goes over is the same code. New is only that one leg can lie in
  front of another: its skin is painted in the colour of the page and hides what is behind it.
- **There is a third figure: a hand that holds a cigarette.** The owner asked for it on 2026-12-24, with a picture: "the female hand
  holding a cigarette rendered in the blue cable-art illustration style, keeping the proportions, posture, remember to keep the
  same framework of sound wave cable music visualization". So the pose never changes, and it is never squeezed to fit a page.
  The hand sways 1.2 degrees at the wrist, the cigarette nods between two fingers, and the ring and the little finger tap like
  keys. The arm ends in five jacks, which are played as the toes are.
- **The cigarette burns below the names of the songs.** The hand first was as large as the page allows, and on a phone the name
  of the next song lay over the burning end, which is what the picture is about. So on an upright page it is smaller where it has
  to be: by 7 percent on a phone, and by 27 percent on the low page that Safari leaves. The wires and the smoke above that end
  still go behind the name.
- **The sound runs from the wrist to all ends at once:** into the nails, down the arm into its plugs, and up the cigarette, where
  it comes out as smoke. The smoke is two more cables. The wave of the song pushes them further the higher they are, and the
  loops of one open with its voice.
- **The hand is drawn flat, and its lines follow the picture.** The legs are bodies that a camera sees from all sides. A hand with
  bent fingers would have been a much harder body, and it never turns. So each finger is a ribbon between two lines, with
  joints. The owner wanted the proportions and the posture of the picture, so the two edges of each limb and most cables were
  traced from it, much closer than with the legs. The picture itself is not in this repository. It came from the
  owner, and whether somebody else made it is not known here. If so, this drawing follows it closely enough to ask them.
- **It changed nothing on the two others.** They were compared before and after, number for number, in twelve rooms, at rest,
  loud and in a mix. A frame of the hand takes about 40 percent longer than one of the leg, as it has more
  points: 1.4 ms against 1.0, with the processor slowed 4 times.
- **The DJ changes the figure.** On 2026-12-24 the owner asked that the animations change by themselves, "not necessarily when
  changing a song", left the moment to us, and wanted the menu to stay. It works like the lights of a stage: the change comes
  on the first beat of a chorus or a drop, where the DJ also touches the sound, and at the earliest after 45 seconds. A figure
  that has been there for 80 seconds need not wait for one: the next group of eight bars will do, unless a chorus is less than
  16 bars away. In a mix the figure stays, as its cables show the mix. If one is asked for, or the music pauses, while the figure
  is on its way out for the DJ, it comes back and the change waits for the next such moment. In simulated nights on the owner's library that makes 40
  changes an hour, one about every 90 seconds, and more than a third of them on a chorus. In the demo it is a quarter, as most of
  its drops are in a mix.
- **A change runs down the leg like the sound.** In the last bar the figure runs out through its toes, from the hip on. On the
  beat the next one is drawn from the hip to the toes. For a tenth of a second between them there is nothing, and the next one is
  made then, so that a slow phone does not stumble where somebody can see it.
- **The listener can choose the figure**, in the settings of the studio, which remembers it, and below the songs of the demo.
  Then it stays. `Auto` gives it back to the DJ, and is what a new listener has. Whoever asked for less movement sees no change
  that they did not choose. Where no figure can be drawn, there is nothing to choose.
- **Not corrected:** the slowing down in a brake cut, where its dance goes on at full speed for that one bar.

### Dark, with one orange

On 2026-12-26 the owner asked: "in an parallel ssession redesign ui, palette", with one picture of the player on a Mac: a page
that is nearly black, the same leg in orange, white titles, grey small words, muted pads and filled orange buttons with dark
words. The picture is a reference and is not in this repository. The layout and every behaviour stay as they were, because the
picture shows the page that we had, in other colours.

- **Every colour has one name, in one file.** `src/ui/palette.css` holds the page, the words, the orange and every pad.
  Before, the colours of the pads were in `moods.ts` and `styles.ts`, the page in `page.css` and one grey in a component. The
  three places that cannot read that file, `index.html`, the manifest and the icon, are compared with it by
  `palette.test.ts`, which also measures every pair of words and what is behind them. The next palette is a change of that file.
- **The page is `#0F1115`, words are white, and the one colour is `#F7931A`.** White has 18.9 on the page, the grey of small
  words 7.6, and the orange 8.2, so unlike the blue before it, which had 2.5, it could be words too. Words on an orange button
  are in the colour of the page, at 8.2, as in the picture. White on orange would have 2.3.
- **The figure is one flat orange, not orange to amber.** The picture shades it a little, from about `#F7931A` to `#FFB02E`.
  The painter takes one colour for cables and one for the page, and the owner's first wish for this figure was one flat
  colour without shading. Another session works on `src/ui/leg/` at the same time, so its files were not touched: the
  figure gets its two colours from `Leg.svelte`, as before.
- **The skin still hides what is behind it,** because it was always painted in the colour of the page and never in white. The
  cables still fade out around words, in the dark of the page. Both were looked at with all three figures on a phone, a
  tablet and a Mac. White on a cable would have 2.3, where ink on the blue had 5.2, so the fade now carries more than it did.
- **The pads are the slates of the picture.** A first version kept the hue that each mood had, green for Hacker, purple
  for Underground, much darker and greyer, so that the fourteen genres stayed 0.1 apart in OKLab. The owner saw both and
  chose, on 2026-12-26: "Slate like the picture". So the colours are read out of the picture: slate greys from dark to
  light, two browns, a sand, a brick red for Latina. The three genres that are close to no mood get a slate with a little
  violet, olive and wine. What that costs and how it is paid for:
  - Two slates next to each other are only 0.03 apart, so a genre is known by its name and no longer by its colour.
    `palette.test.ts` now asks only that no two are the same. The name was always on the pad.
  - All have white words, at 4.7 or more. For that the sand and the light grey are darker than in the picture, where white
    has 3.4 and 3.3 on them.
  - The two darkest pads of the picture, `#1C1D21` and `#17181C`, are 0.03 from the page. Ours are a little lighter, so
    that they are still pads.
  - A pad with nothing behind it was a dark grey, which is now what a pad with songs looks like. It is hollow instead: as
    dark as the drawer, with a thin edge.
  - A dark slate that is chosen is no lighter than one that is not. So a chosen pad has a thick orange line at its lower
    edge, as a chosen way to mix has, besides the plug, the cable and the heavier white letters. One that is not chosen
    has grey words, at 5.3 or more, and a thin edge in its own colour, without which it was gone on the drawer.
- **The page for listeners of a broadcast is dark too.** `local-bridge/listen.html` is served alone, to guests in the home
  network, and was still the off-white page with a dark blue button. The owner said on 2026-12-26: "Make it dark". It has
  the page, white words and the orange button with dark words. It cannot read `palette.css`, so `broadcast.test.ts`
  compares its four colours with it.
- **Counts on the pads are in fixed-width digits,** as in the picture, in the font for that which every device brings along.
- **The drawer of songs is a slightly lighter dark, `#171A20`, not a sheet in the one colour.** It was all blue. All orange it
  would be the loudest thing on the page, with a list of songs on it to read, and the pads would lie on orange. Lines between
  songs are grey. "Tap to resume" is on the same sheet.
- **What can be chosen has a thin grey line, and what is chosen a thick orange one,** as in the picture. Before, both were blue.
- **A button that cannot be pressed is a cable without current,** a dark amber with grey words at 4.7.
- **Whoever asks for more contrast gets it:** lighter grey words, 13.0 on the page, and stronger lines. In the mode in which
  the system forces its own colours, the drawings in the colour of words take the system's colour too. Before, the pause
  sign was dark on a dark forced page.
- **The browser is told that the page is dark** (`color-scheme`), so that its own parts, the bars to scroll with and what is
  typed, are dark too. The colour of the bar above the page, the manifest, the icons and the picture for links follow.
- **Not tested:** a real iPhone, where the bar at the top and the page behind the home indicator take the colour of the page.

## Latina

Asked for on 2026-12-23, for four playlists with 321 different songs in a library of 1,241.

- **It is a place and not one more mood.** Moods add up: Party and Sunny play both. Latina and Party plays what is both, so
  its tile is twice as large, and says how many songs it has.
- **The moods are shared out among its songs alone**, as if every other playlist were left out. The other way was to keep the moods
  of the whole library and to take the Latin songs in them. Measured on the owner's songs, that made Party 137 of the 321, Sunny 196 and Late
  Night 148, which chooses little, and left 6 songs in Heavy, 12 in Training and 15 in Indie. Compared with each other they are
  57, 120 and 110, and 12, 49 and 44. Hacker, Underground and Melancholic have none either way, and say so.
- **It begins with all of its songs**, whatever mood was chosen before. Somebody who listens to Hacker and taps Latina wants the party,
  and would get nothing. Turning it off brings the earlier moods back.
- **It has switches of its own for its playlists**, and remembers them. So the four can be kept out of the usual mix and still be one tap
  away, and in January the carols can leave Latina and nothing else.
- **Without its playlists it is off.** When the last one is deleted, the usual mix comes back, and new ones next year do not turn it on.
- **The live song plays to its end**, as with a new mood in the studio. Mix Next brings the first Latin one sooner.
- **Not in it:** a song that another playlist already had when Latina was downloaded, because no song is
  downloaded twice.
- **Another name:** the word on the tile is `label` and changes nothing else. With another `prefix` the folders need new names too, and then the
  Mac listens to their songs again.

## Two DJs

Asked for on 2026-12-24.

- **The Selector** is the DJ that was there before: whole songs, moods, playlists, Latina.
- **The Remixer** plays with parts of the owner's songs. With loops on the Mac it plays live, see "The live Remixer" below. Until
  then it plays recorded remixes: long mixes in which the voice of one song is heard over the drums, bass and band of another.
  Both are made beforehand on the Mac: separating a song into layers takes a neural network and several seconds, and the
  layers of a song need four times its memory.
- **A remix is a crate** whose name begins with `Remix - ` (`REMIX_PREFIX` in `src/core/wish.ts`), and its files are its parts, in the
  order of their names. So the bridge, the decks and the locked phone work as for songs. A part
  lasts under seven minutes, because a phone holds two of them and nothing over ten minutes is played.
- **Parts flow into each other** (`asPart` in `src/core/track.ts`). Each begins and ends with 16 bars for that, so it is heard from its
  first bar to its last, and the mix is a blend or a relay. Treated like songs, one part came in at 37 seconds, and others with a trick.
- **Several remixes can be chosen,** as with moods, and none at all means all of them. They play in the order in which they are listed. When
  the choice changes, the remix that plays goes on first.
- **Neither plays what belongs to the other.** The Playlists page does not show remixes, and the search finds both.
- **Changing the DJ is a wish like any other:** with recorded remixes the live track plays to its end. With loops the change comes after a second:
  the song fades out while the loops come in, or the loops ring out once the first song is there. The moods and playlists that were
  picked for the Selector stay as they are until it is back.
- **Without remixes and without loops the Selector plays**, and nothing on the page tells of another one.
- **Where remixes and loops come from:** for now from scripts outside this repository, in `~/DJ-Packs/remixer` on the owner's Mac. They are in
  Python because the splitter is. They move in once the owner has heard enough of their mixes.
- **Private:** remixes and loops hold the owner's own library, so they never go into git or the demo. Whether one goes into a video is the
  owner's choice, as [New songs](#new-songs) says. The demo has loops of its own, see
  [The Remixer in the demo](#the-remixer-in-the-demo).
- **The Remixer comes first** since 2026-12-31, in the studio and in the demo. The owner: "The Remixer should be the first option". It opens
  chosen wherever there are loops, until somebody chooses the Selector. The studio remembers that choice, but only one that was tapped: older
  versions saved the Selector for everybody, so a device from before opens with the Remixer once.

## The live Remixer

Asked for on 2026-12-24, after hearing the recorded remixes: they were fun, but always the same, and nobody could change
them while they played, as in Launchpad or Remixlive. The DJ should also change styles by itself, so that no two sessions are the same.

- **Loops in layers instead of recordings.** Drums, bass, band, riff and voice, one loop in each at most, plus our own rises and hits. The DJ and
  the listener have the same pads, and a tap always wins.
- **A few fixed tempos, and no stretching.** There were two at first, 104.2 and 138.9 BPM, and there are five now. The Mac
  moves every loop to one of them, and to one key for each. A single tempo would have pulled songs further than they
  can go and still sound like themselves. A beat is a whole number of samples, 27,648 or 20,736, so loops never drift apart, and
  three bars of the slow tempo are exactly four of the fast one.
- **Every loop has 8 bars,** or 4 for drums. The owner heard parts of 4, 6 and 8 bars that did not meet. A loop that joins in bar 5 plays its own bar 5.
- **The tempo changes in two bars of its own**, the "hinge" in the code. Kick, snare, percussion, riff and voice leave, the band and the hats go on under a
  filter that opens upwards, a rise leads into the new tempo, and a hit lands on its first beat. The new band enters later, when the echo of the old
  key has gone. In the first version the bass left at once and there was no rise and no hit: the level fell by up to 11.9 LU.
  Now it is 6.4 at most in the same evenings, less than in some breaks.
- **Bass and band always come from the same bars of the same song,** and a voice or riff sounds only over the bands that the Mac
  found to fit it. Everything else can be combined freely.
- **No timetable.** The order of the styles, the loops, how long a style stays and how it changes are all drawn anew, and the
  browser remembers the last ten evenings to avoid them. In 400 simulated sessions no two had the same order of styles.
- **It never plays what is not there.** Whatever the DJ writes down uses only loops that are already decoded. When the Mac is away it goes
  on with those.
- **All loops together count as one decoded track** and may take 115,000,000 bytes, as much as a song of five minutes. While the DJs
  change over, a song is the other one.
- **Silence is allowed when the listener makes it.** Whoever takes out the last layer hears up to four bars of nothing, and then the drums
  come back. Anything else would bring in something nobody asked for.
- **An evening opens without a kick** for four bars, so that two kicks never meet when one DJ takes over from the other.
- **A tapped layer waits between two tempos** until the new one has begun, and what has a key two bars more where the echo of the old tempo rings on.
- **A change of DJ waits one second,** so that a change of mind is not heard. Once a song fades for the loops, they always come in first,
  even if the listener changes back: the other way there could be a long silence while the Mac was away.
- **When loops appear on the Mac while a remix plays,** the remix goes on until the set stops or the DJ is changed. With loops there, the
  recorded remixes are no longer offered.
- **Pads act when the finger comes down,** as a drum does. A browser makes a click only of the first of several fingers.
- **The last 10 ms of a loop are blended into its beginning** (`closeSeam`). Opus writes the two ends a little differently, and going
  round clicked at 4.9e-4, above our limit of 3e-4. Chromium also decodes every loop 24 samples short and as much too early, and Safari
  does not, so every file has a margin on both sides.
- **Which loops there are** is up to the Mac. A loop the owner does not like can be banned by name.

### The second version

The owner played the first one the same day, and liked the idea. But some layers did not fit, a voice above all. The DJ chose
the next genre by itself without saying with which songs, and the change was drastic. They asked to see what comes next
and to choose another one or swap a song in it, to lock in some genres as with the moods, to stay in one genre for an hour, and for
hi-hats and the like as layers of their own, "like Remixlive".

- **A tap on a genre changes nothing at once.** It locks the genre in, as a mood does for the Selector. If the one that plays is
  not among them, the DJ moves on after the next phrase or two, with a proper mix. The first version changed on the next bar line, and that sounded like a mistake.
- **What comes next is a card with its songs:** the genre, in how many bars, and which song gives the drums, the hats, the percussion, the bass
  and chords, the lead and the voice. The listener takes another song for one of them, goes to another variation or back, or brings it in early.
- **A variation instead of a chapter for each style.** The DJ changes every two minutes or so, but mostly to other songs of the same genre. It leaves a
  genre after 3 to 5 of them, and only for one that is near. So one genre can fill an evening.
- **Few songs at once.** A variation is built around one song: its bass and chords, its lead, its voice, and its drums where they are steady enough. At
  most three others join it. Before, seven layers could come from seven songs.
- **Drums in four layers:** kick, snare, hats, and the percussion of another song. The Mac takes the drums of a loop apart with a small network of
  our own. Its parts add up exactly to the drums that they were, so nothing is lost while all of them play. They are 4 bars long
  instead of 8, which saves the memory that two more layers need.
- **House at 125 BPM and Dembow at 93.75** have rooms of their own, with the same ratio of 4 to 3 between them, so that no song is pulled by more than 8 %.
  Dembow is the slower reggaeton of the library; what lies at 98 to 110 BPM stays in Reggaeton.
- **A voice has to fit its own song first.** The rule for guests compared a voice with how well it goes with the chords of its own song. One that is
  off there passed everywhere. Now such a voice is left out, and a guest needs a good score by itself.
- **The spec wanted two things that exclude each other:** 3 to 5 variations in each genre, and 3 to 6 changes of genre in an hour. We keep the
  first, so it is 3 to 5 changes in half an hour. Whoever wants fewer locks some genres in, and with one of them there is no change at all.
- **After a change of tempo nothing with a key plays while the echo of the old one rings,** which is two bars, whatever is tapped. Between two rooms with
  another echo the old one is cut on the line, so there is no throw and no wait. The DJ itself always begins with four bars of drums.
- **A guest is another song of the same genre where no near genre has loops at that tempo,** as in Dembow. Elsewhere it is a voice or
  a riff of a near genre, one guest in five, or more where only those fit: a colour and not the rule. A guest that the listener calls is of a near
  genre whenever one fits. At first the pad brought any voice of the tempo, so in Tropical always one of a rock or metal genre.
- **The card is true.** A song that the listener swaps in goes before every other wish of the DJ, so it is always heard. In the first draft a lead was
  not, one time in seven. No voice sounds that the card does not name. Swapping may bring more than four songs together, because a limit would leave
  two songs to choose from and not eleven.
- **Each genre that is locked in gets its turn.** The wish for a near genre alone kept one of three out for a whole hour, in half of all sets of three.
- **Three hard cuts an hour at most,** with 700 bars between two of them, and 800 since there is a faster tempo. The owner wants smooth changes, and 400 bars still allowed more in the
  fast genres. The price is that two carries follow each other more often, and about once an hour three or more: the smoothest way
  there is, so we take that over a cut.
- **A quiet place still has something over the chords:** a lead, a voice, the bass or percussion. Since the drums are split, chords with hats alone were
  7 LU below the evening, and up to 17. Breaks weigh more than before, or this rule would have made them rare. The Mac leaves out chords that
  almost stop for a bar, and lifts those of all club songs, which lie 10 LU below their kick.
- **When the Mac gets other loops during an evening,** it goes on with what is in both packs or already on the phone, and opens the new pack with the
  next evening. A next variation that needs a file that is gone for good is replaced at once. While the Mac is only away, what the listener chose waits.
- **"Mix now" lets a variation that has just begun play one phrase first.** Otherwise two quick taps would sound like zapping.
- **Kick, snare and hats come from two methods that decide together:** a small network, trained on the Mac with single strokes that came with Logic,
  and one that learns the sounds of a loop from the loop itself. On 17 loops with known parts they reach 24.9, 9.9 and 6.9 dB for kick,
  snare and hats, against 23.2, 8.9, 6.9 and 22.2, 8.2, 3.0 alone. So hats alone still carry a little of a clap.

### After the second version

- **Loop plays the same songs for longer, and not the same bars.** The owner asked to "loop the current pack one or more times". Each tap adds a round of
  32 bars, about a minute, before the next variation comes, up to four. The DJ goes on arranging, with breaks and voices, because the
  same 8 bars for a minute would be the monotony that the owner did not like in the recorded remixes. One more tap after the fourth round lets go, and Mix now
  ends it as well. A genre that is locked in meanwhile comes after the rounds, because the listener asked for both.
- **Vallenato and Salsa are genres of their own,** at the 93.75 BPM of Dembow. The owner asked for more Latin music, and about 30 of their vallenatos lie
  between 85 and 103 BPM, too slow for Tropical. The fast ones stay in Tropical. The two are near each other, Cumbia and Tropical,
  but not Dembow: the tempo is the same and the party is not. A genre that the Mac has too few loops of says "None".
- **No pad of a genre is lower than 44 px.** In a small window the genres lie in two rows, or the card goes, before a pad becomes lower than that. On a low phone held upright the headline of the start page has one
  line instead of two when there are two DJs, because a third row of genres needs that room.
- **A guest that can stay goes before one of another genre.** With three genres in one tempo, the pad could bring a voice of the other genre
  that had to leave after 4 bars, because the chords changed, while one that could stay was there.

### The third version: heavier, and at five tempos

Asked for on 2026-12-25: "more in the remix, more like Topdown related, dubstep, more in the wide electronic, metal", "and heavy", the cleanest
splitting of layers that can be had, and "a wider range of tempos, so it could go switching or adapting".

- **A genre no longer has one tempo.** Until now each genre lay in one room, and a song that was too slow or too fast for it stayed out. Now a
  genre can have loops at any of 93.75, 104.2, 125, 138.9 and 156.25 BPM: at each tempo for which the library has four songs or more that fit. Which ones
  these are depends on the pack. The pad is still one for each genre, because a listener thinks of Metal and not of a tempo. The DJ
  moves between the tempos by itself.
- **156.25 BPM is new.** It shares no echo with the others, so its old echo is cut on the line. 42 of the songs
  that were chosen for the heavy genres lie within 6 % of it, or of half of it.
- **Slow and heavy songs are counted twice as fast.** A half-time song at 71 BPM fits the grid of 142, and its snare comes on every other
  backbeat. That is what dubstep does too, so these songs and the wobble basses go together.
- **Three new genres: Dubstep, Rave and Funk.** Rave is hard electronic music: Justice, The Prodigy, big beat, electro house. It is not called Electro, because
  nobody could tell that from Electronic on a pad. Funk is house with the bass of a band. It got a pad of its own because songs like Topdown were
  lost among 80 songs of quieter house.
- **Some songs are put together from GarageBand's loops,** where the library has too few: it holds one real dubstep song. Apple gives loops that belong
  together the same first words, so those stay together, and anything that is missing has to fit the bass by its notes. Their layers were never
  mixed, so nothing has to be split. The loops stay on the Mac like all others.
- **Songs are split by another network,** BS-RoFormer SW, and not by htdemucs. On 13 mixes of loops whose layers are known, the middle SDR is 14.0
  dB for drums, 14.4 for bass and 12.3 for the rest, against 9.6, 8.0 and 9.6. Where nobody sings, what it takes for a voice is 96 dB below the mix,
  against 46. It was written anew for this Mac's graphics chip, and it reads the weights as plain numbers, because a file of this kind could run code.
  The one service that is better mixes several networks online, and the owner's music does not go there.
- **A beat is taken apart by three methods instead of two.** A larger network that knows drums in general has half of the vote. On the 17 loops with known parts, kick,
  snare and hats reach 26.3, 13.4 and 11.0 dB, against 24.9, 9.9 and 6.9.
- **A genre keeps a tempo for two variations at least,** and then it is an even chance whether it goes on or moves, mostly to the tempo next to it and rather
  on than back. So an hour in one genre climbs and falls instead of jumping. A new genre rather begins in the tempo that plays, so that one thing changes at
  a time. The card says the new tempo: "Next, in 3 bars, 156 BPM".
- **The DJ does not go back to the genre before the last one** while another near one is free. With more genres near each other, two of them could take turns for half
  an hour. Of genres that are locked in, each has its turn anyway.
- **800 bars between two hard cuts instead of 700,** because at 156 BPM four of them would fit into an hour.
- **Loops of loud songs come from their clearest bars.** The owner listened on 2026-12-25 and found the layers of Metal poor "until leads enter in or voice", and
  those of Rave and Electronic much better. Three things were behind it. Most of what Rave plays was never split, because it is put together from GarageBand's loops.
  The bars that repeat most steadily were chosen, and in metal these are walls of guitar under cymbals and a voice, where the split takes the most away: known guitars
  came out of the clearest bars of the same songs at 16.0 dB instead of 10.1. And the levels of each song were pushed to those of its genre by up to 6 dB. Now rock, metal and
  metalcore take the bars in which a line can be followed, beats whose cymbals do not hiss through, and keep the balance of their own song.
- **In rock, metal and metalcore, voices are the first verse and the first chorus, from the first word.** Before, it was what repeats most exactly, often the
  last chorus, and it was sung over any bars of its song that did not rub. The owner heard that in Vermilion: "voice is not really the first part of the song",
  and it "doesn't match too much on the verses it plays". Now a voice of these genres is sung over its own bars, or over others of its song in which all bars
  but one at most have the same chords. The owner likes the other genres as they are, so there the choice of the bars stays, and a singer may also sing over
  other bars of the own song on the terms of a guest from another one. With the strict rule alone, the songs that can sing over their own band fell from 26 to
  18 in Tropical and from 15 to 8 in Vallenato.
- **A voice may finish its last word while it begins again,** because a cut word is worse than two takes of a singer. But only for half a second: some pickups
  are three beats long, and in Reggaeton and Dembow whole lines were sung at once for up to two seconds.
- **A beat of a loud song needs highs.** The search for beats whose cymbals do not hiss first chose breaks on toms: Spit It Out lost 23 dB of its highs, and Chop Suey! had
  no hats at all. Now a beat has to be within 4 dB of what is usual in its song.
- **No song is stretched by more than one and a half semitones beyond its new speed.** A faster song is higher by itself. Faint was made 3 % faster and two semitones lower at the
  same time, and its guitars wavered. Such a song now takes a key near that of its speed, and has fewer guests. Over 40 songs this is the smallest gain of the three:
  what changed most is which bars are cut and how they are levelled. The error of the highs against the split layer fell from 1.63 to 0.60 dB, and the tone came nearer in all 40.
- **The new pack has a folder of its own, `.pads-3`,** because every loop names its tempo now and an older app cannot read that. So the app from before goes on with
  its own loops until the owner starts the new one.
- **Fourteen genres lie in 4 by 4, 5 by 3 or 7 by 2.** Under 340 px of width they go behind the button, because five names do not fit in a row. Salsa keeps its
  place and says "None" as long as it has no loops, because leaving it out would save no row.

### The Remixer in the demo

Asked for on 2026-12-31: "we can add our finished audios for remixing in demo, and some more stems too, that would make our demo more fun".

- **The pack lies in `public/demo-pads/`:** `pack.json` and one file for each loop, in the format of the Mac. The page reads them as plain
  files. Without a pack, or with a broken one, the Selector plays and nobody hears of another DJ.
- **Two kinds of songs.** The twelve songs of the demo were split with the network of the library, and what comes out keeps their licence. Of our own
  songs only layers that we made are cut: synthesizers, Rhodes, accordion, strings, guitars and basses.
- **Bits of voices are in it, whole lines are not.** Until that day nothing made with a voice of the library was allowed in the demo. The owner changed that:
  "we can use some voices, as they are not the full voice and its modified". So choirs, vowels, a hum and chopped syllables are in. The sung lines of our remixes
  are only in the Remixer on the Mac, because the repository and the page are public, and `CREDITS.md` names whose voices they are.
  This does not make the bits free. If somebody who owns one asks, all loops of that `song` in `pack.json` go, because a band can hold a vowel too.
- **`scripts/demo-pads.ts` names each song and effect that may be in the pack,** by its id. A title is not enough, as our remix of a song is called like the original.
- **What stays out of our songs, and why:** the drums, because some strokes were cut from records and others come from packs that may not be passed on, the
  sounds of GarageBand and Logic, and _I Put a Spell on You_ itself. It counts in slow threes, and nothing else here does. Its metal band is in: it plays four new riffs
  in 4/4 at 156 BPM.
- **The bars were chosen by hand,** from maps of what sounds where, and not by the search that serves 700 songs. The search wants four songs in each
  genre, and twelve songs cannot give it that. The scripts are in `~/DJ-Packs/demo/home/DJ-Packs/remixer`.
- **Genres without loops are not shown in the demo.** In the studio they say "None", because the owner knows that they exist.
- **While the loops are on their way, the page promises nothing** that it would have to take back, such as the first song. Its words fit both the owner's songs and
  other people's, so the demo never says "your songs" or "your Mac".
- **Whose songs these are** stands in the drawer while their parts play: the twelve with licence and source, then our remixes and the bits of voices in them.
- **Smaller files than on the Mac:** 80 kbit/s in stereo and 48 in mono, 38 MB in all. The page fetches a loop only when it needs it.
- **It repeats sooner than the Mac.** `score-jam` on 2026-12-31: no broken rule, but a median of 28 % of the loops of ten minutes come again in the next
  ten, where the limit for the library is 20 %. Twenty songs cannot do better.
- **The demo keeps nothing in the browser** of a visitor, as before.

## New songs

- **What is decided about new songs is kept private,** in `references/decisions.md` of the `producer` skill. That skill is a private repository, joined
  here as a submodule at `.claude/skills/producer`, so a public clone does not have it. The owner asked for that on 2026-12-26: most of the Producer is not
  public.
- **What holds here:** nothing made with a voice or a loop of the library goes into git or the demo, but for the changed bits in
  [The Remixer in the demo](#the-remixer-in-the-demo), and whether a sketch goes into a video is the owner's choice.

## Music videos

- **A sketch can be drawn as a film in which the figure plays its notes.** The owner's idea of 2026-12-26, "for music videos": time travels through the
  body like circulation, "each individual wire or tendon represents a specific note range or instrument", "a sustained note becomes a long, smooth bulge" and
  "quick staccato hits become tiny plugs, connectors, or beads shooting through the wires", and strands braid where instruments lock into a chord. `npm run
render-video -- <sketch> <file>` makes one.
- **Notes take the place of ears.** The figure hears twelve voices, which are bands of a mixed sound, and each cable listens to one. For a song of our own
  every note is known. So `src/core/sheet/` has a `Sheet`, the song as notes, and `Strands`, which says how strong each of twelve strands is at any moment,
  and `SheetEars` hands that to the figure where its hearing was. Nothing of the figure was redrawn: a held note is a long opening of its cable and a hit a
  short one because that is what a cable does with any sound.
- **A strand is an instrument first and a pitch second.** Each role has its strands, in the order that the voices have, low and heavy first: kick 0, bass 1
  to 2, chords 2 to 5, tune 4 to 7, voice 5 to 8, drums 8 to 9, cymbals 10 to 11. Inside its role a note lies by its pitch, between the 5th and the 95th
  percentile of what that role plays, so one stray note does not push all others onto one strand. Roles share strands where they meet, as a leg has
  twelve voices and a song more parts than that.
- **Every stroke shows.** At first the strongest note on a strand counted, and sixteenths on one note were a ripple from 0.8 to 1. Now the level sinks to
  0.15 of itself in the 0.03 s before each new beginning, and a held note under a strike is back after it.
- **A sound needs one bar down the limb in a film,** not the half second of the player, where a hit was 40 percent of the limb and flickered. Thin cables
  swell to four times their width where a note is (`beads.ts`), because in a film of 1920 by 1080 a bead under that was lost.
- **How much sounds comes from the plan of the song,** the curve that a whole song is drawn with before it is made, and not from loudness. A sketch without
  one gets it from how loud each passage was measured. A part that plays alone in the calmest passage still counts 0.63 of a full one, as the film is there
  to show notes.
- **It is drawn picture by picture and not recorded from a screen.** The page (`src/ui/video/`, served only by the dev server and not in the build) is
  asked for one moment of the song after the other, and a picture is taken of each. So no picture is ever late, and the same sketch gives the same film. On
  this Mac a picture of 1920 by 1080 takes 19 ms with the graphics chip, so 32 seconds of film took 21.
- **A sheet is as private as its song.** A `Sheet` holds no sound and no words, but the sheet of a sketch still holds the tune of its borrowed voice,
  note by note. So only sheets of songs made of our own sounds may lie in this repository, and the tests use invented ones. The film holds the song, so
  the script refuses to write it into any git checkout (it goes by where the file really is), the guard refuses a film in git, and `--credit` writes
  into the picture whose song it is.
- **The film reads as music first: a score made of cables.** The first film was the leg dancing, and single notes could not be followed in it. The owner,
  2026-12-26, with a picture of a score in which each instrument is a glowing strand, its pitch its height, and time runs across to a bright line for now:
  "this concept idea was born because of visual representation of music and a mix with organic parts and bio, use the new palette". So the page draws a
  score with the figure's own painter and cable kinds (`score.ts`, `drawing.ts`): time across, pitch up, one strand for each part. A held note is a long
  open stretch of its cable and a hit a short bead, between notes the strand glides as a thin line, and after a rest of a bar it ends. A part that plays a
  chord gets up to four lines, each note on the line nearest in pitch. Drums have no pitch and lie as beads on hair-thin wires at the edges, the kick at
  the bottom. What is to come is thin and pale, and a note opens as it sounds. Two bars of the future show.
- **Three layouts, `?layout=`.** `body`, the default, is the mix: the figure stands on the left, the score on the right. `score` is the score alone with
  a line for now at 60 percent of the width and the past fading to the left. `figure` is the first film. Upright, the body stands below and the notes
  fall from above.
- **In `body` a note lights in the score when it is played, and the body is its echo.** At first the body was now: a strand left its pitch 0.9 s before
  it sounded and opened while it bent into the leg, so the played moment lay in a bundle of crossing lines. The owner, 2026-12-27, having seen both
  films: "i liked both, on the body, i know is more challenging, maybe as the score alone it should highligt when the note is played and not when it
  enters in the organic form". So `body` has the same line for now as `score`, where strands still lie flat at their pitch, and a note opens there. From
  the line the strand, already sounded, bends into the top of a cable that listens to it and runs down the limb. The join is one beat of the song,
  doubled or halved into 0.32 to 0.64 s (0.49 s at 122.5 BPM), so a kick's bead goes into the body while the next beat lights in the score. What reads
  as a blow stays with the sound: the push of the limb on a kick and the step on the bass read the true time (`blow` of the ears), and the dancer's tap
  came from the beat already. Toes, rings and hanging cables show a bead arriving and follow the bead.
- **A role has a colour and a kind of cable,** so that parts can be told apart: the voice is the one orange (`--cable`, a strong cable), the tune a warm
  white, the bass a brick red rope, chords a sand braid, drums grey. The four new colours are named in `palette.css` (`--strand-*`), each over 3 to 1 on
  the page. A style of the painter picks one of eight inks, and ink 0 is the figure's own, so the player paints as before. A soft glow lies under the
  sharp picture in `body` and `score`.
- **A drawing can be the body: the woman of cables.** The owner, 2026-12-30, with a drawing of a woman made of cables and an opening in her head: "use her
  structure body posture, cable design, the hole in her head is designed for using our visual notation of instruments entering on her head and connecting
  with the cables movement inside. keep layers of instruments in the same color just different oppacity or darkness/lightness". Upright, "the notes can come
  from the top"; wide, "in horizontal the graphic notation comes from right as usual". So `src/ui/video/woman/` is a page of its own beside the leg.
- **She is not redrawn: her drawing is a map.** Tracing her into our own cables would have lost her line. So `trace/maps.py`, beside the drawing and outside of
  this repository, finds the paper between two walls, which is a cable, and writes for every place which cable it is, how far along the way from the
  opening it lies, how far from its middle, and which way it can swing. A shader (`body.ts`) moves and lights the drawing by these maps. A sound is a level
  that is read later the further it has to go, so nothing remembers the picture before, and several browsers share one film (`--hands`).
- **The first woman was turned down, and why.** She was blue on cream, as in the drawing, and notes ran through her as solid strokes. The owner, 2026-12-31:
  "what happened with our palette of color? i think orange, also the waves of frequencies kind of got lost, i´d like to get more that separation of
  instruments frequencies and wave animation, and movements to real life". A picture that the owner sends gives the shape. The colours stay ours.
- **An instrument is a wave, read from its own recording.** `song/waves.py`, beside the drawing, measures how loud, how high and how bright each of ten
  instruments is, 200 times a second, and gives it a swing that the eye can follow: about 4 in a second for the kick and 16 for the cymbals. The order is
  the true one, the speed is not. Each has a lane, from the lowest to the highest, and a bright sound has a sharper wave than a dull one.
- **Each instrument has its place in her.** Voice in the throat and the face, pulse at the temple, kick at the heart, bass in the belly, guitars in the arms,
  cymbals in the hair, keys at the collar. Before that any cable could have any instrument, and nobody could tell them apart. They are all one warm light, as
  the owner asked, and differ by how light or deep it is (`--woman-*` in `palette.css`).
- **A wave lights where it is played here too:** now is the lip of the opening. Half a beat later the wave is at its port, and then it runs through her at
  430 units of the drawing a second. What is a blow stays with the sound: the push of the kick, and her mouth, which opens with the voice.
- **She lives by the song** (`pose.ts`). She breathes in for about a second before each line, sings the breath away, and breathes calmly where she does not
  sing. Her head sways over two bars and gives way to the kick, her hair comes after it, and her shoulders sink where the song sinks. The strip with the
  waves hangs on her head and goes with it.
- **She stands there whole, and the camera is still.** The second woman was shown close, so that the waves would be large on a phone. The owner, 2026-12-31:
  "much better but i need to know why its so cropped from the reference i gave". A picture that they send is the framing too. So the arm, the waist and the
  shoulder are in both films from beginning to end, and lines are kept at least as wide as a picture can show. Wide, the score runs on over the empty side.
- **Films have two faces of their own for words.** The owner, 2026-12-31: "we would need to replace fonts to the video creation", then "downloaded kelahi font
  and permanent marker. the tile should be name of the song (medium) - artist (nerviovivomix) (small)". So every film names the song in Kelahi, and below it,
  small and orange, nerviomix in Permanent Marker. They corrected the name on 2026-12-31: "instead of nerviovivomix, it is nerviomix". The other way round the name could not be read. The faces lie in `~/DJ-Packs/videos/fonts/` and not in
  this repository, because Kelahi says "all rights reserved", and `render-video` answers for them (`--faces`). Without them there is no film: a browser
  would quietly take Times. The artist of a remixed song is no longer in the picture, so the text beside the film has to name them.
- **In an upright film the title stands on the left** and clear of what Reels and TikTok lay over a picture: buttons on the right edge, the caption at the
  bottom. Beside the leg with its score it stands under the line of the waves, and over a figure alone above it, so the crossed legs begin a little lower.
- **A clip is cut out of the whole film** and not rendered again, so clip and film cannot differ. It begins on a voice or a stroke and ends on a bar line.
- **On the one leg the voice got cables that begin at the top,** in `body` only: strands 7 and 8 had a twig and hairs there. Two strong cables now hear 7
  and 8, the great rope 6 and the small rope 5. A line enters the body at the strand on which it sounds longest, or it would whip between cables.
- **One kick is one blow.** Ears say how much slower their time runs than the limb's (`slower`), and limb, hang and rings count the time inside a step by
  it. Before, the slowed song was read back and forth inside a step: a kick pushed the limb three times, and a change of fullness ran down four times as
  fast as the notes.
- **Every hit and every note shows.** On a lane of beads a new hit ends the one before; at first a hit that began in the first half of the one before was
  left out, half of the hats in a made-up case. A chord with more notes than its four lines keeps its lowest and its highest and thins the middle. A note
  is cut short only when the part has its four lines and none is free. A part of a voice or an instrument whose notes have no pitch gets a lane of its
  own above the kick. The step of a line and the glow scale with the picture, so 3840 by 2160 draws as 1920 by 1080 does.
- **Not done yet:** strands do not braid on a chord, and the tension of the plan is read and not used. All cables begin at the top of the leg, so the lines
  cross each other in the join, and bass and kick come from the bottom of the score across everything. The kick, the strongest beat, is the smallest
  thing at the line for now. Only the one leg is tuned for `body`: on the
  hand the lines cut across the palm. A voice line enters at one cable while its notes run down the cables of their own strands. The toes are struck a bar
  after the sound. A film that begins in the middle differs slightly in the body from the same moment of the whole film, because the figure began
  elsewhere. A song of the library has no notes and cannot be drawn like this. Only stills were judged by us, and the owner has not answered yet.

## Corrections: how it sounds

| The brief says                                  | We do                                                                                                                                          | Because                                                                                                                                                                                                                                                                                  |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Limit tempo changes to ±10 % and mix anyway     | If tempos do not match, stop one track like a record and start the next on the beat                                                            | Two tracks forced together at the wrong ratio drift apart within a bar                                                                                                                                                                                                                   |
| One effects chain after the crossfader          | A strip per deck for the DJ, a master rack for the listener                                                                                    | Otherwise the listener's thumb and the DJ fight over the same knob, and the DJ cannot thin out one track alone                                                                                                                                                                           |
| Filter, then stutter                            | Stutter, then filter                                                                                                                           | A loop recorded after the filter freezes the filter's rise, so nobody hears it                                                                                                                                                                                                           |
| Load the next track 30 s before the end         | Load it as soon as the current one starts                                                                                                      | Mix Next would do nothing for most of each song. The limit of two tracks in memory still holds                                                                                                                                                                                           |
| Every transition over 8 or 16 bars              | 16 for an automatic Blend or Relay, 8 for the others and for Mix Next                                                                          | A sweep or a roll loses its tension when it lasts half a minute                                                                                                                                                                                                                          |
| Glitch ends in a roll or a tape stop            | Always a roll. The tape stop is for songs whose tempos do not match                                                                            | Each sound then means one thing                                                                                                                                                                                                                                                          |
| Bass swap on bar 5                              | On the middle bar, finished just before the beat                                                                                               | Bar 5 is the middle only of an 8-bar mix                                                                                                                                                                                                                                                 |
| Nothing about what happens to tempo after a mix | Hold it for 4 bars, then return to the track's own speed very slowly                                                                           | Otherwise the first track sets the tempo for the whole night, and later tracks stop matching                                                                                                                                                                                             |
| Nothing about tracks without a clear beat       | A plain 4-second fade                                                                                                                          | Beat-matching to a wrong guess is worse than not trying                                                                                                                                                                                                                                  |
| Nothing about a next track that never arrives   | Loop 8 bars near the end until 64 have passed, then fade out and wait. The music comes back by itself with the next song, for up to 30 minutes | "Continuous mix" has to survive the Mac falling asleep. When the set ended there, all of 30 simulated nights with an outage of 15 minutes stayed silent until somebody pressed Start. Now the music is back about 6 seconds after the Mac. After half an hour nobody expects it any more |
| Effects quantised to 1/4 "or 1 bar"             | The pad follows the finger at once. Buttons snap to the beat or the bar                                                                        | A filter that waits for the beat feels broken                                                                                                                                                                                                                                            |
| Limiter at -0.5 dBFS                            | -1 dBFS, with a real look-ahead limiter                                                                                                        | At -1 the peaks between samples stay just under 0. The browser's own compressor lets peaks through                                                                                                                                                                                       |

## Smaller choices: how it mixes

The brief and the first plan left these open. Each is what somebody who has never heard of DJing would
prefer.

| When                                                 | The DJ                                                                                                                                                                                                                                                                                                                                                                      | Because                                                                                                                                                                                                                                                                                                         |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The key is a guess                                   | Ignores it below 50 % confidence                                                                                                                                                                                                                                                                                                                                            | A wrong key would shorten good mixes for nothing                                                                                                                                                                                                                                                                |
| The demo's next track is still loading               | Plays on past the 32 bars, and loops only when the song itself ends                                                                                                                                                                                                                                                                                                         | A loop sounds stuck. A longer solo sounds like a song                                                                                                                                                                                                                                                           |
| The next track arrives after its moment              | Brings it in on the next line of 4 bars, or on any bar near the end                                                                                                                                                                                                                                                                                                         | Songs change every 4 bars, so an entry there sounds planned                                                                                                                                                                                                                                                     |
| Two songs cannot overlap                             | Lets the first one play almost to its end, or leave where it has cooled down. The owner's call: end by default, and a setting for the rest. Our own band takes over where the song only fades away, but takes 8 bars of that at most, or more only where nobody can be sure of the beat any more. Cuts and fades still come at the very end                                 | Cutting it where a mix would have started hid the last half minute of the song. The band gets no more than 8 bars, because the owner wants to hear such a song almost to its end. It gets those because 38 % of the bridges in the owner's library played over an ending more than 6 dB below the song, now 6 % |
| Nobody can be sure of the beat at the end of a song  | Marks the line from which on it is a guess (`clearUntilBar`), so that no mix and no band of ours plays along with it                                                                                                                                                                                                                                                        | Drums over a wrong beat are worse than losing a few bars. 166 of the 1,037 sure songs have such an ending                                                                                                                                                                                                       |
| It is time for an automatic mix                      | Starts it on a line of 4 bars, not 8, and ends a short one where the outro begins                                                                                                                                                                                                                                                                                           | Build-ups left 26 s of a song unheard on average, now 11 s                                                                                                                                                                                                                                                      |
| A mix leads into the next song                       | Puts its drop, or the last lift up to bar 32 when the drop comes later, at the end of an Echo, Sweep, Glitch, bridge or cut, and in the middle of a Blend or Relay at the earliest                                                                                                                                                                                          | 79 % of the long mixes hid that moment under the other song, now none does                                                                                                                                                                                                                                      |
| The drop comes earlier than the mix is long          | Starts the next song late in the mix                                                                                                                                                                                                                                                                                                                                        | Starting both together buried the drop in every fifth build-up                                                                                                                                                                                                                                                  |
| One track stops like a record                        | Starts the next one at its own speed                                                                                                                                                                                                                                                                                                                                        | After a tape stop there is no tempo left to keep                                                                                                                                                                                                                                                                |
| The next song is of another genre, or cannot overlap | Lets a band of our own lead over in 20 to 30 seconds, on Auto and at most in every third mix: at about three of four changes of genre, because they are rare and meant. It joins in layer by layer in the genre of the song that plays, sometimes with the percussion of the next one in between, goes on alone, turns to the genre of the next song and leaves at its drop | The owner's idea: a launchpad with kits for each genre, played by the DJ and not by hand. Rock, jazz, urban, cumbia, hip hop, house, and drum and bass. Under whole songs it would fight the drums that are already there                                                                                       |
| Build meets a mix that ends                          | Ends the build there, and keeps the tempo still while it lasts                                                                                                                                                                                                                                                                                                              | The roll is timed for the beats of the old track                                                                                                                                                                                                                                                                |
| Two waltzes follow each other                        | Lets them overlap                                                                                                                                                                                                                                                                                                                                                           | Only different metres fight. Two in 3/4 fit as well as two in 4/4                                                                                                                                                                                                                                               |
| Build is held on a song with a triplet feel          | Rolls 1, 1/3, 1/6 and 1/6 of a beat                                                                                                                                                                                                                                                                                                                                         | Halves and quarters would fight the song, and 1/12 is a buzz                                                                                                                                                                                                                                                    |
| A file is shorter than 8 bars                        | Skips it and says "Too short to mix"                                                                                                                                                                                                                                                                                                                                        | There is no room for even one short mix                                                                                                                                                                                                                                                                         |
| Tracks are put in order                              | After tempo, key and artist: stays in a genre for about four songs, and lets the energy rise for eight songs and fall for eight                                                                                                                                                                                                                                             | Three of four mixes changed the genre, as in a shuffle, and nothing gave a night a shape. Loudness no longer stands for energy: it is levelled before anybody hears it, and the Mac now measures the energy of every song                                                                                       |
| Tracks have not been analysed yet                    | Leaves them after the others, and sorts them in the next round                                                                                                                                                                                                                                                                                                              | Finding their tempo means decoding them, and a phone has room for two                                                                                                                                                                                                                                           |

## The songs in the demo

Chosen for character, for their moods, and for a licence that lets us change a song and share the result.

| Song                                | Kept, and why                                                                                                                                                                |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Discipline, Nine Inch Nails         | The first verse and chorus. It opens the set because its bass and drums are there from the first second                                                                      |
| Night Owl, Broke For Free           | Its full beat comes at bar 4. In a build-up the song starts 4 bars late, so that the beat arrives when the other song has gone. In a Blend or Relay it arrives in the middle |
| 34 Ghosts IV, Nine Inch Nails       | The banjo. Leaves while its drums still play                                                                                                                                 |
| Clay Heart, Nihilore                | The middle, with the theme twice                                                                                                                                             |
| Politicold, Severed Fifth           | A riff, then the verse. It stops the beat before it, because 140 and 176 BPM cannot overlap                                                                                  |
| Used, Nihilore                      | The quiet verse, then the wall of guitars. The next song starts after a cut again                                                                                            |
| Fearful, Hungry Lucy                | Starts after a gap without drums, which left a hole in the mix                                                                                                               |
| 13 Ghosts II, Nine Inch Nails       | The part that builds up                                                                                                                                                      |
| Bust This Bust That, Professor Kliq | Starts early enough that its break comes after the mix                                                                                                                       |
| Bad Sign, Brad Sucks                | Verse and chorus                                                                                                                                                             |
| Consequences, Nihilore              | The part with everything in it                                                                                                                                               |
| Her Song, Hungry Lucy               | Verse and chorus. Leaves before its drums stop. From here the first song comes in again                                                                                      |

- **The order** was searched for: ten of the twelve steps overlap, the last one back to the first song included, by at most
  9 % in tempo, and no artist comes twice in a row.
- **The licences** may be CC0, BY, SA and NC. At first only CC0 and BY were allowed, which left stock music and covers. SA asks that
  our cut of the song has the same licence, which `CREDITS.md` says. NC asks that nobody earns money with it, so **the
  demo must never have advertising, a price or a sponsor**. ND stays out, because every mix is a change. A commercial
  recording without such a licence stays out as well, whoever would answer for it: the repository and the page are public.
- **Where the files come from.** Ten are from the artist's own page or upload, or from the Free Music Archive. The files of _13 Ghosts
  II_ and _34 Ghosts IV_ are from a copy that somebody other than the band put on the Internet Archive, because the Free Music Archive has only two others of the
  album. Its _7 Ghosts I_ is the same recording as theirs. The licence is the album's own, which Creative Commons
  announced in 2008.
- **Slow songs are counted double**: 34 Ghosts IV, Clay Heart, Politicold and Used. Otherwise a mix would last up to a minute.
- **A recording of the screen can be claimed.** These songs are also sold, so YouTube may find them in a video of the demo.

## Other speakers and devices

The owner asked on 2026-12-24 for a simple way to send the sound to Bluetooth, AirPlay and other devices.

- **The device chooses its speaker, and the settings say where.** A web page cannot do it for Web Audio on an iPhone or in
  Safari: the AirPlay menu of a page needs an `<audio>` with a file or stream of its own. Chrome can (`setSinkId`), but
  shows the names of the speakers only to a page that may use the microphone, and a DJ should not ask for that.
- **Broadcast** plays the set on every device in the same Wi-Fi. The page records what it plays, the Mac turns
  that into a live MP3, and the others open a link. A phone, a computer and most TVs can play that, and AirPlay and Cast
  take it as well. It is a few seconds behind, so it is for other rooms and not for two speakers side by side.
- **For this the Mac opens a port to the home network,** the only one besides Tailscale, because a TV or a guest has no
  Tailscale. It is there only while a broadcast runs, offers nothing but the sound and its page, and only to somebody
  with the link.

## Corrections: how it is built

| The brief says                                            | We do                                                                       | Because                                                                                                                                                                               |
| --------------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `signalsmith-stretch` as published                        | The same library, with a small patch we keep                                | Version 1.3.2 forgets all but one scheduled change, plays slightly sharp by default, and can hang silently in a production build                                                      |
| `web-audio-beat-detector` or Essentia for tempo           | Our own analyser in `src/core/analysis`                                     | The first runs only in a browser, and finds the beat but not the bar. Essentia's licence (AGPL) would bind the whole site                                                             |
| Ogg Opus files                                            | Opus in WebM                                                                | Safari misreads Ogg Opus durations, and older iPhones cannot open it. The sound is identical and nothing is re-encoded                                                                |
| The site detects the Mac over the network, using CORS     | The Mac serves the same site itself                                         | Safari blocks the brief's version, and Chrome would ask every portfolio visitor for access to devices on their network                                                                |
| The demo whenever no Mac is detected                      | The demo at its public address. Anywhere else the Mac is asked again        | That page came from the Mac. After one slow answer, the demo in its place would look as if the owner's songs were gone                                                                |
| Conductor and analyser inside `src/audio`                 | Inside `src/core`, with `src/app` and `src/platform` added                  | They are pure decisions. In the core they are tested in milliseconds, and the Mac and the scripts run the same beat analysis                                                          |
| Node or Bun, with Hono or Express                         | Node with its own HTTP server                                               | One runtime, eight routes, nothing to keep updated                                                                                                                                    |
| Phases, one after the other                               | The contract first, then core, sound, interface and bridge at the same time | Each part is tested against a stand-in for the others, so nobody has to wait                                                                                                          |
| The three-band EQ as a worklet                            | The browser's own filters                                                   | They measured flat within 0.001 dB and need no code of ours on the audio thread                                                                                                       |
| A gain stored for each track                              | The measured loudness, and the gain worked out from it                      | The target can change without measuring everything again                                                                                                                              |
| Stream each track in pieces with `addBuffers`             | The same, with our patch                                                    | In the published version a deck with more than one piece goes silent after 0.14 seconds                                                                                               |
| Demo songs under 15 MB together                           | 20 MB                                                                       | A visitor never loads them all: each is 1.2 to 2 MB and comes when the one before it starts. The first is 1.3 MB, less than the first song of the old set                             |
| Only CC BY and CC0 in the demo                            | Also SA and NC, never ND                                                    | See "The songs in the demo"                                                                                                                                                           |
| 20 GB "soft cap"                                          | 40,000,000,000 bytes, a warning at 36, stops before passing it              | The owner wants at least 5,000 songs, which is 25 to 30 GB. "Warn", "soft" and "max" were three different behaviours                                                                  |
| Files of any length                                       | Up to 10 minutes in the browser                                             | Ten minutes of audio is already 230 MB in memory                                                                                                                                      |
| `Shift` holds the build                                   | `B`                                                                         | Shift+Tab would start a build, and pressing Shift five times opens a Windows accessibility dialog                                                                                     |
| The phone analyses every track                            | The Mac does it, and sends the result with the file                         | A phone would need seconds and a second copy of the song in memory for each track, and the Mac has the time while it downloads                                                        |
| A picker for local files, analysed in the browser (FR-05) | Dropped, with `BeatAnalyzer.worker.ts`                                      | The demo brings its own songs and the studio has the whole library, so nobody needs it. Every song comes with its analysis: from the manifest in the demo, from the Mac in the studio |
| Newest TypeScript                                         | TypeScript 6                                                                | Svelte's checker supports 7 only experimentally                                                                                                                                       |
| The tools that measure and check in C or C++, for speed   | TypeScript and Python as they are, on all cores, with one shared ruler      | Asked 2026-12-30 and measured: ffmpeg and numpy already do the heavy maths compiled. A song's check was 20 minutes of an agent writing scripts and 3 of programs running              |

## Known limits

- **Spotify, Apple Music, Tidal and Deezer playlists cannot be downloaded.** They are encrypted. The
  playlist has to be on YouTube, YouTube Music, SoundCloud or Bandcamp.
- **iPhone:** iOS 18.4 or later, but not 26.0 or 26.1, where installed web apps go silent after the first
  launch.
- **The Mac sleeps when its lid closes**, whatever `caffeinate` does, unless it has power and a display.
- **Some mixes will be off the beat.** On 150 songs that the analyser was not built with, it can mix on 9 of 10
  grids that it is sure of. Most of the others are off by 25 to 50 ms, and 4 were wrong. Bands whose tempo wanders
  are the weak spot: 7 of 15. On 303 real songs that were made to drift like a band, about 85 % of the sure ones are on the beat
  both where they come in and where they leave. The key would clash in about 3 songs of 100 that it is sure of.
- **Hacker and Underground are a guess, and Indie is right about half the time.** The numbers for each mood are in
  the `track-analysis` skill.
- **The live Remixer has not been on an iPhone yet.** Several fingers at once, a locked screen, a call, heat and memory over an evening
  are open. What was measured is in the skills `audio-engine` and `conductor`.
- **Broadcast has been tried between Chromium, Safari in the iPhone simulator and this Mac.** A real iPhone, a TV, AirPlay and
  Cast are open.
- **Not tested so far:** on the iPhone, playing over mobile data and from the Home Screen. Music from the Mac over
  Tailscale has played there, also with the phone locked, on 2026-12-23. That was before the DJ learned to hear a mix
  ahead.
- **Nobody has heard the band as it is now.** The owner heard trial clips of its drums and basses. The finished recordings,
  the chords, tunes and percussion, the second fills and the routines have only been measured. No iPhone has played a bridge
  with two kits in memory yet.

## Waiting for the owner

These have a default, so nothing is blocked.

| Question                                               | Until you say otherwise                       |
| ------------------------------------------------------ | --------------------------------------------- |
| Where does the playlist live?                          | YouTube Music                                 |
| Should tracks play in full, or about two minutes each? | In full in the studio                         |
| Keep playing with the phone locked?                    | Yes                                           |
| May the iPhone start a download on the Mac?            | No, only the Mac                              |
| What should the Mac be called on Tailscale?            | `studio`. The name becomes public permanently |
