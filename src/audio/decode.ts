import { ANALYSIS_RATE } from '../core/analysis.ts';
import type { MonoAudio } from '../core/ports.ts';

/** Ten minutes of decoded stereo is already 230 MB. */
const MAX_TRACK_S = 600;

/** Rejects with a message the listener can read. `file` cannot be used again afterwards. */
export async function decode(ctx: BaseAudioContext, file: ArrayBuffer): Promise<AudioBuffer> {
  const track = await ctx.decodeAudioData(file).catch(() => {
    throw new Error('This file will not play');
  });
  if (track.duration > MAX_TRACK_S) throw new Error('Longer than 10 minutes');
  return track;
}

/** The small copy that the beat analyser works on. */
export async function monoCopy(track: AudioBuffer): Promise<MonoAudio> {
  const frames = Math.ceil(track.duration * ANALYSIS_RATE);
  const ctx = new OfflineAudioContext(1, frames, ANALYSIS_RATE);
  const player = new AudioBufferSourceNode(ctx, { buffer: track });
  player.connect(ctx.destination);
  player.start();
  const copy = await ctx.startRendering();
  return { samples: copy.getChannelData(0), sampleRate: ANALYSIS_RATE };
}
