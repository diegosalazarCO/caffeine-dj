---
name: architecture
description: Where code goes in caffeine-dj and which layer may import which. Use before creating or moving any file under src/, shared/ or local-bridge/, writing a helper that might already exist, adding a dependency, defining a port or interface, wiring something in main.ts, or fixing a lint:arch or core typecheck failure.
---

# Architecture

One idea drives the layout: **the DJ's judgement is pure code, and everything that touches a speaker,
a screen, a network or a disk is a replaceable adapter.** Pure code can be tested in milliseconds with
exact numbers, and the Mac and the scripts run the same beat analyser.

## Layers

| Folder          | Holds                                                                                                                 | May import                           |
| --------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| `src/core/`     | Tempo, beat grid, phrases, key, conductor, transition plans, track analysis, DSP kernels, port types                  | `src/core` only                      |
| `src/app/`      | The session: feeds events to the conductor, runs its commands through ports, queue, retries, view state               | `src/core`                           |
| `src/audio/`    | Web Audio adapters and `worklets/`                                                                                    | `src/core`, packages                 |
| `src/sources/`  | Where tracks come from: the demo set or the Mac bridge, and which of the two this page has. Also the kits of the band | `src/core`, packages                 |
| `src/platform/` | Browser services: wake lock, page visibility, lock-screen controls, remembered choices                                | `src/core`, packages                 |
| `src/ui/`       | Svelte components                                                                                                     | `src/app`, `src/core`, packages      |
| `src/main.ts`   | Composition root: builds adapters, connects them. No logic                                                            | everything in `src/`                 |
| `shared/`       | Node helpers used by both the bridge and the scripts                                                                  | `src/core`, Node, packages           |
| `local-bridge/` | Mac-only server and playlist sync                                                                                     | `src/core`, `shared`, Node, packages |
| `scripts/`      | Developer tools: guardrails, listening, demo set, scoring the analyser                                                | `src/core`, `shared`, Node, packages |

`npm run lint:arch` enforces the imports (`.dependency-cruiser.cjs`). `src/core/tsconfig.json` compiles
`src/core` and `src/app` without DOM or Node types, so `window`, `AudioContext`, `fetch`, `process` and `setTimeout` are
compile errors there. `npm run guard` also rejects `Date.now()`, `new Date()` and `Math.random()` there. If one of these checks blocks you, the code is in the wrong layer: move the
effect out to an adapter and pass its result in. Do not loosen the rule.

## Deciding where something goes

- It is arithmetic or a decision about music: `src/core`. "When does the next track start?" is core.
- It is a sequence of steps across several adapters: `src/app`. "Load, decode, tell the conductor"
  is app. Left without a home, this ends up in `main.ts` or a component, where nobody can test it.
- It turns a decision into sound: `src/audio`. "Schedule this gain ramp" is audio.
- It needs the current time: core functions take `now` as an argument and never read a clock.
- It needs randomness: take a seed or a function as an argument, so a set can be replayed.
- Two adapters need the same thing: it is probably core. Adapters do not import each other.
- It runs inside an audio worklet: put the maths in `src/core/dsp/` as a plain class with a test, and keep
  the processor in `src/audio/worklets/` a thin shell around it. Worklets import only core and each other.

Create a folder with its first file, not before. The PRD's file names map like this:
`AutoDJConductor.ts` is `src/core/conductor.ts` with its folder, `transition.ts`, `plans.ts` and `grid.ts`; `BeatAnalyzer.worker.ts` was dropped,
because every song comes with its analysis; `SourceAdapter.ts` is a port in `src/core/ports.ts`.

## Reuse before you write

The owner's rule: common tools and helpers live in one place and get reused. Before writing a helper,
search these three homes, and extend what is there:

| Home            | For                                                 | Already there                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| --------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/core/lib/` | Pure maths and signal processing, usable everywhere | `stats.ts`: `quantile`, `mean`, `roundTo`. `fft.ts`: `PowerSpectrum`. `signal.ts`: `autocorrelation`, `movingMean`, `peakOffset`, `peakOf`. `decibels.ts`: `dbToGain`, `gainToDb`, `dbToPower`, `powerToDb`. `series.ts`: `valueAtIndex`, `indexOfValue`. `path.ts`: `bestPath`, `highest`. `same.ts`: `isSame` compares plain data. `share.ts`: `asShare`, `partWay`, `smoothStep`. `time.ts`: `minutes`. `random.ts`: `seededRandom`, `drawnInTurn`, `freshness`. `pitch.ts`: `midiToHz`, `hzToMidi`, `pitchClass`. `names.ts`: `plain`, `nameOf`, `artistsIn`, how names of songs and artists are compared |
| `shared/`       | Node-only helpers                                   | `ffmpeg.ts`: `ffmpeg`, `probe`, `filterLog`, `decodeMono`, `decodeChannels`, `decodeMonoWithLog`, `audioInput`, `startLiveMp3`, `startFilm`: pictures and a sound become an MP4. `ears.ts`: `soundOf`, what the listening model hears in a song. `loudness.ts`: ffmpeg's loudness and peak. `programs.ts`: a clean environment for other programs. `wav.ts`: `encodeWav`, `decodeWav`                                                                                                                                                                                                                         |
| `src/ui/lib/`   | Svelte actions and small shared components          | `downloads.svelte.ts`: `Downloads`, `describeDownload`. `focus.ts`: `focusOn`, where the keyboard goes when its button is gone. `mac.ts`: `hasWork`, `adviceFor`. `styles.ts`: `STYLE_TILES`, `LAYER_NAMES`. `hold.ts`, `keys.ts`, `moods.ts`, `motion.ts`, `pad.ts`, `remixes.ts`, `words.ts`, `press.ts`: a button that acts when the finger comes down, and never twice, and the drawing of cables in `wire.ts` and `plug.ts`. The figure has a folder of its own, `src/ui/leg/`, see the `mobile-ui` skill                                                                                                |

- A helper for one layer stays in that layer: `src/sources/download.ts` is how every source fetches. It gives up
  after 20 seconds of silence, never on a slow line, and tells "try again later" from a refusal.
- Nothing else in the repo starts ffmpeg, computes a decibel or runs an FFT its own way. Two versions
  of the same measurement drift apart, and then the browser and the Mac disagree about a track.
- Write code for its first caller, in that caller's file. When a second caller appears, move it to the
  right home above, with a test, and add it to this table. Do not build a helper for a caller that does
  not exist yet.
- Name a helper file after what it does (`stats.ts`, `ffmpeg.ts`). A file called `utils` or `helpers`
  collects unrelated things.

## Ports

A port is a TypeScript interface in `src/core/ports.ts`, named for what the core or UI needs, not for
the technology behind it (`TrackSource`, not `BridgeClient`). The bridge's request and response types, with
their validators, are in `src/core/bridge-api.ts`, because the site may not import `local-bridge/`. `src/app` may not import an adapter,
so everything it reaches outside the core has a port, and those are written first. Anywhere else, create one only
when a second implementation or a test double needs it. `LibrarySource` implements two, `TrackSource` for the
session and `Studio` for `StudioWatch`. `src/sources` turns the bridge's `Crate` into the port's
`Crate`: they share a name and not a shape. Test doubles sit beside what they stand in for and are
called `fake-*.ts`: `fake-mixer.ts` checks every order it gets, `fake-tracks.ts` makes steady and human tracks,
`fake-server.ts` answers for the web server, `fake-pack.ts` makes up loops for the live Remixer and `fake-player.ts` refuses
what the real one could not play.
Only tests import them, and the stage page for screenshots. The same goes for `src/core/jam/measures.ts`, and for
`src/core/analysis/heard-songs.ts`, with which the analyser's test files listen to made-up songs.
`fakePack(seed)` gives the very same pack for a seed within one test file, because making one is dear. A test that
needs a pack "sent anew" parses `fakePackFile()`. Nothing writes into a pack, and a shared evening is handed out as a
fork.

The transition plan is the most important boundary. The conductor returns **data** (which parameter,
from what value, to what value, at which beat, along which curve) and `src/audio` plays that data. The
core never holds an audio node, and the audio layer never decides when to mix.

## A song as notes

`src/core/sheet/` holds a `Sheet`, a song of our own written down as notes, with `asSheet` for data out of a file, and `Strands`, which says how strong each
of twelve strands is at any moment. The figure plays it in a music video: `SheetEars` in `src/ui/leg/` and the page in `src/ui/video/`, which only the dev
server has. A drawn woman of cables is a second body, in `src/ui/video/woman/`. `scripts/sketch-sheet.ts` makes a sheet out of a sketch of the Producer, and `tests/e2e/video/render-video.ts` the film. A sheet has no sound
and no words, but the sheet of a sketch holds the tune of its borrowed voice. So only sheets of songs made of our own sounds may be in the repository,
and tests use invented ones. A sketch and its film may not: `checkoutOf` in `scripts/checkout-of.ts` says whether a file would lie in a git checkout.

## Two DJs, one app

`main.ts` gives the studio and the demo a `Booth` (`src/app/booth.ts`), which decides who plays. The studio has its loops from the Mac, and
the demo from `public/demo-pads/`. Both come through `src/sources/pad-source.ts`. Without loops the Booth hands everything on to its `Session`, and the tests of `Session` run
through a Booth too (`*-in-booth.test.ts`).

| Part of the live Remixer                           | Where                                                                     |
| -------------------------------------------------- | ------------------------------------------------------------------------- |
| What a pack is, and which loops fit each other     | `src/core/jam/loops.ts`                                                   |
| The DJ, a pure function                            | `src/core/jam/`, see `references/jam.md` in the `conductor` skill         |
| Its ports: `LoopPlayer`, `LoopSource`, `NightBook` | `src/core/jam/ports.ts`                                                   |
| One evening: files, decoding, taps, Build          | `src/app/jam.ts`, `shelf.ts`                                              |
| What the screen gets                               | `src/app/jam-view.ts` has the types, `describe-jam.ts` fills them         |
| The sound                                          | `src/audio/loop-rig.ts`, `evening.ts`, `strand.ts`, `strand-plan.ts`      |
| Loops from the Mac, and the last evenings          | `src/sources/pad-source.ts`, `src/platform/nights.ts`                     |
| The screen                                         | `src/ui/Board.svelte`, `NextCard.svelte`, `Genres.svelte`, `lib/board.ts` |

## Conventions

- `src/core/tempo.ts` and `tempo.test.ts` show the house style: small pure functions, units in the
  names (`liveBpm`, `startS`, `gainDb`), doc comments that give the reason, tests beside the code.
- Import with the `.ts` extension. Node runs the bridge and scripts directly from TypeScript, so
  avoid syntax that needs compiling: no `enum`, no `namespace`, no constructor parameter properties.
- Every component starts with `<script lang="ts">`, even an empty one. Without it `svelte-check`
  treats the component as untyped JavaScript and its props go unchecked.
- `noUncheckedIndexedAccess` is on. In a DSP loop with a proven bound, `samples[i]!` is fine.
- Before adding a package, check its licence (no GPL or AGPL: the site ships its code to visitors) and
  whether thirty lines of our own would do.

## Before you finish

Run `npm run check`. It covers formatting, types, layers, unit tests, the build and the guardrails.
Run `npm run e2e` as well when you touched anything the browser loads.
