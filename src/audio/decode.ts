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
