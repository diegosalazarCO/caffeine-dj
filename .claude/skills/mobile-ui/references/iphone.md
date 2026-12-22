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

iOS 18.4 to 18.7, or 26.2 and later. On 26.0 and 26.1, apps opened from the Home Screen play sound only on
their first launch (291892, 300990). Detect features, not versions: the user agent is frozen at
"iPhone OS 18_7".

## 2. Unlocking audio

```js
// Runs inside the tap handler. No await before resume()/wakeLock.request(): both need the live gesture.
export function createUnlock(ctx, { onState } = {}) {
  let wanted = false,
    sentinel = null,
    asking = false;
  const requestWake = async () => {
    if (
      !wanted ||
      asking ||
      (sentinel && !sentinel.released) ||
      document.visibilityState !== 'visible'
    )
      return;
    asking = true;
    try {
      sentinel = (await navigator.wakeLock?.request('screen')) ?? null;
    } catch (e) {
      sentinel = null;
      console.log('wake lock refused: ' + e.name + ' ' + e.message);
    } finally {
      asking = false;
    }
  };
  const kick = () => {
    if (wanted && ctx.state !== 'running' && ctx.state !== 'closed') ctx.resume().catch(() => {});
  };
  ctx.addEventListener('statechange', () => onState?.(ctx.state)); // 'suspended' | 'running' | 'interrupted' | 'closed'
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      kick();
      requestWake();
    }
  });
  document.addEventListener('click', kick, true); // any later tap also recovers a stuck context
  return {
    start() {
      wanted = true;
      if (navigator.audioSession) navigator.audioSession.type = 'playback';
      const p = ctx.resume();
      requestWake();
      return p;
    },
    stop() {
      wanted = false;
      sentinel?.release();
      sentinel = null;
      return ctx.suspend();
    },
    get wake() {
      return sentinel;
    },
  };
}
// use: button.addEventListener('click', () => unlock.start())
```

- **The silent switch mutes Web Audio.** `navigator.audioSession.type = 'playback'` fixes it (237322).
  Without that line a visitor whose phone is on silent hears nothing and leaves.
- On touch, `pointerdown` does not count as a gesture; `click`, `pointerup` and `touchend` do. Unlock in a
  `click` handler on Start, and keep the pad and Hold disabled until the context runs.
- `decodeAudioData` works before any gesture. Fetch and decode the first track on page load, because
  decoding five minutes takes 1 to 2 seconds and would use up the whole FR-01 budget after the tap.
- Load worklet modules before the tap, but create the nodes after `resume()`. A Safari 27.2 bug delays all
  sound by a second when a worklet grows its WebAssembly memory while waiting (332975).
- Create the context with `sampleRate: 48000` so that decoded lengths match everywhere.

## 3. Staying alive

- Wake Lock works in Home Screen apps from iOS 18.4. It is released whenever the page is hidden, so ask
  again when it becomes visible.
- With the `playback` session, WebKit keeps the context running when the phone locks. Schedule transitions
  well ahead, because timers may be throttled there. Lock-screen pause suspends the context without
  calling any handler (330180), so drive the play button from the context's `statechange`.
- Any state other than `running`, such as `interrupted` during a call, means not playing. Recovery is
  unreliable (263627, 276687): on return call `resume()`; if `currentTime` has not moved after half a
  second, suspend and resume; if it is still stuck, rebuild the context. That needs decks that can be
  rebuilt from plain state. Also show a "Tap to resume" button.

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
<script type="module">
  h.addEventListener('contextmenu', (e) => e.preventDefault()); // Android/desktop; iOS never fires it
  let holding = null;
  h.addEventListener('pointerdown', (e) => {
    if (holding !== null || !e.isPrimary) return;
    holding = e.pointerId;
    h.setPointerCapture(e.pointerId);
    log.push('hold');
  });
  const end = (e) => {
    if (e.pointerId !== holding) return;
    holding = null;
    log.push('drop:' + e.type);
  };
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) h.addEventListener(t, end);
</script>
```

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

Avoid raw `.aac` (21 ms of extra silence at the start) and Opus in MP4 (6.5 ms, and it fails before Safari
27). Always compute the beat grid from the final file, not from the source.

Mono analysis data for the worker, without blocking the page:

```ts
const sr = 22050;
const oc = new OfflineAudioContext(1, Math.ceil(buf.duration * sr), sr);
const s = oc.createBufferSource();
s.buffer = buf;
s.connect(oc.destination);
s.start();
const r = await oc.startRendering();
const c = r.getChannelData(0).slice();
worker.postMessage({ pcm: c }, [c.buffer]);
```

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
5. Choose AirPlay or Bluetooth while playing.
6. Hold the build button for five seconds: no text selection, no menu.
7. Play for an hour.
