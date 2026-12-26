// Plays made-up loops through the real engine and measures them. What is too long to leave the page is measured here.
import { encodeWav } from '../../../shared/wav.ts';
import { loadWorklets } from '../../../src/audio/engine.ts';
import type { LoopRig } from '../../../src/audio/loop-rig.ts';
import { WebMixer } from '../../../src/audio/web-mixer.ts';
import type { SoundCommand } from '../../../src/core/conductor/state.ts';
import { ROOMS, SAMPLE_RATE, type Sound } from '../../../src/core/jam/loops.ts';
import type { PlayerReport } from '../../../src/core/jam/ports.ts';
import type { Score } from '../../../src/core/jam/score.ts';
import { seededRandom } from '../../../src/core/lib/random.ts';
import { smoothStep } from '../../../src/core/lib/share.ts';
import { createRecorder } from './live.ts';

type Samples = Float32Array<ArrayBuffer>;

/** What a made-up sound consists of. Its first beat is frame 0. */
export type Made =
  /** One endless note, moved to the nearest one that closes the loop. */
  | { readonly kind: 'tone'; readonly hz: number }
  /** Whole multiples of 1/1024, so that any sum of a few of them is exact. */
  | { readonly kind: 'noise'; readonly seed: number }
  /** A single sample of 1 on each beat and nothing else. */
  | { readonly kind: 'ticks' }
  /** A drum of so many Hz on each beat. */
  | { readonly kind: 'drum'; readonly hz: number; readonly everyBeats: number }
  /** Several at once, each as loud as it says. */
  | { readonly kind: 'sum'; readonly parts: readonly (readonly [gain: number, made: Made])[] };

export interface MadeSound extends Sound {
  readonly made: Made;
  readonly gain: number;
  /** An encoded file instead of the made one. */
  readonly file?: string;
}

/** Something that happens while the music plays. */
export type Act = { readonly atS: number } & (
  | { readonly type: 'play'; readonly score: Score }
  | { readonly type: 'load' | 'drop'; readonly ids: readonly string[] }
  | { readonly type: 'leave'; readonly atFrame: number }
  | { readonly type: 'pad'; readonly x: number; readonly y: number }
  | { readonly type: 'run'; readonly command: SoundCommand }
);

export interface LoopsOptions {
  readonly durationS: number;
  readonly sounds: readonly MadeSound[];
  /** The sounds that are loaded before the start. All of them, unless this says otherwise. */
  readonly ready?: readonly string[];
  readonly acts: readonly Act[];
}

export interface LoopsReport {
  /** Left and right as they go into the strip. */
  readonly bare: Samples[];
  /** Left and right as they leave the rack. */
  readonly heard: Samples[];
  /** After each act. */
  readonly reports: readonly (PlayerReport & { readonly atS: number })[];
  /** When each `leave` had ended. */
  readonly leftAtS: readonly number[];
  /** The power that the interface hears of either deck, four times a second. */
  readonly ears: readonly number[];
}

const BLOCK_FRAMES = 128;
/** Silence outside the pickup and the ending of a voice, as in the real files. */
const SILENT_FRAMES = 4800;
/** A singer does not begin at once. */
const BREATH_FRAMES = 2400;
/** 30 ms, as in `edges()` of the tool that cuts the loops. */
const CUT_FRAMES = 1440;
const DRUM_S = 0.25;

/** The whole file: lead, beats and tail. */
export function samplesOf(sound: MadeSound): Samples[] {
  const { room, beats, lead, tail, channels, once, gain } = sound;
  const frames = beats * ROOMS[room].beatFrames;
  const body = bodyOf(sound.made, frames, ROOMS[room].beatFrames);
  const side = Float32Array.from({ length: lead + frames + tail }, (_, i) => {
    const x = gain * body((((i - lead) % frames) + frames) % frames);
    if (!once) return x;
    // Between the pickup or the ending and the silence around it.
    const inside = Math.min(i, lead + frames + tail - 1 - i) - SILENT_FRAMES;
    const isBody = i >= lead && i < lead + frames;
    // Without an ending the Mac fades the last beat, or the file itself would click. In steps, so that sums of noise stay exact.
    const left = lead + frames - 1 - i;
    if (tail === SILENT_FRAMES && isBody && left < CUT_FRAMES)
      return (x * Math.floor((4096 * left) / CUT_FRAMES)) / 4096;
    return isBody ? x : x * smoothStep(0, BREATH_FRAMES, inside);
  });
  return Array.from({ length: channels }, () => side);
}

function bodyOf(made: Made, frames: number, beatFrames: number): (frame: number) => number {
  switch (made.kind) {
    case 'tone': {
      const periods = Math.round((made.hz * frames) / SAMPLE_RATE);
      return (frame) => Math.sin((2 * Math.PI * periods * frame) / frames);
    }
    case 'noise': {
      const random = seededRandom(made.seed);
      const noise = Float32Array.from({ length: frames }, () => Math.round(random() * 256 - 128));
      return (frame) => noise[frame]! / 1024;
    }
    case 'ticks':
      return (frame) => (frame % beatFrames === 0 ? 1 : 0);
    case 'drum':
      return (frame) => {
        const age = (frame % (made.everyBeats * beatFrames)) / SAMPLE_RATE;
        const fade = Math.min(1, age / 0.001, Math.max(0, DRUM_S - age) / 0.05);
        return fade * Math.exp(-age * 14) * Math.sin(2 * Math.PI * made.hz * age);
      };
    case 'sum': {
      const parts = made.parts.map(
        ([gain, part]) => [gain, bodyOf(part, frames, beatFrames)] as const,
      );
      return (frame) => parts.reduce((sum, [gain, body]) => sum + gain * body(frame), 0);
    }
  }
}

export function fileOf(sound: MadeSound): ArrayBuffer {
  if (!sound.file) return encodeWav(samplesOf(sound), SAMPLE_RATE).buffer;
  return Uint8Array.from(atob(sound.file), (letter) => letter.charCodeAt(0)).buffer;
}

const silent = { start: async () => {}, pause: async () => {} };

/** A mixer on a context of its own, and a way to hear the loops before the strip, as channels 3 and 4. */
export async function openRig(ctx: BaseAudioContext) {
  await loadWorklets(ctx);
  const mixer = new WebMixer(ctx, silent);
  const rig = mixer.loops as LoopRig;
  const bare = new ChannelSplitterNode(ctx, { numberOfOutputs: 2 });
  const sides = new ChannelMergerNode(ctx, { numberOfInputs: 4 });
  bare.connect(sides, 0, 2);
  bare.connect(sides, 1, 3);
  const tapped = new Set<AudioNode>();
  /** Each evening has its own strip, so this is called after each act. */
  const tap = () => {
    const input = rig['evening']?.strip.input;
    if (!input || tapped.has(input)) return;
    tapped.add(input);
    input.connect(bare);
  };
  return { mixer, rig, tap, bareSides: sides };
}

export async function renderLoops(options: LoopsOptions): Promise<LoopsReport> {
  const { durationS, sounds, ready = sounds.map(({ id }) => id), acts } = options;
  const ctx = new OfflineAudioContext(4, Math.round(durationS * SAMPLE_RATE), SAMPLE_RATE);
  const { mixer, rig, tap, bareSides } = await openRig(ctx);
  bareSides.connect(ctx.destination);
  const load = (ids: readonly string[]) =>
    Promise.all(
      ids.map((id) => {
        const sound = sounds.find((one) => one.id === id)!;
        return rig.load(sound, fileOf(sound));
      }),
    );
  await load(ready);

  const [reports, leftAtS, ears]: [LoopsReport['reports'][number][], number[], number[]] = [
    [],
    [],
    [],
  ];
  const obey = async (act: Act) => {
    if (act.type === 'play') rig.play(act.score);
    if (act.type === 'load') await load(act.ids);
    if (act.type === 'drop') act.ids.forEach((id) => rig.drop(id));
    if (act.type === 'pad') mixer.movePad(act.x, act.y);
    if (act.type === 'run') mixer.run(act.command);
    if (act.type === 'leave')
      void rig.leave(act.atFrame).then(() => void leftAtS.push(ctx.currentTime));
    tap();
    reports.push({ atS: act.atS, ...rig.report });
  };
  // A render can stop only once at each block, so whatever falls into the same one happens together.
  const blockOf = (atS: number) => Math.ceil((atS * SAMPLE_RATE) / BLOCK_FRAMES - 1e-6);
  const looks = Array.from({ length: Math.ceil(durationS * 4) }, (_, i) => blockOf(i / 4));
  for (const block of new Set([...looks, ...acts.map(({ atS }) => blockOf(atS))]))
    void ctx.suspend((block * BLOCK_FRAMES) / SAMPLE_RATE).then(async () => {
      for (const act of acts) if (blockOf(act.atS) === block) await obey(act);
      if (looks.includes(block))
        ears.push([...(mixer.hear('A') ?? [])].reduce((sum, power) => sum + power, 0));
      await ctx.resume();
    });
  const buffer = await ctx.startRendering();
  // The end of a `leave` arrives like any other event.
  await new Promise((resolve) => setTimeout(resolve, 50));
  const [left, right, bareLeft, bareRight] = [0, 1, 2, 3].map((c) => buffer.getChannelData(c));
  return { bare: [bareLeft!, bareRight!], heard: [left!, right!], reports, leftAtS, ears };
}

/** How far the loops of the first score are from the plain sum of what is in their files, once they all play. */
async function distanceFromSum(options: LoopsOptions, fromFrame: number) {
  const { bare } = await renderLoops(options);
  const bodies = options.sounds.map((sound) => {
    const frames = sound.beats * ROOMS[sound.room].beatFrames;
    const body = (side: Samples) => side.slice(sound.lead, sound.lead + frames);
    const sides = samplesOf(sound).map(body);
    return [sides[0]!, sides.at(-1)!];
  });
  let [worst, peak] = [0, 0];
  for (const [side, samples] of bare.entries())
    for (let i = fromFrame; i < samples.length; i++) {
      let sum = 0;
      for (const body of bodies) sum += body[side]![(i - fromFrame) % body[side]!.length]!;
      worst = Math.max(worst, Math.abs(samples[i]! - sum));
      peak = Math.max(peak, Math.abs(sum));
    }
  return { worst, peak };
}

/** The frames in which a tick goes into the strip, and how different the two sides are, there and after the rack. */
async function ticksIn(options: LoopsOptions) {
  const { bare, heard } = await renderLoops(options);
  const apart = ([left, right]: readonly Samples[]) =>
    left!.reduce((most, x, i) => Math.max(most, Math.abs(x - right![i]!)), 0);
  const frames = [...bare[0]!.entries()].filter(([, x]) => x > 0.5).map(([frame]) => frame);
  return { frames, apart: { bare: apart(bare), heard: apart(heard) } };
}

/** Why the rig does not take a file, or null when it does, and how much it holds afterwards. */
async function refusal(sound: MadeSound, frames?: number) {
  const ctx = new OfflineAudioContext(2, SAMPLE_RATE, SAMPLE_RATE);
  const { rig } = await openRig(ctx);
  const sides = samplesOf(sound).map((side) => side.slice(0, frames));
  const file = sound.file ? fileOf(sound) : encodeWav(sides, SAMPLE_RATE).buffer;
  const why = await rig.load(sound, file).then(
    () => null,
    (error: Error) => error.message,
  );
  return { why, bytes: rig.report.bytes, fileBytes: file.byteLength };
}

/** How many frames a decoder makes of a file, and how much too early the first beat in it is. */
async function decoded(sound: MadeSound) {
  const ctx = new OfflineAudioContext(1, 1, SAMPLE_RATE);
  const buffer = await ctx.decodeAudioData(fileOf(sound));
  const loudest = (side: Float32Array) => {
    const around = side.subarray(sound.lead - 2000, sound.lead + 2000);
    return around.reduce((best, x, i) => (Math.abs(x) > Math.abs(around[best]!) ? i : best), 0);
  };
  const early = loudest(samplesOf(sound)[0]!) - loudest(buffer.getChannelData(0));
  return { frames: buffer.length, channels: buffer.numberOfChannels, early };
}

/** What a phone has to calculate. */
export type Load =
  /** Both decks and the rack, as they always are. */
  | 'nothing'
  /** The same after an evening with loops. */
  | 'nothing again'
  | 'loops'
  | 'one song'
  /** Each at another speed, as in a mix. */
  | 'two songs';

/** How long it takes to render so many seconds, in milliseconds. */
async function renderMs(load: Load, sounds: readonly MadeSound[], score: Score, durationS: number) {
  const ctx = new OfflineAudioContext(2, durationS * SAMPLE_RATE, SAMPLE_RATE);
  const { mixer, rig } = await openRig(ctx);
  await mixer.resume();
  await mixer['building'];
  if (load === 'loops' || load === 'nothing again')
    await Promise.all(sounds.map((sound) => rig.load(sound, fileOf(sound))));
  if (load === 'loops') rig.play(score);
  let waitedMs = 0;
  const songs = { 'one song': 1, 'two songs': 2 }[load as string] ?? 0;
  if (songs) {
    const long = { ...sounds[0]!, channels: 2 as const, beats: Math.ceil(durationS / 0.4) };
    const decks = (
      [
        ['A', 1.02],
        ['B', 0.98],
      ] as const
    ).slice(0, songs);
    const loads = decks.map(([deck]) => mixer.load(deck, fileOf(long)));
    // A deck wants to rest before it plays, and reads its messages only while the render stands still.
    void ctx.suspend(0.5).then(async () => {
      const stoppedMs = performance.now();
      await Promise.all(loads);
      for (const [deck, rate] of decks) {
        const segments = [{ atS: 1, sourceS: 0, rate }];
        mixer.run({ type: 'play', start: { deck, trimDb: -6, bpm: 139, segments } });
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
      waitedMs = performance.now() - stoppedMs;
      await ctx.resume();
    });
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  const startedMs = performance.now();
  const buffer = await ctx.startRendering();
  const tookMs = performance.now() - startedMs - waitedMs;
  const end = buffer.getChannelData(0).subarray(-SAMPLE_RATE);
  return { tookMs, isHeard: end.some((x) => Math.abs(x) > 0.01) };
}

/** Something that happens at a time after the first beat. */
export interface LiveLoops extends Omit<LoopsOptions, 'ready'> {
  /** Pauses then, for half a second of real time. */
  readonly pauseAtS: number;
}

/**
 * The same in real time, from the next click on Start. Frames in the scores count from the first beat, which is frame 0.
 * Gives back what goes into the strip on the left, and what leaves the rack there, from the first beat on.
 */
async function live({ durationS, sounds, acts, pauseAtS }: LiveLoops) {
  const ctx = new AudioContext({ sampleRate: SAMPLE_RATE });
  await ctx.suspend();
  const recorder = await createRecorder(ctx);
  const sides = new ChannelMergerNode(ctx, { numberOfInputs: 2 });
  const out = new GainNode(ctx);
  out.connect(ctx.destination);
  sides.connect(recorder.node);
  Object.defineProperty(ctx, 'destination', { value: out });
  const heard = new ChannelSplitterNode(ctx, { numberOfOutputs: 2 });
  out.connect(heard).connect(sides, 0, 1);
  const mixer = new WebMixer(ctx, { start: () => ctx.resume(), pause: () => ctx.suspend() });
  const rig = mixer.loops as LoopRig;
  const clicked = new Promise((resolve) =>
    document.addEventListener('click', resolve, { once: true }),
  );
  document.body.dataset.ready = '';
  await clicked;
  await mixer.resume();
  await Promise.all(sounds.map((sound) => rig.load(sound, fileOf(sound))));
  const bare = new ChannelSplitterNode(ctx, { numberOfOutputs: 2 });
  rig['restingStrips'][0]!.input.connect(bare).connect(sides, 0, 0);

  const zeroFrame = rig.nowFrame() + 200 * BLOCK_FRAMES;
  const until = async (atS: number) => {
    while (rig.nowFrame() < zeroFrame + atS * SAMPLE_RATE)
      await new Promise((resolve) => setTimeout(resolve, 5));
  };
  const moved = (score: Score): Score => ({
    ...score,
    tempo: score.tempo.map((stretch) => ({ ...stretch, frame: stretch.frame + zeroFrame })),
  });
  const pause = async () => {
    await until(pauseAtS);
    await mixer.pause();
    const stoodAt = rig.nowFrame();
    await new Promise((resolve) => setTimeout(resolve, 500));
    const movedFrames = rig.nowFrame() - stoodAt;
    await mixer.resume();
    return movedFrames;
  };
  const obey = async (act: Act) => {
    await until(act.atS);
    if (act.type === 'play') rig.play(moved(act.score));
  };
  const [movedFrames] = await Promise.all([pause(), ...acts.map(obey), until(durationS)]);
  const channels = recorder.take(zeroFrame / SAMPLE_RATE, durationS);
  const { report } = rig;
  await ctx.close();
  return { channels, report, movedFrames };
}

const loops = {
  ...{ samplesOf, renderLoops, distanceFromSum, ticksIn, refusal, decoded, renderMs, live },
};

declare global {
  var loops: Loops;
}
export type Loops = typeof loops;
globalThis.loops = loops;
