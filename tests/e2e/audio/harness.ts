// Runs the real sound engine in a page and hands the samples to the tests. Built by the vite.config.ts
// next to this file, so it is never part of the site.
import { encodeWav } from '../../../shared/wav.ts';
import { Drummer } from '../../../src/audio/drummer.ts';
import { Ears } from '../../../src/audio/ears.ts';
import { loadWorklets } from '../../../src/audio/engine.ts';
import { createIsolator } from '../../../src/audio/isolator.ts';
import { MasterRack } from '../../../src/audio/master-rack.ts';
import { StretchDeck, type Loop } from '../../../src/audio/stretch-deck.ts';
import type { Segment } from '../../../src/core/deck.ts';
import type { TrackAnalysis } from '../../../src/core/track.ts';
import { renderJam, type JamOptions, type JamReport } from './jam.ts';
import { liveSet, type LiveOptions } from './live.ts';
import { RATE, renderSet, type SetOptions, type SetReport } from './set.ts';
import { perform, type Music } from './tracks.ts';

type Samples = Float32Array<ArrayBuffer>;

export type Source = Music | { readonly toneHz: number; readonly durationS: number };

export interface DeckOptions {
  readonly source: Source;
  readonly segments: readonly Segment[];
  /** Goes with the last segment. */
  readonly loop?: Loop;
  readonly durationS: number;
  readonly chunkS?: number;
  /** Holds the render here until the deck has freed the chunks it has played. */
  readonly freeAtS?: number;
  /** Gives the deck another track in the middle of the render. */
  readonly swap?: { readonly atS: number; readonly source: Source; readonly segment: Segment };
}

export interface RackOptions {
  readonly source: Source;
  /** Louder than any mix should be, to see what the limiter does. */
  readonly gain?: number;
  readonly durationS: number;
  readonly pad?: {
    readonly x: number;
    readonly y: number;
    readonly atS: number;
    readonly releaseAtS: number;
    readonly neutralAtS: number;
  };
  /** What the echo is told, in this order: how long a beat is, and from when on. */
  readonly beats?: readonly (readonly [beatS: number, atS: number])[];
}

/** The tracks of `public/demo-manifest.json`, with addresses relative to the manifest. */
export interface Manifest {
  readonly tracks: readonly {
    readonly id: string;
    readonly file: string;
    readonly title: string;
    readonly artist?: string;
    readonly analysis: TrackAnalysis;
  }[];
}

function samplesOf(source: Source): Samples[] {
  if ('analysis' in source) return perform(source, RATE);
  const tone = (_: unknown, i: number) => 0.5 * Math.sin((2 * Math.PI * source.toneHz * i) / RATE);
  return [Float32Array.from({ length: source.durationS * RATE }, tone)];
}

function bufferOf(source: Source): AudioBuffer {
  const channels = samplesOf(source);
  const buffer = new AudioBuffer({
    numberOfChannels: channels.length,
    length: channels[0]!.length,
    sampleRate: RATE,
  });
  channels.forEach((samples, c) => buffer.copyToChannel(samples, c));
  return buffer;
}

function offline(durationS: number): OfflineAudioContext {
  return new OfflineAudioContext(2, Math.round(durationS * RATE), RATE);
}

async function render(ctx: OfflineAudioContext): Promise<Samples[]> {
  const buffer = await ctx.startRendering();
  return [buffer.getChannelData(0), buffer.getChannelData(1)];
}

/**
 * Stops an offline render to do something, as the page would at that moment. It is also the only time
 * a worklet reads its messages: while the render runs they wait.
 */
function during(ctx: OfflineAudioContext, atS: number, action: () => unknown): void {
  void ctx.suspend(atS).then(async () => {
    await action();
    await ctx.resume();
  });
}

function play(ctx: BaseAudioContext, source: Source, output: AudioNode): void {
  const player = new AudioBufferSourceNode(ctx, { buffer: bufferOf(source) });
  player.connect(output);
  player.start();
}

/** Too long for `page.evaluate`, so it leaves the page as a download. */
function download(name: string, channels: readonly Samples[]): void {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([encodeWav(channels, RATE)]));
  link.download = name;
  link.click();
}

const deckFailed = () => {
  throw new Error('A deck failed');
};

const harness = {
  samplesOf,

  /** One deck, straight to the output. */
  async deck({ source, segments, loop, durationS, chunkS, freeAtS, swap }: DeckOptions) {
    const ctx = offline(durationS);
    const deck = await StretchDeck.create(ctx, deckFailed);
    deck.output.connect(ctx.destination);
    await deck.load(bufferOf(source), chunkS);
    const loadedS = deck.heldS;
    for (const [i, segment] of segments.entries())
      await deck.play(segment, i === segments.length - 1 ? loop : null);
    if (freeAtS !== undefined)
      during(ctx, freeAtS, async () => {
        while (deck.heldS === loadedS) await new Promise((resolve) => setTimeout(resolve));
      });
    if (swap)
      during(ctx, swap.atS, async () => {
        await deck.load(bufferOf(swap.source));
        await deck.play(swap.segment);
      });
    const channels = await render(ctx);
    return { channels, loadedS, heldS: deck.heldS };
  },

  /** What is left in a deck that gets a second order before it has finished the first. */
  async overtake(first: Source, second: Source) {
    const deck = await StretchDeck.create(offline(1), deckFailed);
    const settle = async (...work: Promise<void>[]) => {
      const outcomes = (await Promise.allSettled(work)).map(({ status }) => status);
      return { outcomes, heldS: deck.heldS };
    };
    return {
      loads: await settle(deck.load(bufferOf(first)), deck.load(bufferOf(second))),
      unload: await settle(deck.load(bufferOf(first)), deck.unload()),
    };
  },

  /** Why a deck refuses a track of another sample rate, or null if it takes it. */
  async loadAtRate(sampleRate: number): Promise<string | null> {
    const deck = await StretchDeck.create(offline(1), deckFailed);
    return deck.load(new AudioBuffer({ length: sampleRate, sampleRate })).then(
      () => null,
      (error: Error) => error.message,
    );
  },

  /** The master rack alone, with the pad used once. */
  async rack({ source, gain = 1, durationS, pad, beats = [] }: RackOptions): Promise<Samples[]> {
    const ctx = offline(durationS);
    await loadWorklets(ctx);
    const rack = new MasterRack(ctx);
    rack.output.connect(ctx.destination);
    const level = new GainNode(ctx, { gain });
    level.connect(rack.input);
    play(ctx, source, level);
    for (const beat of beats) rack.pad.setBeat(...beat);
    if (pad) {
      during(ctx, pad.atS, () => rack.pad.move(pad.x, pad.y, ctx.currentTime));
      during(ctx, pad.releaseAtS, () => rack.pad.release(ctx.currentTime, pad.neutralAtS));
    }
    return render(ctx);
  },

  /**
   * What the interface hears of a tone on each deck after half a second, while the pad is held. Or while Build is
   * held: then the tones are 60 dB quieter from 0.4 s on, and it repeats the loud ones. Or while our own band plays a
   * tone of 1 kHz and both decks are silent.
   */
  async ears(tonesHz: { A: number; B: number }, held: { x: number; y: number } | 'build' | 'band') {
    const ctx = offline(1);
    await loadWorklets(ctx);
    const rack = new MasterRack(ctx);
    rack.output.connect(ctx.destination);
    // Stereo as from a real deck, and quiet enough for the limiter to leave both tones alone.
    const deck = (gain = held === 'band' ? 0 : 0.5) =>
      new GainNode(ctx, { gain, channelCount: 2, channelCountMode: 'explicit' });
    const decks = { A: deck(), B: deck(), band: deck(held === 'band' ? 0.5 : 0) };
    play(ctx, { toneHz: 1000, durationS: 1 }, decks.band);
    decks.band.connect(rack.input);
    for (const id of ['A', 'B'] as const) {
      decks[id].connect(rack.input);
      play(ctx, { toneHz: tonesHz[id], durationS: 1 }, decks[id]);
      if (held === 'build') decks[id].gain.setValueAtTime(0.0005, 0.4);
    }
    const ears = new Ears(ctx, decks, rack.output);
    if (held === 'build') {
      const beatTimesS = [0.15, 0.4, 0.65, 0.9];
      rack.build.start({ startS: 0.15, endS: 0.9, beatTimesS, lanes: { roll: [[0, 1, 'step']] } });
    } else if (held !== 'band')
      during(ctx, 0.1, () => rack.pad.move(held.x, held.y, ctx.currentTime));
    let heard = { A: [] as number[], B: [] as number[] };
    during(ctx, 0.5, () => {
      heard = { A: [...ears.hear('A')], B: [...ears.hear('B')] };
    });
    await render(ctx);
    return heard;
  },

  /** Makes the sounds of our own band ahead, and says how long the page waited for it at most, in milliseconds. */
  async prepareBand() {
    const drummer = new Drummer(offline(1));
    const startedMs = performance.now();
    let [longestMs, lastMs, isDone] = [0, startedMs, false];
    void drummer.prepare().then(() => (isDone = true));
    while (!isDone) {
      await new Promise((next) => setTimeout(next));
      longestMs = Math.max(longestMs, performance.now() - lastMs);
      lastMs = performance.now();
    }
    return { longestMs, tookMs: lastMs - startedMs };
  },

  async isolator(source: Source, bands: { low: number; mid: number; high: number }) {
    const ctx = offline(1);
    const isolator = createIsolator(ctx);
    isolator.low.value = bands.low;
    isolator.mid.value = bands.mid;
    isolator.high.value = bands.high;
    isolator.output.connect(ctx.destination);
    play(ctx, source, isolator.input);
    return render(ctx);
  },

  /** A whole set, offline. The sound arrives as the download `name`. */
  async set(name: string, options: SetOptions): Promise<SetReport> {
    const { channels, report } = await renderSet(options);
    download(name, channels);
    return report;
  },

  /** The same with real files: the first minutes of the set that this manifest makes. */
  async manifest(
    name: string,
    manifestUrl: string,
    { minutes, ...options }: { minutes: number } & Omit<SetOptions, 'tracks' | 'durationS'>,
  ): Promise<SetReport> {
    const base = new URL(manifestUrl, location.href);
    const manifest = (await (await fetch(base)).json()) as Manifest;
    const tracks = manifest.tracks.map(({ id, title, analysis, file }) => ({
      ...{ id, title, analysis },
      url: new URL(file, base).href,
    }));
    return harness.set(name, { ...options, tracks, durationS: minutes * 60 });
  },

  /** An evening of the live Remixer, offline. The sound arrives as the download `name`. */
  async jam(name: string, options: JamOptions): Promise<JamReport> {
    const { channels, report } = await renderJam(options);
    download(name, channels);
    return report;
  },

  /** A set in real time, started by the next click on Start. */
  live: (options: LiveOptions) => liveSet(options),
};

declare global {
  var harness: Harness;
}
export type Harness = typeof harness;
globalThis.harness = harness;
