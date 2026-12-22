# signalsmith-stretch 1.3.2: what the package does and how to drive it

Everything here was measured in headless Chromium with this exact version. The package has no 1.x
release after June 2025 and ships no types.

## Contents

1. Create and configure
2. Types
3. The scheduler patch
4. Loading a track without holding it twice
5. Timing facts
6. Extras worth knowing

## 1. Create and configure

```ts
import SignalsmithStretch from 'signalsmith-stretch';
import stretchUrl from 'signalsmith-stretch?worker&url';
(SignalsmithStretch as any).moduleUrl = stretchUrl; // avoids the Function.toString() blob that hangs on lowered targets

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
- The hop (`intervalMs`) must be a multiple of 128 samples. The package's default preset is not: it
  plays a 440 Hz tone at 440.38 Hz and is not transparent at rate 1. Never use a preset.
- `splitComputation: true` keeps the worst block near 0.8 ms of a 2.67 ms budget, down from 1.8 ms.
- Without `moduleUrl` the package builds its worklet from its own source text, and node creation hangs
  for ever, silently, when Vite's build target is lowered. Set it, and wrap creation in a timeout.
- Attach `onprocessorerror`.

## 2. Types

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

## 3. The scheduler patch

Version 1.3.2 keeps only one future change. Scheduling a start at 1 s and a tempo change at 4 s deletes
the start, and `start()` with a duration never plays, because its own stop erases it. Scheduling while
`currentTime` is 0 makes the deck sound at once. The cause is a read of an undocumented `outputTime`
field where the documented one is `output`.

So the repo carries a patched copy in `src/audio/vendor/` (MIT, keep the notice). With the patch, a
whole transition plus a 16-step tempo glide can be queued up front, with errors under 0.6 ms. The script
fails if the upstream source changes, which is the signal to look again.

```js
// node patch.mjs : reads SignalsmithStretch.mjs 1.3.2, throws if an anchor is not found exactly once
import fs from 'node:fs';
let s = fs.readFileSync(process.argv[2], 'utf8');
const rep = (a, b) => {
  if (s.split(a).length !== 2) throw Error('anchor: ' + a);
  s = s.replace(a, () => b);
};
rep(
  `let outputTime = ('outputTime' in objIn) ? objIn.outputTime : currentTime;`,
  `let outputTime = (typeof objIn.output === 'number') ? objIn.output : currentTime;`,
);
rep(
  `let latestSegment = this.timeMap[this.timeMap.length - 1];
					while (this.timeMap.length && this.timeMap[this.timeMap.length - 1].output >= outputTime) {
						latestSegment = this.timeMap.pop();
					}`,
  `while (this.timeMap.length > 1 && this.timeMap[this.timeMap.length - 1].output >= outputTime) this.timeMap.pop();
					let latestSegment = this.timeMap[this.timeMap.length - 1];`,
);
rep(
  `while (this.timeMap.length > 1 && this.timeMap[1].output <= outputTime) {
						this.timeMap.shift();
						currentMapSegment = this.timeMap[0];
					}`,
  `while (this.timeMap.length > 1 && this.timeMap[1].output <= currentTime) {
						this.timeMap.shift();
						currentMapSegment = this.timeMap[0];
					}`,
);
rep(
  `let inputTime = currentMapSegment.input + (outputTime - currentMapSegment.output)*rate;`,
  `let inputTime = currentMapSegment.input + (currentTime - currentMapSegment.output)*rate;`,
);
fs.writeFileSync(process.argv[3], s);
```

The patched copy has not been run through a Vite production build yet. Prove that first, with
`?worker&url` pointing at the vendored file.

## 4. Loading a track without holding it twice

```ts
let buf = await ctx.decodeAudioData(bytes);
const C = ctx.sampleRate * 8; // 8 s chunks so dropBuffers(t) can free played audio
for (let s = 0; s < buf.length; s += C) {
  const e = Math.min(buf.length, s + C);
  const l = buf.getChannelData(0).slice(s, e),
    r = buf.getChannelData(1).slice(s, e);
  await n.addBuffers([l, r], [l.buffer, r.buffer]); // 2nd argument = transfer list
}
buf = null;
// while playing: await n.dropBuffers(playheadSeconds - margin)   // frees whole chunks only
// on deck swap:  await n.dropBuffers()
```

The second argument transfers the memory. Without it, a 5-minute track briefly costs 320 MB instead of
137 MB. `dropBuffers(t)` frees only whole chunks that end before `t`, which is why the chunks are short.
Keep the chunks a roll or loop may still need. A buffer that has been played through an
`AudioBufferSourceNode` cannot be transferred in WebKit; it silently copies.

## 5. Timing facts

- `output` is the audio-clock time at which second `input` of the track is **heard**. The node corrects
  for its own latency, so do not add any. Output time = T0 + (input - input0) / rate.
- Measured beat error: about 1 ms, worst 3.4 ms at extreme rates, no drift. In a two-deck 124/128 BPM
  transition the decks stayed within 0.6 ms of each other for 30 beats.
- Post a change at least 0.2 s ahead. At 20 ms the first beat is lost. If the next quantised beat is
  closer than that, use the one after.
- `node.inputTime` is not the playhead: it runs about 116 ms ahead of what is heard. Compute the
  playhead from the last segment: `seg.input + (ctx.currentTime - seg.output) * seg.rate`.

## 6. Extras worth knowing

- Loops are built in: `schedule({ output, input, loopStart, loopEnd })` repeats a slice on time, and
  `loopStart = loopEnd = 0` releases it. Good for rolls down to a quarter beat; slices much shorter than
  the 120 ms block should smear.
- `schedule(change, true)` bends the current rate so that the given input lands exactly on the given
  output time. Use it to nudge a deck by a few milliseconds without a jump.
- `dropBuffers()` frees the audio, but a node's processor never stops. Create two decks for the life of
  the app and reuse them.
