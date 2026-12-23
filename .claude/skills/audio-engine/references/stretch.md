# signalsmith-stretch 1.3.2: what the package does and how to drive it

Everything here was measured in headless Chromium with this exact version. The package has no 1.x
release after June 2025 and ships no types.

## Contents

1. Create and configure
2. Types
3. The patch
4. Loading a track without holding it twice
5. Timing facts
6. Extras worth knowing

## 1. Create and configure

```ts
import SignalsmithStretch from './vendor/signalsmith-stretch.mjs'; // the patched copy, section 3
import stretchUrl from './vendor/signalsmith-stretch.mjs?worker&url';
SignalsmithStretch.moduleUrl = stretchUrl; // avoids the Function.toString() blob that hangs on lowered targets

const n = await SignalsmithStretch(ctx, {
  numberOfInputs: 1,
  numberOfOutputs: 1,
  outputChannelCount: [2],
});
await n.configure({
  blockMs: 120,
  intervalMs: (1000 * 1408) / ctx.sampleRate,
  splitComputation: true,
}); // hop MUST be a multiple of 128 samples
// after ctx.resume() and ctx.currentTime > 0:
await n.schedule({ output: T, input: x, rate: r, active: true });
```

- `numberOfInputs` must be 1, left unconnected. With 0 the processor throws on its first idle block and
  the deck is silent for good.
- Two settings, two faults, and both are needed. The hop (`intervalMs`) must be a multiple of 128 samples, or the
  timing wobbles. `splitComputation` must be `true`, or a 440 Hz tone plays at 440.35 Hz. Only together do they make
  rate 1 transparent (-127 dB). Splitting also keeps the worst block near 0.8 ms of a 2.67 ms budget. Never use a
  preset, and never turn splitting off to save latency.
- Without `moduleUrl` the package builds its worklet from its own source text, and node creation hangs
  for ever, silently, when Vite's build target is lowered. Set it, and wrap creation in a timeout.
- A processor that has thrown never recovers. Attach `onprocessorerror` as soon as the node exists, and rebuild the
  deck when it fires.
- Create the node after `ctx.resume()`: it grows its memory at start-up, which delays all sound by a second in
  Safari 27.2 when done while waiting for the tap.

## 2. Types

The ones the app uses are in `src/audio/vendor/signalsmith-stretch.d.mts`: a `declare module` does not match a
relative import. The whole interface, for when you need more of it:

```ts
declare module 'signalsmith-stretch' {
  export interface StretchSegment {
    active: boolean;
    input: number;
    output: number;
    rate: number;
    semitones: number;
    tonalityHz: number;
    formantSemitones: number;
    formantCompensation: boolean;
    formantBaseHz: number;
    loopStart: number;
    loopEnd: number;
  }
  export interface StretchNode extends AudioWorkletNode {
    readonly inputTime: number;
    schedule(change: Partial<StretchSegment>, adjustPrevious?: boolean): Promise<StretchSegment>;
    start(
      when?: number,
      offset?: number,
      duration?: number,
      rate?: number,
      semitones?: number,
    ): Promise<StretchSegment>;
    stop(when?: number): Promise<StretchSegment>;
    addBuffers(channels: Float32Array[], transfer?: Transferable[]): Promise<number>;
    dropBuffers(toSeconds?: number): Promise<{ start: number; end: number }>;
    latency(): Promise<number>;
    configure(c: {
      blockMs?: number;
      intervalMs?: number;
      splitComputation?: boolean;
      preset?: 'default' | 'cheaper';
    }): Promise<void>;
    setUpdateInterval(seconds: number, callback?: (inputTime: number) => void): Promise<void>;
  }
  const SignalsmithStretch: {
    (ctx: BaseAudioContext, options?: AudioWorkletNodeOptions): Promise<StretchNode>;
    moduleUrl?: string;
  };
  export default SignalsmithStretch;
}
```

## 3. The patch

The package as published cannot do what this app needs:

- **A deck with more than one buffer dies.** The processor throws about 0.14 s after the start and stays silent,
  so the "dynamic buffer streaming" in the PRD never worked.
- **It keeps only one future change.** Scheduling a start at 1 s and a tempo change at 4 s deletes the start. The
  cause is a read of an undocumented `outputTime` field where the documented one is `output`.

So the repo carries a patched copy in `src/audio/vendor/`, made by `references/patch-stretch.mjs`. The npm package
is a dev dependency, pinned to 1.3.2, only as the input of that script. Prettier must skip the copy. The package
has no licence file, so the script adds the MIT notice from the upstream repository. With it, a whole transition plus a 16-step tempo glide can be queued up front
with errors under 0.6 ms (129 beat-by-beat segments between two human drummers: mean 0.5 ms, worst 1.3), and playing in chunks gives exactly the same samples as playing one buffer. It has been
run through a Vite production build at four targets, with `?worker&url` pointing at the vendored file.

**Always send a complete segment**: `{ output, input, rate, active, loopStart, loopEnd }`. On the patched copy a
partial one, such as only a new rate for a start that is still queued, inherits "not playing" from the segment
before it, and the deck stays silent with no error.

## 4. Loading a track without holding it twice

Needs the patch.

```ts
let buf: AudioBuffer | null = await ctx.decodeAudioData(bytes);
const chunk = ctx.sampleRate * 8; // short, so that dropBuffers(t) can free what has been played
for (let from = 0; from < buf.length; from += chunk) {
  const to = Math.min(buf.length, from + chunk);
  const left = buf.getChannelData(0).slice(from, to);
  const right = buf.getChannelData(buf.numberOfChannels > 1 ? 1 : 0).slice(from, to);
  await n.addBuffers([left, right], [left.buffer, right.buffer]); // 2nd argument = transfer list
}
buf = null;
// while playing: await n.dropBuffers(playheadSeconds - margin)   // frees whole chunks only
// on deck swap:  await n.dropBuffers()
```

The second argument transfers the memory. Without it, a 5-minute track briefly costs 320 MB instead of
137 MB. Keep the chunks a roll or loop may still need. A buffer that has been played through an
`AudioBufferSourceNode` cannot be transferred in WebKit; it silently copies.

## 5. Timing facts

- `output` is the audio-clock time at which second `input` of the track is **heard**. The node corrects
  for its own latency, so do not add any. Output time = T0 + (input - input0) / rate.
- Measured beat error: about 1 ms, worst 3.4 ms at extreme rates, no drift. In a two-deck 124/128 BPM
  transition the decks stayed within 0.6 ms of each other for 30 beats.
- Post a change at least 0.2 s ahead. At 20 ms the first beat is lost. If the next quantised beat is
  closer than that, use the one after.
- A deck that is new, or stopped less than 0.35 s ago, softens its first beat however early the start was posted:
  the kick came out 3 to 17 ms late and 0.5 to 4 dB down. Leave 0.4 s between creating or stopping a deck
  and its next start. Jumps and speed changes while it plays are exact.
- `node.inputTime` is not the playhead: it runs 139 to 149 ms ahead with this configuration of what is heard. Compute the
  playhead from the last segment: `seg.input + (ctx.currentTime - seg.output) * seg.rate`.

## 6. Extras worth knowing

- Loops are built in: `schedule({ output, input, loopStart, loopEnd })` repeats a slice on time, and
  `loopStart = loopEnd = 0` releases it. Use them only for loops of a beat or longer. Shorter slices of a kick came
  back at 63 to 95 % of its level with the waveform flipping between hits. Rolls belong in the roll worklet.
- `schedule(change, true)` bends the current rate so that the given input lands exactly on the given
  output time. Use it to nudge a deck by a few milliseconds without a jump.
- `dropBuffers()` frees the audio, but a node's processor never stops. Create two decks for the life of
  the app and reuse them.
