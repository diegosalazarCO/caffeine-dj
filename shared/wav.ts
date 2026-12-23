const HEADER_BYTES = 44;

/** Encodes channels of samples between -1 and 1 as a 32-bit float WAV file. Also runs in a browser. */
export function encodeWav(
  channels: readonly Float32Array[],
  sampleRate: number,
): Uint8Array<ArrayBuffer> {
  const frames = channels[0]?.length ?? 0;
  const frameBytes = channels.length * 4;
  const file = new ArrayBuffer(HEADER_BYTES + frames * frameBytes);
  const header = new DataView(file);
  const text = (at: number, letters: string) =>
    [...letters].forEach((letter, i) => header.setUint8(at + i, letter.charCodeAt(0)));

  text(0, 'RIFF');
  header.setUint32(4, file.byteLength - 8, true);
  text(8, 'WAVEfmt ');
  header.setUint32(16, 16, true); // size of the format block
  header.setUint16(20, 3, true); // 3 = float samples
  header.setUint16(22, channels.length, true);
  header.setUint32(24, sampleRate, true);
  header.setUint32(28, sampleRate * frameBytes, true);
  header.setUint16(32, frameBytes, true);
  header.setUint16(34, 32, true);
  text(36, 'data');
  header.setUint32(40, frames * frameBytes, true);

  // Every computer and phone this runs on stores numbers the way WAV does, low byte first.
  const samples = new Float32Array(file, HEADER_BYTES);
  for (const [c, channel] of channels.entries())
    for (let i = 0; i < frames; i++) samples[i * channels.length + c] = channel[i]!;
  return new Uint8Array(file);
}

/** Reads back what `encodeWav` wrote. */
export function decodeWav(file: Uint8Array): Float32Array<ArrayBuffer>[] {
  const count = new DataView(file.buffer, file.byteOffset).getUint16(22, true);
  const samples = new Float32Array(new Uint8Array(file.subarray(HEADER_BYTES)).buffer);
  return Array.from({ length: count }, (_, c) => {
    const channel = new Float32Array(samples.length / count);
    for (let i = 0; i < channel.length; i++) channel[i] = samples[i * count + c]!;
    return channel;
  });
}
