# Tested nodes

Code that ran and was measured. Port it into typed, tested files; the numbers are the ones to hold.

## Contents

1. Worklets in TypeScript with Vite
2. Look-ahead limiter
3. Two-way filter
4. Flanger
5. Three-band isolator
6. Offline test harness

## 1. Worklets in TypeScript with Vite

```ts
import limiterUrl from './worklets/limiter.worklet.ts?worker&url';
await ctx.audioWorklet.addModule(limiterUrl);
const lim = new AudioWorkletNode(ctx, 'cdj-limiter', {
  numberOfInputs: 1,
  numberOfOutputs: 1,
  outputChannelCount: [2],
  processorOptions: { ceilingDb: -1, lookMs: 5 },
});

// limiter.worklet.ts
import { LookaheadLimiter } from '../../core/dsp/limiter.ts';
class LimiterProcessor extends AudioWorkletProcessor {
  private readonly lim: LookaheadLimiter;
  constructor(options?: { processorOptions?: unknown }) {
    super();
    const o = (options?.processorOptions ?? {}) as {
      ceilingDb?: number;
      lookMs?: number;
      releaseMs?: number;
    };
    this.lim = new LookaheadLimiter(
      sampleRate,
      10 ** ((o.ceilingDb ?? -1) / 20),
      o.lookMs ?? 5,
      o.releaseMs ?? 80,
    );
  }
  process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    this.lim.process(inputs[0]!, outputs[0]!);
    return true;
  }
}
registerProcessor('cdj-limiter', LimiterProcessor);
```

Only `?worker&url` works in both dev and the build. `new URL('./x.ts', import.meta.url)` and `?url` work
in dev and break in the build, where raw TypeScript is inlined as a video file.

Worklet files need their own tsconfig: `lib: ["ES2022"]` without DOM and `types: ["@types/audioworklet"]`.
Keep the processing class in a plain file (the limiter below) and the worklet as a thin shell, so the
class can be unit-tested in Node.

## 2. Look-ahead limiter

Held -0.500 dBFS on every signal tried, including spikes at +11.8 dBFS, and left quiet audio untouched
apart from a 2 ms delay. The final clamp hides mistakes in the gain stage, so test smoothness too.

```ts
export class LookaheadLimiter {
  private readonly L: number;
  private readonly dly: Float32Array[];
  private di = 0;
  private readonly qv: Float32Array;
  private readonly qi: Float64Array;
  private head = 0;
  private size = 0;
  private n = 0;
  private readonly box: Float64Array;
  private bi = 0;
  private sum: number;
  private env = 1;
  private readonly rel: number;
  reduction = 1;
  constructor(
    sampleRate: number,
    private readonly ceiling: number,
    lookMs = 2,
    releaseMs = 80,
    channels = 2,
  ) {
    const L = (this.L = Math.max(1, Math.round((sampleRate * lookMs) / 1000)));
    this.dly = Array.from({ length: channels }, () => new Float32Array(L));
    this.qv = new Float32Array(L + 2);
    this.qi = new Float64Array(L + 2);
    this.box = new Float64Array(L).fill(1);
    this.sum = L;
    this.rel = 1 - Math.exp(-1 / ((sampleRate * releaseMs) / 1000));
  }
  get latency() {
    return this.L;
  }
  process(input: readonly Float32Array[], output: readonly Float32Array[]) {
    const { L, qv, qi, box, dly, ceiling, rel } = this;
    const cap = L + 2;
    const frames = output[0]!.length;
    const chans = output.length;
    let min = 1;
    for (let i = 0; i < frames; i++) {
      let pk = 0;
      for (let c = 0; c < input.length; c++) {
        const a = Math.abs(input[c]![i]!);
        if (a > pk) pk = a;
      }
      const want = pk > ceiling ? ceiling / pk : 1;
      const n = this.n++;
      while (this.size && qv[(this.head + this.size - 1) % cap]! >= want) this.size--;
      const t = (this.head + this.size++) % cap;
      qv[t] = want;
      qi[t] = n;
      if (qi[this.head]! < n - L) {
        this.head = (this.head + 1) % cap;
        this.size--;
      }
      const hold = qv[this.head]!;
      this.env = hold < this.env ? hold : this.env + (hold - this.env) * rel; // env <= hold always
      this.sum += this.env - box[this.bi]!;
      box[this.bi] = this.env;
      if (++this.bi === L) {
        this.bi = 0;
        let s = 0;
        for (let k = 0; k < L; k++) s += box[k]!;
        this.sum = s;
      }
      const g = Math.min(1, this.sum / L);
      if (g < min) min = g;
      for (let c = 0; c < chans; c++) {
        const d = dly[c]!;
        const x = d[this.di]!;
        const v = input[c] ?? input[0];
        d[this.di] = v ? v[i]! : 0;
        const y = x * g;
        output[c]![i] = y > ceiling ? ceiling : y < -ceiling ? -ceiling : y;
      }
      if (++this.di === L) this.di = 0;
    }
    this.reduction = min;
  }
}
```

It limits samples, and the waveform between samples can go higher: +0.07 dBTP at a -0.5 dB ceiling. With
a -1 dB ceiling and 5 ms look-ahead the true peak was -0.44 dBTP, which is what this project uses.

`DynamicsCompressorNode` is not a limiter. Set as hard as it goes, it let +1.1 to +3.6 dBFS through, and
it adds make-up gain that current browsers do not let you turn off.

## 3. Two-way filter

```ts
const OPEN = ctx.sampleRate / 2; // low-pass at rest
const PARKED = 10; // high-pass at rest, in Hz. Never 0
const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: OPEN, Q: 6 }); // Q is in dB; -3.01 is no resonance
const hp = new BiquadFilterNode(ctx, { type: 'highpass', frequency: PARKED, Q: 6 });
input.connect(lp).connect(hp);
// drag (each pointermove):
lp.frequency.cancelScheduledValues(ctx.currentTime);
lp.frequency.setTargetAtTime(targetHz, ctx.currentTime, 0.015);
// release:
lp.frequency.setTargetAtTime(OPEN, releaseAt, 0.03);
hp.frequency.setTargetAtTime(PARKED, releaseAt, 0.03);
```

- **Never send the high-pass to 0 Hz.** 0.3 s after the release the browser snaps it to a hard bypass and the output
  jumps by up to 0.44 of full scale: a loud click after every gesture. Resting at 10 Hz is clean. It shifts phase a
  little, so only the low-pass side passes an exact bypass test.
- Changing `type` clicks at -30 dBFS and setting `.value` during a drag zips at -57; `setTargetAtTime` is at -93.

## 4. Flanger

A `DelayNode` inside a feedback loop gains 128 extra samples, so this one has to be a worklet. Every
control is an AudioParam, so quantising a release is ordinary automation.

```js
registerProcessor(
  'cdj-flanger',
  class extends AudioWorkletProcessor {
    static get parameterDescriptors() {
      return [
        { name: 'wet', defaultValue: 0, minValue: 0, maxValue: 1 },
        { name: 'feedback', defaultValue: 0, minValue: 0, maxValue: 0.92 },
        { name: 'depthMs', defaultValue: 0, minValue: 0, maxValue: 8 },
        { name: 'baseMs', defaultValue: 1, minValue: 0.05, maxValue: 10 },
        { name: 'rateHz', defaultValue: 0.25, minValue: 0, maxValue: 10, automationRate: 'k-rate' },
      ];
    }
    constructor() {
      super();
      this.N = 2048;
      this.b = [new Float32Array(2048), new Float32Array(2048)];
      this.w = 0;
      this.ph = 0;
    }
    process([inp], [out], p) {
      const N = this.N,
        M = N - 1,
        n = out[0].length,
        at = (a, i) => (a.length > 1 ? a[i] : a[0]),
        inc = (2 * Math.PI * p.rateHz[0]) / sampleRate;
      for (let i = 0; i < n; i++) {
        this.ph += inc;
        if (this.ph > 6.283185307) this.ph -= 6.283185307;
        const wet = at(p.wet, i),
          fb = at(p.feedback, i),
          dp = at(p.depthMs, i),
          bs = at(p.baseMs, i);
        for (let c = 0; c < out.length; c++) {
          const d = Math.max(
            1,
            ((bs + dp * 0.5 * (1 - Math.cos(this.ph + (c * Math.PI) / 2))) * sampleRate) / 1000,
          );
          const r = this.w - d,
            i0 = Math.floor(r),
            f = r - i0,
            b = this.b[c];
          const y = b[i0 & M] * (1 - f) + b[(i0 + 1) & M] * f;
          const x = inp[c] ? inp[c][i] : inp[0] ? inp[0][i] : 0;
          b[this.w & M] = x + fb * y;
          out[c][i] = x + wet * y;
        }
        this.w++;
      }
      return true;
    }
  },
);
// quantised release: node.parameters.get('wet').setTargetAtTime(0, T, 0.02); same for 'feedback'
```

## 5. Three-band isolator

Native nodes are enough. Fourth-order Linkwitz-Riley crossovers from cascaded Butterworth biquads
(`Q` = -3.01 dB) at 250 and 2500 Hz, an allpass (`Q` 0.7071) at 2500 Hz on the low band, and one gain per
band. The bands sum flat within 0.001 dB. Low band closed: -74 dB at 30 Hz, -50 at 60 Hz, -26 at 120 Hz.

## 6. Offline test harness

```ts
const SR = 48000;
const ctx = new OfflineAudioContext(1, SR * 20, SR);
const n = await SignalsmithStretch(ctx, {
  numberOfInputs: 1,
  numberOfOutputs: 1,
  outputChannelCount: [1],
});
await n.configure({ blockMs: 120, intervalMs: (1000 * 1408) / SR, splitComputation: true });
await n.addBuffers([clickTrack]); // Float32Array, one click every 0.5 s
n.connect(ctx.destination);
ctx.suspend(0.1).then(async () => {
  // currentTime must be > 0 on the npm version
  await n.schedule({ output: 0.5, input: 0, rate: 1.05, active: true });
  ctx.resume();
});
const y = (await ctx.startRendering()).getChannelData(0);
// expect click i at 0.5 + 0.5*i/1.05, found by cross-correlating the source click around that time (+/-12 ms)
```

Two renders are bit-identical, so these tests can be strict. Three of them would have caught every bug found so far:

1. A track loaded in chunks renders exactly the same samples as one buffer.
2. After releasing the low-pass and the high-pass on a kick and bass loop, no jump for the next half second.
3. At rate 1 the deck's output minus its input is under -100 dB, and a 440 Hz tone stays at 440.0.
