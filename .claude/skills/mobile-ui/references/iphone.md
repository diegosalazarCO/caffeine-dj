# iPhone and browser behaviour, with sources

Checked in December 2026 against WebKit's source, bug tracker and release notes, and in Chromium 159.
**Nothing here has run on a real iPhone.** Bug numbers are on bugs.webkit.org.

## Contents

1. Versions to support
2. Unlocking audio
3. Staying alive
4. Touch
5. Files and formats
6. Manifest
7. Testing traps
8. Checklist for the owner's iPhone

## 1. Versions to support

iOS 18.4 or later, except 26.0 and 26.1. On those two, apps opened from the Home Screen play sound only on
their first launch (291892, 300990). Detect features, not versions: the user agent is frozen at
"iPhone OS 18_7".

## 2. Unlocking audio

```ts
/** Keeps sound and screen alive. `start` must run inside a click handler. */
export function createPlaybackGuard(
  ctx: AudioContext,
  onInterrupted: (interrupted: boolean) => void,
) {
  const listeners = new AbortController();
  const { signal } = listeners;
  let wanted = false;
  let lock: WakeLockSentinel | null = null;
  let asking = false;

  const keepScreenOn = async () => {
    if (!wanted || asking || (lock && !lock.released) || document.visibilityState !== 'visible')
      return;
    asking = true;
    // Refused on low battery, for example. The music does not depend on it.
    lock = (await navigator.wakeLock?.request('screen').catch(() => null)) ?? null;
    asking = false;
    if (!wanted) letScreenSleep(); // stopped while the request was pending
  };
  const letScreenSleep = () => {
    void lock?.release();
    lock = null;
  };
  // Only after an interruption such as a call. 'suspended' means that somebody paused on the lock screen,
  // and restarting the music by itself then would be wrong.
  const recover = () => {
    if (wanted && (ctx.state as string) === 'interrupted') ctx.resume().catch(() => {});
  };

  // The real one, `src/platform/playback-guard.ts`, also restarts a clock that stands still for half a second.
  ctx.addEventListener('statechange', () => onInterrupted(wanted && ctx.state !== 'running'), {
    signal,
  });
  document.addEventListener('click', recover, { capture: true, signal });
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.visibilityState !== 'visible') return;
      recover();
      void keepScreenOn();
    },
    { signal },
  );
  return {
    start() {
      wanted = true;
      // Without this the silent switch mutes everything.
      const { audioSession } = navigator as { audioSession?: { type: string } };
      if (audioSession) audioSession.type = 'playback';
      // Both calls need the live gesture, so neither may wait for the other.
      const resumed = ctx.resume();
      void keepScreenOn();
      return resumed;
    },
    /** Fade the master out before calling this: Safari can replay a scrap of old audio after a suspend. */
    pause() {
      wanted = false;
      letScreenSleep();
      return ctx.suspend();
    },
    dispose: () => listeners.abort(),
  };
}
```

- **The silent switch mutes Web Audio.** `navigator.audioSession.type = 'playback'` fixes it (237322).
  Without that line a visitor whose phone is on silent hears nothing and leaves.
- On touch, `pointerdown` does not count as a gesture; `click`, `pointerup` and `touchend` do. Unlock in a
  `click` handler on Start, and keep the pad and Hold disabled until the context runs.
- `decodeAudioData` works before any gesture. Fetch and decode the first track on page load, because
  decoding five minutes takes 1 to 2 seconds and would use up the whole FR-01 budget after the tap.
- Load worklet modules before the tap, but create the deck nodes after `resume()`. A Safari 27.2 bug delays
  all sound by a second when a worklet grows its WebAssembly memory while waiting (332975), and
  `signalsmith-stretch` does grow it at start-up.
- Ask for `sampleRate: 48000`, but always read `ctx.sampleRate`. Recovering a stuck phone can need another
  rate.

## 3. Staying alive

- Wake Lock works in Home Screen apps from iOS 18.4. It is released whenever the page is hidden, so ask
  again when it becomes visible.
- With the `playback` session, WebKit keeps the context running when the phone locks. Schedule transitions
  well ahead, because timers may be throttled there. Lock-screen pause suspends the context without
  calling any handler (330180), so drive the play button from the context's `statechange`.
- Any state other than `running` means not playing, such as `interrupted` during a call. Show a full-width
  "Tap to resume".
- Recovery is unreliable (263627, 276687, 335814). On return call `resume()`. If `currentTime` has not moved
  after half a second, suspend and resume. If it is still stuck, build a new context at a rate this page has
  not used yet, such as 44,100, which needs decks that can be rebuilt from plain state. On iOS 27.2 the sound
  can also vanish while everything reports normal, which code cannot detect, so the help text says "No sound?
  Close the app and open it again".
- Never play the library through an `<audio>` element connected to Web Audio. In Safari, gain changes then have
  no effect on WebM Opus (276813), so the EQ and crossfader would do nothing. Fetch and `decodeAudioData`.

### Speakers and other devices

- The iPhone moves the sound of the page to AirPlay or Bluetooth from the box with the music, on the lock screen and in Control Center.
  A page cannot open that menu for Web Audio: `webkitShowPlaybackTargetPicker` is reported to need an `<audio>` with a real address.
- One page at a time plays. A second one that starts to play pauses the DJ, so the link of a broadcast is text and no link.
- In the simulator (iOS 27.2) `MediaRecorder` gave MP4 pieces that ffmpeg reads as they come, also after a pause, on the Home Screen and
  with the phone locked, each time at full speed.

## 4. Touch

```html
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<style>
  html,
  body {
    margin: 0;
    overscroll-behavior: none;
  }
  .app {
    box-sizing: border-box;
    height: 100dvh;
    overflow: hidden;
    display: grid;
    grid-template-rows: auto 1fr auto;
    -webkit-user-select: none;
    user-select: none;
    -webkit-touch-callout: none;
    -webkit-tap-highlight-color: transparent;
    padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom)
      env(safe-area-inset-left);
  }
  button {
    touch-action: manipulation;
    min-height: 48px;
  }
  .xy,
  .hold {
    touch-action: none;
  }
</style>
```

```ts
/** Press and hold. Works while another finger is on the pad. */
export function holdButton(button: HTMLElement, onHold: () => void, onRelease: () => void) {
  let finger: number | null = null;
  button.addEventListener('contextmenu', (event) => event.preventDefault()); // Android and desktop
  button.addEventListener('pointerdown', (event) => {
    if (finger !== null) return;
    finger = event.pointerId;
    button.setPointerCapture(finger);
    onHold();
  });
  const release = (event: PointerEvent) => {
    if (event.pointerId !== finger) return;
    finger = null;
    onRelease();
  };
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    button.addEventListener(type, release);
}
```

- Do not test `event.isPrimary` on the hold button. With one thumb on the pad the other is never primary, so the
  button would ignore the most natural two-thumb gesture.

- Without `touch-action: none` the browser cancels the drag after two moves, even with pointer capture.
- `-webkit-user-select` is still needed: the unprefixed one arrived in Safari 27.3.
- Treat `pointercancel` and `lostpointercapture` as a release, or an effect can stick on.
- iPhone Safari has no vibration.

## 5. Files and formats

Use **Opus in WebM** (`.webm`, stereo, 48 kHz) everywhere, for the demo set and the owner's library.
Safari stretches the timeline of Ogg Opus played through an `<audio>` element (293310, still open in 27.3),
and reads WebM Opus on more versions than Ogg. The packets are the same, so converting costs no quality:

```bash
ffmpeg -i in.wav -c:a libopus -b:a 128k out.webm      # encode
ffmpeg -i in.ogg -c copy out.webm                      # lossless container change
```

Avoid raw `.aac` and fragmented `.m4a` (21 ms of extra silence at the start) and Opus in MP4 (6.5 ms, and it
fails before Safari 27). yt-dlp repairs fragmented files by itself, so leave its `--fixup` setting alone. Always compute the beat grid from the final file, not from the source.

## 6. Manifest

`start_url` and `scope` are `./`, and there is no `id`: that field resolves against the domain root, where
it would clash with the owner's other GitHub Pages apps. Link it with a relative address, give it an opaque
icon and add an `apple-touch-icon`. iOS needs no service worker to install, so ship none: it would only
risk serving stale builds.

## 7. Testing traps

- `page.evaluate` counts as a user gesture. A test of the locked state must run from the page's own script
  and report through the console, then use a real `click`. Do not use
  `--autoplay-policy=no-user-gesture-required` when testing the start button.
- Headless Chromium refuses Wake Lock until `context.grantPermissions(['screen-wake-lock'])`.

## 8. Checklist for the owner's iPhone

1. Sound with the silent switch on.
2. Lock the phone mid-mix. Does it keep playing, and does the next transition happen?
3. Take a call, come back. Does it recover?
4. Add to Home Screen, open it twice. Sound both times?
5. Choose AirPlay or Bluetooth while playing. Tap Broadcast, open the link on another device, then lock the phone.
6. Hold the build button for five seconds: no text selection, no menu.
7. Play for an hour.
8. Take a call while typing in "Find a song". Is "Tap to resume" there, and is the keyboard gone?
