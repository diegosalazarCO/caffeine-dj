# Decisions

`PRD.md` is the original brief. This file says where we do something else and why. Where the two
disagree, this file wins. The owner can overrule any of it: change the entry, then the skill for that area.

Three promises from the brief are untouched: no copyrighted audio in git, downloads happen only on the
owner's Mac, and hosting costs nothing.

## Ideas added to the brief

| Idea                                          | Why                                                                                                                                                                                                                                                                                                                                |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Mix by key as well as tempo**               | The brief never mentions key. Two tracks can be perfectly in time and still sound sour together. It is the first thing a non-DJ hears.                                                                                                                                                                                             |
| **Order the set for the listener**            | Only about 3 in 10 random pairs of tracks are close enough in tempo to overlap. A better order improves the sound more than any effect.                                                                                                                                                                                            |
| **Moods, not playlists**                      | The owner's call: a grid of tiles, as in a Launchpad app, with names like Hacker, Underground, Heavy, Training, Indie and Melancholic. Pick one or more, and the app mixes from everything they have. A playlist is only a way to bring songs in, and its order no longer matters.                                                 |
| **The Mac listens for the mood**              | A small open model, musicnn, hears what kind of music a song is, and our own measurement adds how full and busy it sounds. It runs in our own TypeScript, with weights of 0.9 MB, because a ready-made AI runtime takes 150 to 300 MB. Songs never leave the Mac.                                                                  |
| **A mood plays the best 15 %**                | Each tile plays the 15 % of the library that fit it best, and nothing that fits badly. Only a song that would be in no tile goes where it fits best, so that every song can be found. Metal does not fill a metal library, and a tile with few but right songs beats a full one with wrong ones.                                   |
| **The demo has moods too**                    | The owner's call: a visitor should see what the moods do. The Mac listened to the twelve songs once, and what it heard is in the manifest, so the page needs no model. A tile that no song fits is not shown. That is Sunny.                                                                                                       |
| **In the demo, a mood has all its songs**     | 15 % of twelve songs is two. They were chosen for their moods, so a tile has every song that fits it well, and a song can be in any number of tiles.                                                                                                                                                                               |
| **In the demo, a mood is heard at once**      | In the studio the live song plays on, because it is one that the owner likes. A visitor stays for a minute or two, so there the next song comes in on the next line of 4 bars. A song that somebody tapped is heard first, and a mood chosen while it plays is the newer wish.                                                     |
| **Moods without tempo**                       | Training sounds like it needs a fast beat, but on 153 test songs tempo said almost nothing about it, and how full and busy the sound is said a lot. Songs with an unsure beat are now sorted as well as the others.                                                                                                                |
| **In doubt, a fade**                          | The analyser says how sure it is, and only a grid that is likely right is mixed on. It also doubts when the off-beats could as well be the beats. A wrong first beat of the bar does not count as doubt: the kicks still land together.                                                                                            |
| **Published tempos are not the truth**        | The analyser is judged by tempos measured from the sound. Of 52 songs whose maker states a tempo, 18 were off by more than 0.5 %.                                                                                                                                                                                                  |
| **Room for 5,000 songs**                      | The owner's goal. Lists, search, storage and the choice of the next song have to stay quick with that many, on a phone too.                                                                                                                                                                                                        |
| **A Mix is known by its link**                | Most of the owner's playlists are YouTube Mixes, which show other songs and sometimes another title each time. The id in the link stays, so a second look adds to the same crate, up to 50 songs a time.                                                                                                                           |
| **What you delete stays away**                | A song in the Trash does not come back through another playlist that has it. Only deleting a whole crate forgets its songs.                                                                                                                                                                                                        |
| **One line per measured song**                | Writing the whole cache after each song held up the server for 600 ms at 4,000 songs. Adding a line takes 0.2 ms, and a program that is stopped half way loses nothing.                                                                                                                                                            |
| **Three refusals and stop**                   | When a site refuses three songs in a row, the download stops and says to wait an hour or two. Knocking on makes it worse.                                                                                                                                                                                                          |
| **The next song is drawn, not computed**      | Any song that overlaps well may come next, at random, with a mild preference for less stretch. Always taking the closest one stayed within 10 BPM for 50 songs and gave the same night every time.                                                                                                                                 |
| **The DJ changes its way of mixing**          | The owner's call: the set had become monotonous. On their library 91 % of the mixes were blends, up to 57 in a row. Now the DJ draws a style for every pair, by what suits the two songs, and never the last one again: 18 % blends, 14 % with our own band, none twice in a row. Cuts and fades take turns too.                   |
| **The DJ touches the songs up**               | Just before a song gets fuller, as at a chorus, the DJ may throw a beat into an echo, take the bass away for a bar, thin the song out or let it stumble, and lets go exactly on the downbeat. At most every 16 bars, about 14 an hour in the owner's library, or it would be about the DJ and not the song. Mix Next never waits.  |
| **Styles of their own stay with the DJ**      | Relay and Echo exist only on Auto. On a phone there is room for four words beside Moods and Keep effect, and nobody could tell from the word Relay what it does. Whoever chooses a style gets only that, without touches.                                                                                                          |
| **One song, one time**                        | Two videos of a song count as one, and a band rests for up to 8 songs. In the owner's library a few bands hold 40 % of the songs.                                                                                                                                                                                                  |
| **Moods stay on the main screen**             | Where there is room, and one tap away on a phone, because they are the main way to steer. Leaving a playlist out is a switch further back.                                                                                                                                                                                         |
| **Latina, a section for the end of the year** | The owner's wish: only their Latin party music, with one tap. It is one large tile beside the moods and plays only the playlists whose names begin with `Latina - `. Without such playlists there is no tile, so the demo has none. The name is a working title, and it stands only in `SECTION` in `src/core/wish.ts`. See below. |
| **Pad with four effects**                     | Left underwater, right thin, up echo, down flanger, silent in the middle. The brief's flanger had no neutral side on a two-way axis.                                                                                                                                                                                               |
| **Songs with character, any genre**           | The owner's call. First _House of the Rising Sun_ or that level, but covers of old tunes turned out boring. Now heavy, electronic and melancholic songs by real artists who share them.                                                                                                                                            |
| **Follow human drummers**                     | Those genres are played by people, and a fixed tempo grid is 85 to 219 ms off on them. We track every beat and bend the next song to it.                                                                                                                                                                                           |
| **Shorter solos in the demo**                 | A portfolio visitor should hear a mix after about a minute, not four. In the studio, tracks play in full.                                                                                                                                                                                                                          |
| **Numbers instead of ears**                   | Agents cannot hear. `scripts/listen.ts` measures loudness, peaks, gaps and beat timing, and draws a picture, so quality can be checked.                                                                                                                                                                                            |
| **A figure made of cables**                   | The owner's idea for the look: a leg and foot drawn as audio cables, with jack plugs for toes. It dances to the beat and plays the music. See below.                                                                                                                                                                               |

## The look

The owner's idea, sent as a picture on 2026-12-22. It replaces the black interface in the brief.

- A leg and foot drawn as a bundle of audio cables, thick and hair-thin, with jack plugs for toes. Waves
  run through the cables to the beat, and the cables play the music that is heard.
- One flat blue on an empty, warm off-white page. No outlines, no shading.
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
- **Not corrected:** the slowing down in a brake cut, where its dance goes on at full speed for that one bar.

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
- **Not in it:** a song that another playlist already had when Latina was downloaded, because no song is downloaded twice. _La Plena_ by Beéle, for example, is in 2026
  Recap.
- **Another name:** the word on the tile is `label` and changes nothing else. With another `prefix` the folders need new names too, and then the
  Mac listens to their songs again.

## Corrections: how it sounds

| The brief says                                  | We do                                                                               | Because                                                                                                        |
| ----------------------------------------------- | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Limit tempo changes to ±10 % and mix anyway     | If tempos do not match, stop one track like a record and start the next on the beat | Two tracks forced together at the wrong ratio drift apart within a bar                                         |
| One effects chain after the crossfader          | A strip per deck for the DJ, a master rack for the listener                         | Otherwise the listener's thumb and the DJ fight over the same knob, and the DJ cannot thin out one track alone |
| Filter, then stutter                            | Stutter, then filter                                                                | A loop recorded after the filter freezes the filter's rise, so nobody hears it                                 |
| Load the next track 30 s before the end         | Load it as soon as the current one starts                                           | Mix Next would do nothing for most of each song. The limit of two tracks in memory still holds                 |
| Every transition over 8 or 16 bars              | 16 for an automatic Blend or Relay, 8 for the others and for Mix Next               | A sweep or a roll loses its tension when it lasts half a minute                                                |
| Glitch ends in a roll or a tape stop            | Always a roll. The tape stop is for songs whose tempos do not match                 | Each sound then means one thing                                                                                |
| Bass swap on bar 5                              | On the middle bar, finished just before the beat                                    | Bar 5 is the middle only of an 8-bar mix                                                                       |
| Nothing about what happens to tempo after a mix | Hold it for 4 bars, then return to the track's own speed very slowly                | Otherwise the first track sets the tempo for the whole night, and later tracks stop matching                   |
| Nothing about tracks without a clear beat       | A plain 4-second fade                                                               | Beat-matching to a wrong guess is worse than not trying                                                        |
| Nothing about a next track that never arrives   | Loop the last phrase, then fade                                                     | "Continuous mix" has to survive the Mac falling asleep                                                         |
| Effects quantised to 1/4 "or 1 bar"             | The pad follows the finger at once. Buttons snap to the beat or the bar             | A filter that waits for the beat feels broken                                                                  |
| Limiter at -0.5 dBFS                            | -1 dBFS, with a real look-ahead limiter                                             | At -1 the peaks between samples stay just under 0. The browser's own compressor lets peaks through             |

## Smaller choices: how it mixes

The brief and the first plan left these open. Each is what somebody who has never heard of DJing would
prefer.

| When                                                 | The DJ                                                                                                                                                                                                                                     | Because                                                                                                                                                                                                                                                                           |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The key is a guess                                   | Ignores it below 50 % confidence                                                                                                                                                                                                           | A wrong key would shorten good mixes for nothing                                                                                                                                                                                                                                  |
| The demo's next track is still loading               | Plays on past the 32 bars, and loops only when the song itself ends                                                                                                                                                                        | A loop sounds stuck. A longer solo sounds like a song                                                                                                                                                                                                                             |
| The next track arrives after its moment              | Brings it in on the next line of 4 bars, or on any bar near the end                                                                                                                                                                        | Songs change every 4 bars, so an entry there sounds planned                                                                                                                                                                                                                       |
| Two songs cannot overlap                             | Lets the first one play almost to its end, or leave where it has cooled down. The owner's call: end by default, and a setting for the rest                                                                                                 | Cutting it where a mix would have started hid the last half minute of the song                                                                                                                                                                                                    |
| One track stops like a record                        | Starts the next one at its own speed                                                                                                                                                                                                       | After a tape stop there is no tempo left to keep                                                                                                                                                                                                                                  |
| The next song is of another genre, or cannot overlap | May let a band of our own lead over in 20 to 30 seconds, on Auto and at most in every third mix. It joins in layer by layer in the genre of the song that plays, goes on alone, turns to the genre of the next song and leaves at its drop | The owner's idea: a launchpad with kits for each genre, played by the DJ and not by hand. Rock, jazz, urban, cumbia, house, and drum and bass. Under whole songs it would fight the drums that are already there. The sounds are computed, so there is no licence and no download |
| Build meets a mix that ends                          | Ends the build there, and keeps the tempo still while it lasts                                                                                                                                                                             | The roll is timed for the beats of the old track                                                                                                                                                                                                                                  |
| Two waltzes follow each other                        | Lets them overlap                                                                                                                                                                                                                          | Only different metres fight. Two in 3/4 fit as well as two in 4/4                                                                                                                                                                                                                 |
| Build is held on a song with a triplet feel          | Rolls 1, 1/3, 1/6 and 1/6 of a beat                                                                                                                                                                                                        | Halves and quarters would fight the song, and 1/12 is a buzz                                                                                                                                                                                                                      |
| A file is shorter than 8 bars                        | Skips it and says "Too short to mix"                                                                                                                                                                                                       | There is no room for even one short mix                                                                                                                                                                                                                                           |
| Tracks are put in order                              | Uses loudness for energy, after tempo and key                                                                                                                                                                                              | It is the only measure of energy each analysed track has                                                                                                                                                                                                                          |
| Tracks have not been analysed yet                    | Leaves them after the others, and sorts them in the next round                                                                                                                                                                             | Finding their tempo means decoding them, and a phone has room for two                                                                                                                                                                                                             |

## The songs in the demo

Chosen for character, for their moods, and for a licence that lets us change a song and share the result.

| Song                                | Kept, and why                                                                                           |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Discipline, Nine Inch Nails         | The first verse and chorus. It opens the set because its bass and drums are there from the first second |
| Night Owl, Broke For Free           | Starts 4 bars before the full beat, so that the beat arrives when a short mix swaps the bass            |
| 34 Ghosts IV, Nine Inch Nails       | The banjo. Leaves while its drums still play                                                            |
| Clay Heart, Nihilore                | The middle, with the theme twice                                                                        |
| Politicold, Severed Fifth           | A riff, then the verse. It stops the beat before it, because 140 and 176 BPM cannot overlap             |
| Used, Nihilore                      | The quiet verse, then the wall of guitars. The next song starts after a cut again                       |
| Fearful, Hungry Lucy                | Starts after a gap without drums, which left a hole in the mix                                          |
| 13 Ghosts II, Nine Inch Nails       | The part that builds up                                                                                 |
| Bust This Bust That, Professor Kliq | Starts early enough that its break comes after the mix                                                  |
| Bad Sign, Brad Sucks                | Verse and chorus                                                                                        |
| Consequences, Nihilore              | The part with everything in it                                                                          |
| Her Song, Hungry Lucy               | Verse and chorus. Leaves before its drums stop. From here the first song comes in again                 |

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

## Corrections: how it is built

| The brief says                                        | We do                                                                       | Because                                                                                                                                                   |
| ----------------------------------------------------- | --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `signalsmith-stretch` as published                    | The same library, with a small patch we keep                                | Version 1.3.2 forgets all but one scheduled change, plays slightly sharp by default, and can hang silently in a production build                          |
| `web-audio-beat-detector` or Essentia for tempo       | Our own analyser in `src/core/analysis`                                     | The first cannot run in a worker or on the Mac, and finds the beat but not the bar. Essentia's licence (AGPL) would bind the whole site                   |
| Ogg Opus files                                        | Opus in WebM                                                                | Safari misreads Ogg Opus durations, and older iPhones cannot open it. The sound is identical and nothing is re-encoded                                    |
| The site detects the Mac over the network, using CORS | The Mac serves the same site itself                                         | Safari blocks the brief's version, and Chrome would ask every portfolio visitor for access to devices on their network                                    |
| The demo whenever no Mac is detected                  | The demo at its public address. Anywhere else the Mac is asked again        | That page came from the Mac. After one slow answer, the demo in its place would look as if the owner's songs were gone                                    |
| Conductor and analyser inside `src/audio`             | Inside `src/core`, with `src/app` and `src/platform` added                  | They are pure decisions. In the core they are tested in milliseconds, and the Mac and the browser run the same beat analysis                              |
| Node or Bun, with Hono or Express                     | Node with its own HTTP server                                               | One runtime, six routes, nothing to keep updated                                                                                                          |
| Phases, one after the other                           | The contract first, then core, sound, interface and bridge at the same time | Each part is tested against a stand-in for the others, so nobody has to wait                                                                              |
| The three-band EQ as a worklet                        | The browser's own filters                                                   | They measured flat within 0.001 dB and need no code of ours on the audio thread                                                                           |
| A gain stored for each track                          | The measured loudness, and the gain worked out from it                      | The target can change without measuring everything again                                                                                                  |
| Stream each track in pieces with `addBuffers`         | The same, with our patch                                                    | In the published version a deck with more than one piece goes silent after 0.14 seconds                                                                   |
| Demo songs under 15 MB together                       | 20 MB                                                                       | A visitor never loads them all: each is 1.2 to 2 MB and comes when the one before it starts. The first is 1.3 MB, less than the first song of the old set |
| Only CC BY and CC0 in the demo                        | Also SA and NC, never ND                                                    | See "The songs in the demo"                                                                                                                               |
| 20 GB "soft cap"                                      | 40,000,000,000 bytes, a warning at 36, stops before passing it              | The owner wants at least 5,000 songs, which is 25 to 30 GB. "Warn", "soft" and "max" were three different behaviours                                      |
| Files of any length                                   | Up to 10 minutes in the browser                                             | Ten minutes of audio is already 230 MB in memory                                                                                                          |
| `Shift` holds the build                               | `B`                                                                         | Shift+Tab would start a build, and pressing Shift five times opens a Windows accessibility dialog                                                         |
| The phone analyses every track                        | The Mac does it, and sends the result with the file                         | A phone would need seconds and a second copy of the song in memory for each track, and the Mac has the time while it downloads                            |
| Newest TypeScript                                     | TypeScript 6                                                                | Svelte's checker supports 7 only experimentally                                                                                                           |

## Known limits

- **Spotify, Apple Music, Tidal and Deezer playlists cannot be downloaded.** They are encrypted. The
  playlist has to be on YouTube, YouTube Music, SoundCloud or Bandcamp.
- **iPhone:** iOS 18.4 or later, but not 26.0 or 26.1, where installed web apps go silent after the first
  launch.
- **The Mac sleeps when its lid closes**, whatever `caffeinate` does, unless it has power and a display.
- **Some mixes will be off the beat.** On 150 songs that the analyser was not built with, it can mix on 9 of 10
  grids that it is sure of. Most of the others are off by 25 to 50 ms, and 4 were wrong. Bands whose tempo wanders
  are the weak spot: 7 of 15. The key would clash in about 3 songs of 100 that it is sure of.
- **Hacker and Underground are a guess, and Indie is right about half the time.** The numbers for each mood are in
  the `track-analysis` skill.
- **Not tested so far:** on the iPhone, playing with the phone locked, over mobile data and from the Home Screen. Music
  from the Mac over Tailscale has played there, on 2026-12-23.

## Waiting for the owner

These have a default, so nothing is blocked.

| Question                                               | Until you say otherwise                       |
| ------------------------------------------------------ | --------------------------------------------- |
| Where does the playlist live?                          | YouTube Music                                 |
| Should tracks play in full, or about two minutes each? | In full in the studio                         |
| Keep playing with the phone locked?                    | Yes                                           |
| May the iPhone start a download on the Mac?            | No, only the Mac                              |
| What should the Mac be called on Tailscale?            | `studio`. The name becomes public permanently |
