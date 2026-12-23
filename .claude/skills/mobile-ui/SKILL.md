---
name: mobile-ui
description: The caffeine-dj interface and how it behaves on a phone - XY pad, telemetry bar, performance dock, crate drawer, start button, file drop, PWA install, wake lock, silent switch, demo versus studio mode. Use for any work in src/ui, src/sources or src/platform, index.html or the manifest, and for "no sound on iPhone", stuck touches or layout problems.
---

# Interface and phone behaviour

The person holding this has never used DJ gear. Everything they press should sound intentional, and
nothing should need explaining. Light, calm, one thumb.

## Screen

Full height (`100dvh`), no scrolling, safe-area padding.

The look is the owner's ("The look" in `docs/decisions.md`): one flat blue, `#009FD4`, on a warm off-white
page, `#E9E8E0`, with much empty space. Later a leg and foot made of audio cables moves in the middle, so the
middle is one component of its own and nothing else depends on what is in it. The blue has a contrast of
only 2.5 on the page. Use it for shapes and large graphics; text needs ink at 4.5, controls 3.

- **Before the first tap**: a full-screen Start Set button over everything. It unlocks the sound.
- **Left and right**: the current song on the left, the next one on the right, on a phone too. Each with title,
  artist and progress that shows the coming mix window. No "Deck A" or "Deck B": they swap after every mix.
- **Small, at the edge**: play or pause, tempo and lock state (`Beats locked 124.0 BPM`). The demo carries no
  mode badge; studio mode will need one.
- **One status line** for countdowns and problems: `Mixing in 3 bars`, `Loading next…`, `Lost the connection`.
- **Middle**: the XY pad, as large as possible, with a crosshair and plain-language readouts.
- **Bottom, in thumb reach**: crate drawer on the left, Hold to Build and Mix Next in the centre,
  transition style and Keep effect (the core calls it latch) on the right.
- **Crate drawer**: tracks, and each one's artist and licence link in the demo, because CC BY requires
  visible credit. In studio mode also the storage meter and the sync form.
- **Desktop**: the crates still open on request, so that the page stays empty. Keys: `Space` play or pause, `N` mix next, `1` to `3`
  transition style, `B` hold build. Not `Shift`: Shift+Tab would start a build, and five taps open Sticky
  Keys on Windows. Ignore `event.repeat`, and ignore typing once there are text fields. `Space` presses the
  button or choice that has the focus, and plays or pauses everywhere else. A click must therefore not move
  the focus, or people with a mouse press the same button again when they want to pause.

The figure and anything else that moves with the music come after the launch. Do not add canvas or shaders
before that.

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

The same build runs in both places. `api/status.json`, relative to `document.baseURI`, tells them apart. `findMode`
in `src/sources/mode.ts` reads it once, before the page is shown, and says `demo` when in doubt. `index.html`
preloads it together with the demo's manifest, so a visitor does not wait for it:

- On GitHub Pages that is a static file, `public/api/status.json`, containing `{"mode":"demo"}`.
- The Mac bridge serves the site itself and answers the same path with `{"mode":"studio", …}`.

Never let the public site look for the bridge on `localhost` or the tailnet. Safari blocks it, and Chrome
would ask every portfolio visitor for permission to reach devices on their network.

In the studio `main.ts` puts `LibrarySource` in the place of `DemoSource`, and `App` gets a `studio`: a store with how
the Mac is doing, and `download`. In the demo that is null. Only the studio remembers the listener's choices,
moods and left-out playlists included (`src/platform/settings.ts`), and shows the picture of a song on the lock screen instead of the icon.

Dropped files stay in memory and are never uploaded; say so in the interface.

## Before writing the start button, the pad or anything about sleep, calls or files

Read `references/iphone.md`. It has the tested unlock code, the touch CSS, the format rules and the bugs
that make a naive version silent on a real phone.

## Checking your work

Drive it with Playwright at 390x844 with touch, and at 1440x900. Use real pointer events, look at the
screenshots, then hand the owner the checklist at the end of `references/iphone.md`.
