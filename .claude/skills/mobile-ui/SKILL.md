---
name: mobile-ui
description: The caffeine-dj interface and how it behaves on a phone - XY pad, telemetry bar, performance dock, crate drawer, start button, PWA install, wake lock, silent switch, demo versus studio mode. Use for any work in src/ui, src/sources or src/platform, index.html or the manifest, and for "no sound on iPhone", stuck touches or layout problems.
---

# Interface and phone behaviour

The person holding this has never used DJ gear. Everything they press should sound intentional, and
nothing should need explaining. Dark, calm, one thumb.

## Screen

Full height (`100dvh`), no scrolling, safe-area padding.

The look is the owner's ("The look" in `docs/decisions.md`): one flat orange, `#F7931A`, on a page that is nearly
black, `#0F1115`, with much empty space. A leg and foot made of audio cables moves behind the whole page.
It is one component of its own and nothing else depends on it.

Every colour has one name in `src/ui/palette.css`, and no colour is written anywhere else. `--cable` is the orange,
`--on-cable` the words on it, `--ink` and `--quiet` the words on `--page` and on `--sheet`, the drawer. White on the orange
has only 2.3, so words on a solid button are dark. `palette.test.ts` measures every pair, and that `index.html`, the manifest
and the icon agree with the file. Text needs 4.5, controls 3. To try another palette, change that file and run the test.

- **Before the first tap**: the moods and Start Set (`StartBay.svelte`), in the demo and in the studio. Start Set unlocks the sound.
- **Left and right**: the current song on the left, the next one on the right, on a phone too. Each with title,
  artist and progress that shows the coming mix window. No "Deck A" or "Deck B": they swap after every mix.
- **Small, at the edge**: play or pause, tempo and lock state (`Beats locked 124.0 BPM`). Neither the
  demo nor the studio has a mode badge: the moods say it.
- **One status line** for countdowns, problems and what the DJ does: `Mixing in 3 bars`, `Echoing out`, `Loading next…`,
  `Lost the connection`.
- **Middle**: the XY pad, as large as possible, with a crosshair and plain-language readouts.
- **Bottom, in thumb reach**: crate drawer on the left, Hold to Build and Mix Next in the centre,
  transition style and Keep effect (the core calls it latch) on the right.
- **Crate drawer**: tracks, and each one's artist and licence link in the demo, because CC BY requires
  visible credit. The studio has a sheet of its own, see below.
- **Desktop**: the crates still open on request, so that the page stays empty. Keys: `Space` play or pause, `N` mix next, `1` to `4`
  transition style, `B` hold build. Not `Shift`: Shift+Tab would start a build, and five taps open Sticky
  Keys on Windows. Ignore `event.repeat`, and everything typed into a text field. `Space` presses the
  button or choice that has the focus, and plays or pauses everywhere else. A click must therefore not move
  the focus, or people with a mouse press the same button again when they want to pause.

## The figure

`Leg.svelte` holds its canvas and the loop of frames, and it takes no touches. There are three figures (`figures.ts`): one leg
that stands, two crossed legs that sit, and a hand that holds a cigarette. Each is a `Design` for the same machine. The DJ changes them, or the listener
chooses one that stays. The work is in `src/ui/leg/`:

| Files                                                                           | Hold                                                                                                                       |
| ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `dance.ts`, `beat-clock.ts`, `dancer.ts`                                        | What the beat does: the turn, the tap, the nod of feet in the air, a wave for each song, and when there is nothing to draw |
| `hearing.ts`, `passage.ts`, `sounds.ts`, `memory.ts`                            | What the sound does: twelve voices from kick to cymbals, how loud the passage is, and both on their way down               |
| `design.ts`, `one-leg.ts`, `crossed-legs.ts`, `hand.ts`, `figures.ts`           | What makes one figure different from another: its limbs, their cables, how they stand and dance                            |
| `skin.ts`, `shape.ts`, `body.ts`, `stand.ts`, `sit.ts`, `room.ts`, `corners.ts` | What each limb has, a leg in centimetres, the camera, and where it stands or sits in a room                                |
| `ribbon.ts`, `hand-cables.ts`                                                   | A limb that is drawn flat, on a sheet, and the drawing of the hand                                                         |
| `cables.ts`, `lay.ts`, `place.ts`, `aside.ts`, `ties.ts`, `rings.ts`            | The drawing: which cable goes where, and what moves it                                                                     |
| `plugs.ts`, `hang.ts`, `bows.ts`, `swing.ts`, `handover.ts`, `runner.ts`        | Plugs and toes, cables that hang and swing, and the plugs that run down the leg in a mix                                   |
| `cue.ts`, `change.ts`, `reveal.ts`                                              | When the DJ sends in another figure, how far the change has come, and how it looks                                         |
| `limb.ts`, `figure.ts`                                                          | One limb with all that is on it, and all limbs together: a `Scene` of plain numbers, moved for each frame                  |
| `scene.ts`                                                                      | What the figure hands to the painter                                                                                       |
| `painter.ts`, `shaders.ts`, `wire-shapes.ts`, `plug-shapes.ts`                  | WebGL2: the scene as pixels, in one call. The page never waits for the shaders, and a lost context is made again           |

- Its tests are the slowest of the interface, so they share their work (`testing.ts`): the tests of a file look at one dance with `SharedDance` and each judges its own notes, tests of poses share one
  figure per room with `pose`, which refuses a figure that has danced, and a scene is read with `eachMark`, `edgesOf` and `roomLeftIn`. A test calls `expect` once per picture or once in all, with the worst value or
  the offenders in it, never once per point. "Every figure in every room" is the suite `in-rooms.ts`, which three files run a third each.
- To change the drawing, start in `cables.ts` or `crossed-legs.ts`: one line for each cable, in percent down and across the leg.
- The crossed legs keep their pose. The lower legs swing at the knee (`sway`), and the feet move: `flex`, `swing` and the
  toes, which are keys as on the one leg (`stepsOf`). `sit.ts` leaves room for the furthest that `stepsOf` says.
- The hand is lines on a sheet, "x,y x,y", in `hand-cables.ts`. `flat` makes a limb of its two edges, and `wayOver` turns a line into
  the percent that all other cables have, so a line can be moved by hand and stays on its finger. A limb begins at the wrist, except
  the arm, which begins at the hand. A line has to go on down its limb. One with `crosses` goes across it: a fold, a rim, the ring.
- To compare the hand with a picture, paint it over that. `hand.test.ts` has 17 landmarks, each for one limb,
  which have to stay within 0.7 cm in every room.
- `KNUCKLES` say from where a finger has skin. The palm has none, so there the lines of all limbs show.
- A figure is drawn from where its limbs begin. A limb that begins further away, as the cigarette does, says so with `after`, or it
  would be there before the fingers that hold it.
- How far waves push a cable and how much a string swings at each place belongs to the shape (`reach` and `lively`). The hips
  that sit have little of both, as the owner wants the movement in legs and feet.
- A way is a share between the two edges that the eye sees. So after a change of the slices, look at every line there: where the
  edges jump from one row to the next, the lines get kinks.
- `chosen` is what the listener wants, `auto` included, and `shown` the figure that is there. It follows about half a second after a
  tap, when the old one has gone, and the new one is whole 0.7 seconds after that. On `auto`, `chosen` names no figure at all. So
  whatever depends on the drawing, such as the place of the words, goes by `shown`.
- A change is a `way` from 0 to 2 that `Figure.move` takes: nothing yet, all of it at 1, gone at 2. `Reveal` only takes away
  width, after everything has its place, so at 1 a figure is the same to the last bit as one that never changed. Whatever is new
  on a leg has to write its width for each picture, or it would become thinner with each one. The skin is never taken away: once
  it came with its two edges, and until the later one was there, the lines behind the knee showed through it.
- To try another rule for the moment, change `cueIn` and play simulated nights with it, as `tests/score/simulate.ts` does. Do it
  with a lag of 0.2 seconds too, as wireless headphones have: the DJ plans many of its mixes on the very beat of a change, and
  that beat is heard after the plan is known. Once `Cue` took the change back then, with the figure almost gone.
- The crossed legs are painted in three layers: the hip on the left, the leg below, the knee on top. A layer with `hasSkin` hides what is
  behind it. Its edge is that of the two cables in `outline`, so these must run along 0 and 100 across.
- Where the hip meets the thigh, and in the hollow of the knee, the skin of a leg that sits folds. There a key that is off by
  2 percent can fold a line back on itself, at rest or only when it is loud. A test looks for that. A line that swings has
  places that stay still: another `group` moves them, so that one lies on the fold.
- A cable of the leg below must begin well behind the shin on top, or with a point (`tapers`), or its end shows when the
  shin swings. `layers.test.ts` looks for that, for gaps where two layers meet and for skin that leaves its edge.
- How far a mix is comes from `view.mix`, never from a song: in a bridge the first one is over after a quarter of it.
- What it hears comes from `session.hear()`: 32 bands for each deck, from `src/audio/ears.ts`. Our own band counts on both
  decks, or the leg would stand still while it plays alone. `beat` is null for a song
  without a clear beat, and then the leg sways slowly and still plays what it hears.
- Everything is counted in seconds and never in frames, and no list is made anew for each point. No two frames take the same
  time, so a test with even ones proves little: `figure-music.test.ts` also uses 16, 17, 17 ms.
- The loop stops once the music is paused or interrupted and the leg has come to rest, while the page is hidden, and when
  less movement is asked for.
- In a music video the figure plays the notes of a song instead of hearing it: `SheetEars` (`sheet-ears.ts`) answers from a `Sheet` of
  `src/core/sheet/`. The page is `src/ui/video/`: `Playing` moves the figure to a time of the song, `showingNotes` (`beads.ts`) makes thin cables
  swell where a note is, and `video.load(sheet, words)` and `video.frame(timeS)` on the window are what `npm run render-video` calls. No clock decides
  anything there. `createPainter(canvas, { patient: true })` paints without a graphics chip too, for that page only.
- That page draws a score made of cables beside the figure (`score.ts`, `drawing.ts`, `plans.ts`, `tops.ts`): `?layout=body` (the score flows into
  the body), `score` (the score alone, with a line for now) or `figure`. A style's eighth number picks one of eight inks of the painter, and 0 is the
  figure's own (`inks.ts`, the `--strand-*` colours). Ears with `slower` run in a slower time than the limb, and limb, hang and rings divide by it: the
  player's ears have none.
- `src/ui/video/woman/` is another body for a film: a drawing of a woman of cables, moved and filled by a shader from maps that are read off the drawing.
  The maps and the waves of the song are not in the repository: `render-video --drawing <folder>` answers for them. `LAYERS` in `song.ts` has the order that
  `maps.py` and `waves.py` beside the drawing write. Look at it with `--stills 7,30` before a film, and make the film with `--sharp 2 --hands 4`, as its thin lines need the smoothing.
- While a film is being made, change no source file: the dev server would load the page anew in the middle of it.
- A WebGL context that was lost comes back without its extensions: ask for each one again. The test browser has no
  `KHR_parallel_shader_compile`, so `player.spec.ts` plays that part itself.
- Without a graphics chip there is no leg, because software would hold up the buttons. Most test browsers have none, so
  the tests of the leg ask for it with `drawAnyway` in `player.spec.ts`, and all others run without it.
- To judge a change, look at stills from the whole turn (-20 to 20 degrees) and the whole tap in every room, at rest, loud
  and in a mix, not only at the leg at rest. Then measure a frame with the processor slowed 4 times: at most 2.5 ms.
  Measure one figure at a time: with several pages open at once the times were wrong by half.
- Its room is the page above the buttons: `.figure` in `App.svelte`, behind everything else and in a layer of its own.
  `bodiesIn` makes it as large as that room allows. The one leg leans back further the wider the room is. The hand never does, and
  on an upright page it is smaller, so that the cigarette burns below the names of the songs (`NAMES` in `hand.ts`).
- The one leg leaves the corner below and to the right of the handle free for words: `.corner` in `Pad.svelte`, which follows
  the height of the pad (`@container`), not of the screen. The words hang from its lower edge, so that too many of them
  grow over the pad and not over the buttons. The hand leaves it free too. The crossed legs have a foot there, so with them the words stand at the very
  bottom (`sparesWords` of the design, `hintsBelow` of the pad).
- Anything new on the page is in front of the leg. Words need the class `clear` (`page.css`), around which the cables fade
  out. Only the words in the corner have a box instead, because in a low room they lie on the cables of the pad too.
  A drawing in the same orange needs a rim in `--rim`: `.space` in `Wire.svelte` and `Pad.svelte`, or the filter in
  `Joint.svelte`.

## The pad

Both axes are neutral in the middle, so letting go always means "back to the music":

| Direction | Effect                      | Label      |
| --------- | --------------------------- | ---------- |
| Left      | Low-pass                    | Underwater |
| Right     | High-pass                   | Thin       |
| Up        | Echo in time with the track | Echo       |
| Down      | Flanger                     | Swirl      |

The first 8% around the centre does nothing, so a resting thumb is silent. On release the effects return
to neutral by the next quarter beat; with Keep effect they stay until tapped off. The UI sends the position and
the release. The core picks the moment.

## Rules

- The UI shows the conductor's state and sends intentions. It never works out a mix point.
- Every control answers visibly at once, even when the sound waits for the beat. "Mix Next" shows
  "Mixing in 3 bars" the moment it is pressed. Without that, people press again.
- Treat `pointercancel`, `lostpointercapture`, window blur and a hidden page as letting go, or a phone call
  leaves the build roll stuck.
- Everything reachable by touch is reachable by keyboard, with visible focus. Text meets 4.5:1 contrast.
- Show plain messages: "This file will not play", not a decoder error.

## Modes

The same build runs in both places. `findStudio` in `src/sources/mode.ts` tells them apart, before the
page is shown. At the public address, which is the canonical link in `index.html`, it is the demo and nothing is asked.
Anywhere else it reads `api/status.json`, relative to `document.baseURI`. While the Mac is silent or fails it asks again, and
after a second the page says "Looking for your Mac…":

- In the built site that is a static file, `public/api/status.json`, containing `{"mode":"demo"}`, so a local preview is the demo.
- The Mac bridge serves the site itself and answers the same path with `{"mode":"studio", …}`. `StudioWatch` starts
  with this answer, so that the page looks right from its first frame.

Never let the public site look for the bridge on `localhost` or the tailnet. Safari blocks it, and Chrome
would ask every portfolio visitor for permission to reach devices on their network.

In the studio `main.ts` puts `LibrarySource` in the place of `DemoSource`, and `App` gets a `studio`: a store with how
the Mac is doing, and `download`. In the demo that is null. Only the studio remembers the listener's choices,
moods, left-out playlists, Latina and the figure included (`src/platform/settings.ts`), and shows the picture of a song on the lock screen instead of the icon.

## The studio's screens

The listener picks moods, and the app mixes from everything there is. Playlists only bring songs in.

- **Moods** (`MoodPads.svelte`): a grid of tiles like the pads of a Launchpad, the one place with more colours.
  `src/ui/lib/moods.ts` holds the name of each, and `palette.css` its colour, as `--tile-…`: the slates, browns and sand of
  the owner's picture, with white words on every one. Two slates differ by a shade only, so a pad is known by its name. All
  are in full colour while everything plays; once some are chosen, those keep it and get a plug, heavier letters, a cable and an
  orange line below, and the others turn dark, with grey words and an edge in their own colour. A pad with nothing behind it is
  hollow. State is never colour alone. A browser test measures that every tile can be read in every state.
- The place around the pads gives them `--across` and `--down`, and the size follows from the number of tiles, not from
  any text. So nothing moves while songs arrive, and 6 to 12 tiles fit: three columns on a phone held upright, two
  rows elsewhere, one row on the main screen. Blank pads fill the last row. The font is 15% of a tile, at which "Underground"
  just fits; a longer name needs a smaller one.
- **The section "Latina"** (`SECTION` in `src/core/wish.ts`, its colour in `moods.ts`) is one more pad, there only when `view.section` is.
  It is as large as two, because it decides what all the moods are made of. On a phone it lies on the two blank pads, so that no mood moves when it comes;
  in two rows it stands at the end of both, and in one row it is as wide as the others. The button "Moods" wears its colour too.
  The browser remembers that it was there, so on the next visit it has its place before the songs arrive.
- **Two DJs** (`DjChoice.svelte`, `DjPads.svelte`, `RemixPads.svelte`): the Selector plays songs, the Remixer the crates whose names begin with
  `REMIX_PREFIX`. The choice is there only when `view.wish.remixer` is, that is when the library has remixes or the Mac has loops. The moods stay in the page,
  hidden and inert, while the Remixer plays, so that nothing moves when the DJ changes. As with moods, any number of remixes can be
  chosen, and none means all. In the row on the main screen a name has two lines, because the end can be all that tells two remixes apart.
- **Start page**: the pads and Start Set, which always works: no mood means every song. A mood without songs is grey and says
  "None", but nothing while the Mac still listens, and the line above says how far that is. Room for that line is kept free.
- **During a set**: on a Mac the pads stay on the main screen (from 1100x760, or 1100x808 with the choice of the DJ above them). Elsewhere the button "Moods", which wears
  their colours, opens the sheet with the pads on top. The names of the songs stay in sight, so that a tap visibly changes
  the next one.
- **Finding a song**: while somebody types on a phone, the sheet takes the whole screen and the pads go, because the
  keyboard covers the lower half.
- **What the Mac does** (`MacWork.svelte`): the form is only there when `maySync` is true. The status region says each step and not
  each song. The Mac's own sentences are shown as they come.
- **In the demo** the same pads show only `DEMO_MOODS`, the moods that its songs have. They are known before the songs arrive, so no tile
  comes or goes. The sheet (`Crates.svelte`) lists all songs with their credits, those that fit the mood first.
- Lists never have more than 50 songs. The view is new ten times a second, so rows read `$state` that is set only
  when it changes, not `$derived`: with 500 rows that took 0.4 to 1.5 ms per update in place of 6.

## The board of the live Remixer

While the live Remixer is chosen, `view.jam` is there and `Board.svelte` takes the place of the moods. From top to bottom on a phone held upright:

- **What plays:** eight pads, kick, snare, hats and perc over bass, chords, lead and voice, each with the song it is from.
- **What comes next** (`NextCard.svelte`): the genre, in how many bars, the new tempo if it changes (`newBpm`), back and another one, Mix now, and six parts with their songs. A tap on a part takes
  another song for it. Nothing on this card is heard at once, and "Next, in 6 bars" says so.
- **Which genres** (`Genres.svelte`): fourteen toggles like the moods, with a line in plain words: "Every genre", "Only House", "House and Dembow". In windows
  lower than 760 px, and on pages under 700 px wide lower than 770, they are in the sheet, behind a button that wears their colours.
- Guest, Drop and Loop sit beside Hold to Build.
- **Loop** (`againLook`) fills by a quarter for each round that is left and says `×2`. Its key is `L`. On pads up to 56 px wide no plug is shown,
  because nobody could make it out.
- **The grid of the genres is 4 by 4, 5 by 3 or 7 by 2.** The place around it gives `--columns` and `--rows`, and `StylePads.svelte` fills up to two free places, which
  go where they would begin a new row. "Reggaeton" needs a pad of about 59 px at the smallest letters, 11.5 px. Under 340 px of width the genres are always in the sheet.
- `JamStart.svelte` and `NextCard.svelte` ask for the same sizes of the container `start`, and `StartPage.svelte` and `StartBay.svelte` for the
  same size of the page. Change them together.
- The keys 1 to 9 and 0 lock the first ten genres in. The others have none.

Before the start `JamStart.svelte` shows the genres and the same card with what will open. `App` gets a `board` prop for the taps. The demo has one
too, with `hidesMissing`: genres without loops have no pad there. Up to four genres (`isFew` in `lib/board.ts`) get large pads.

- `src/ui/lib/board.ts` says what each pad and the card show, in words, colours and numbers. The components only draw it, so look there first.
- **A pad wears the colour of the genre its loop comes from,** so a guest of another genre has its own. One of the genre that plays has
  the same, and then its pad shows the title of its song in place of the genre. Hollow means silent. The small word says the state: the song, `add`,
  `out`, `loading`, `none fits`, or `in 3 bars` for a part that comes, up to its last 4 beats. Never colour alone.
- **It counts the beats:** 4 3 2 1, while the colour runs in from the left, one step for each beat, and is full when the sound is there.
- **A jack plug marks what the listener did.** It goes when their loop had to go and the DJ plays its own one there, or nothing. The narrower the pad, the less of it shows, so that it never lies on a word.
- **Pads act on `pointerdown`,** because a browser makes a click only of the first of several fingers. Keys and screen readers still make a click, and the click
  after a `pointerdown` counts for nothing. The genres on the board, the two arrows and Mix now do the same, all through
  `press` in `lib/press.ts`. Everything in the sheet, which scrolls, acts on click, and so do the genres on the start page and the moods.
- **A pad answers from the tap on,** also when the sound comes 7 bars later: Guest and Drop have their own fields in `JamView` for that. A Guest pad that showed nothing
  was tapped again, and that sent the guest away.
- The board takes no gesture of the browser (`touch-action: none`), or two thumbs that slip apart make the page larger. A key that is held presses once.
- What had the focus can go with a change of DJ. `lib/focus.ts` finds the next best place.
- `jam.isAwake` is false while the first parts are still loading: then only what comes next can be tapped. `jam.hand` is worked out when it is read, which takes
  time, so only the open sheet may read it. Never spread, copy or compare a `JamView`.
- The genres on the start page have the place and the size of the moods, so nothing moves when the DJ changes.
- Titles of songs are long. On the card they go over two lines and then end in dots, and the whole name is in what a screen reader says.
- "When a song ends" is gone from the settings, because no song ends.
- The line at the end of the settings is for the owner to read out after an evening.

`src/ui/testing/stage.html?studio=mac` or `=phone` shows all this without a Mac. `library=huge` has 5,012 songs, and
`library=latina` has the section, and `library=remixes` both DJs.

## Before writing the start button, the pad or anything about sleep, calls or files

Read `references/iphone.md`. It has the tested unlock code, the touch CSS, the format rules and the bugs
that make a naive version silent on a real phone.

## Checking your work

Drive it with Playwright at 390x844, 390x664 (Safari with its bars), 320x568 and 844x390 with touch, and at 1440x900. Use real pointer events, look at the
screenshots, then hand the owner the checklist at the end of `references/iphone.md`.
