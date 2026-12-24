// The same session and mixer in real time, on the speakers of this machine and into a recorder.
import type { SoundCommand } from '../../../src/core/conductor/state.ts';
import { decksMade } from './made-nodes.ts';
import { openSession, RATE, read, type SetOptions, type SetTrack } from './set.ts';

export interface LiveOptions extends Pick<SetOptions, 'tracks' | 'maxSoloBars' | 'preset'> {
  readonly durationS: number;
  /** Asks for the mix after this long, instead of waiting for it. */
  readonly mixNextAtS?: number;
  /** Pauses after this long, for half a second of real time. */
  readonly pauseAtS?: number;
  /** Refuses to start before the second tap, which comes this long after the first. */
  readonly refusedForS?: number;
  /** Breaks the deck that plays after this long. */
  readonly breakAtS?: number;
}

export interface LiveReport {
  /** Both ears, from 0.1 s before the first track starts. */
  readonly channels: Float32Array<ArrayBuffer>[];
  readonly commands: readonly SoundCommand[];
  /** Milliseconds from the click to the first sound. */
  readonly startedMs: number;
  /** The recording starts at this time on the audio clock. */
  readonly zeroS: number;
}

export async function liveSet(options: LiveOptions): Promise<LiveReport> {
  const { durationS, mixNextAtS, pauseAtS, breakAtS, refusedForS } = options;
  const ctx = new AudioContext({ sampleRate: RATE });
  // Playwright's `evaluate` counts as a tap, so the sound is already unlocked and would run by itself.
  await ctx.suspend();
  const recorder = await createRecorder(ctx);
  // Whatever goes to the speakers passes here first, and into the recorder too.
  const tap = new GainNode(ctx);
  tap.connect(ctx.destination);
  tap.connect(recorder.node);
  Object.defineProperty(ctx, 'destination', { value: tap });

  let refuses = refusedForS !== undefined;
  const playback = {
    start: async () => (refuses ? undefined : ctx.resume()),
    pause: () => ctx.suspend(),
  };
  const { session, mixer } = await openSession(ctx, playback, {
    ...options,
    tracks: await Promise.all(options.tracks.map(playedInAdvance)),
  });
  const clicked = new Promise((resolve) =>
    document.addEventListener('click', resolve, { once: true }),
  );
  document.body.dataset.ready = '';
  await clicked;
  const clickedAt = performance.now();
  session.start();
  const timer = setInterval(() => session.tick(), 100);
  if (refusedForS !== undefined)
    setTimeout(() => {
      refuses = false;
      void session.setPaused(false);
    }, refusedForS * 1000);
  const until = async (done: () => boolean) => {
    while (!done()) await new Promise((resolve) => setTimeout(resolve, 10));
  };

  await until(() => mixer.commands.length > 0);
  const [first] = mixer.commands;
  if (first?.type !== 'play') throw new Error('The set did not start with a track');
  const zeroS = first.start.segments[0]!.atS - 0.1;
  const startedMs = performance.now() - clickedAt + 1000 * (zeroS + 0.1 - ctx.currentTime);
  const at = (afterS: number | undefined, act: () => unknown) =>
    afterS === undefined ? null : until(() => ctx.currentTime >= zeroS + afterS).then(act);
  await Promise.all([
    at(mixNextAtS, () => session.mixNext()),
    at(pauseAtS, async () => {
      await session.setPaused(true);
      await new Promise((resolve) => setTimeout(resolve, 500));
      await session.setPaused(false);
    }),
    at(breakAtS, breakPlayer),
    at(durationS, () => clearInterval(timer)),
  ]);
  const channels = recorder.take(zeroS, durationS);
  await ctx.close();
  return { channels, commands: mixer.commands, startedMs, zeroS };
}

/** Making the music takes a second of the main thread, which a download does not. */
async function playedInAdvance(track: SetTrack): Promise<SetTrack> {
  const { music: _, ...rest } = track;
  return { ...rest, url: URL.createObjectURL(new Blob([await read(track)])) };
}

/** Gives deck A something that is no sound, which makes its processor throw: silence for good. */
async function breakPlayer(): Promise<void> {
  const [deck] = decksMade();
  await deck!.dropBuffers();
  void deck!.addBuffers([{ length: 1e12 } as Float32Array], []);
}

/** Keeps every block that reaches it, with its place on the audio clock. */
export async function createRecorder(ctx: AudioContext) {
  const code = `registerProcessor('recorder', class extends AudioWorkletProcessor {
    process([input]) {
      if (input.length) this.port.postMessage({ frame: currentFrame, channels: input });
      return true;
    }
  });`;
  const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  await ctx.audioWorklet.addModule(url);
  const node = new AudioWorkletNode(ctx, 'recorder', { numberOfOutputs: 0 });
  type Block = { frame: number; channels: Float32Array<ArrayBuffer>[] };
  const blocks: Block[] = [];
  node.port.onmessage = ({ data }: MessageEvent<Block>) => void blocks.push(data);
  return {
    node,
    take(fromS: number, durationS: number): Float32Array<ArrayBuffer>[] {
      const first = Math.round(fromS * RATE);
      const frames = Math.round(durationS * RATE);
      const taken = [new Float32Array(frames), new Float32Array(frames)];
      for (const { frame, channels } of blocks) {
        const at = frame - first;
        if (at < 0 || at + 128 > frames) continue;
        channels.forEach((samples, c) => taken[c]!.set(samples, at));
        if (channels.length === 1) taken[1]!.set(channels[0]!, at);
      }
      return taken;
    },
  };
}
