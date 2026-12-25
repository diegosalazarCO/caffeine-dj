// As much of Web Audio as our own band needs, for tests in Node. It remembers what it is told and makes no sound.
import { vi } from 'vitest';

export class FakeBuffer {
  readonly numberOfChannels: number;
  readonly length: number;
  readonly sampleRate: number;
  private readonly channels: Float32Array[];

  constructor({ numberOfChannels = 1, length, sampleRate }: AudioBufferOptions) {
    this.numberOfChannels = numberOfChannels;
    this.length = length;
    this.sampleRate = sampleRate;
    this.channels = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
  }

  getChannelData = (channel: number) => this.channels[channel]!;
  copyToChannel = (from: Float32Array, channel: number) => this.channels[channel]!.set(from);
  copyFromChannel = (to: Float32Array, channel: number, start = 0) =>
    to.set(this.channels[channel]!.subarray(start, start + to.length));
}

/** Only jumps and straight lines, in order of time. */
class FakeParam {
  private readonly knots: { atS: number; value: number; isRamp: boolean }[];

  constructor(value: number) {
    this.knots = [{ atS: -Infinity, value, isRamp: false }];
  }

  setValueAtTime = (value: number, atS: number) => this.add(value, atS, false);
  linearRampToValueAtTime = (value: number, atS: number) => this.add(value, atS, true);

  at(timeS: number): number {
    const next = this.knots.findIndex(({ atS }) => atS > timeS);
    const from = this.knots.at(next === -1 ? -1 : next - 1)!;
    const to = this.knots[next];
    if (!to?.isRamp) return from.value;
    return from.value + ((to.value - from.value) * (timeS - from.atS)) / (to.atS - from.atS);
  }

  private add(value: number, atS: number, isRamp: boolean) {
    if (atS < this.knots.at(-1)!.atS) throw new Error(`An event at ${atS} s came too late`);
    this.knots.push({ atS, value, isRamp });
  }
}

export class FakeNode {
  readonly options: Record<string, unknown>;
  readonly gain: FakeParam;
  target: FakeNode | null = null;

  constructor(_ctx?: unknown, options: Record<string, unknown> = {}) {
    this.options = options;
    this.gain = new FakeParam((options['gain'] as number | undefined) ?? 1);
  }

  connect<T extends FakeNode>(target: T): T {
    this.target = target;
    return target;
  }
}

/** A stroke, from its recording to its place on the stage. */
export class FakeSource extends FakeNode {
  readonly buffer = this.options['buffer'] as FakeBuffer;
  readonly rate = this.options['playbackRate'] as number;
  startS = NaN;
  offsetS = 0;
  stopS = Infinity;

  start(atS: number, offsetS = 0) {
    [this.startS, this.offsetS] = [atS, offsetS];
  }

  stop(atS: number) {
    this.stopS = atS;
  }

  get level(): FakeParam {
    return this.target!.gain;
  }

  get place(): FakeNode {
    return this.target!.target!;
  }
}

/** Puts them in the place of the real ones. Returns all sources that are made from now on. */
export function useFakeAudio(): FakeSource[] {
  const sources: FakeSource[] = [];
  vi.stubGlobal('AudioBuffer', FakeBuffer);
  vi.stubGlobal('GainNode', FakeNode);
  vi.stubGlobal('StereoPannerNode', FakeNode);
  vi.stubGlobal('WaveShaperNode', FakeNode);
  vi.stubGlobal(
    'AudioBufferSourceNode',
    class extends FakeSource {
      constructor(ctx: unknown, options: Record<string, unknown>) {
        super(ctx, options);
        sources.push(this);
      }
    },
  );
  return sources;
}
