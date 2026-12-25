import type { AnyPiece } from '../core/ports.ts';

/** Shorter pieces cost more requests, longer ones let the others hear it later. */
const PIECE_MS = 500;
const BITS_PER_SECOND = 256_000;
/** Safari records MP4 and the others WebM. A program can read both while they are still growing. */
const TYPES = ['audio/webm;codecs=opus', 'audio/mp4'];

/** Records what a node plays, whatever the volume of the device is. Returns how to stop it. */
export function recordNode(node: AudioNode, onPiece: AnyPiece): () => void {
  const tap = new MediaStreamAudioDestinationNode(node.context as AudioContext);
  const mimeType = TYPES.find((type) => MediaRecorder.isTypeSupported(type));
  const recorder = new MediaRecorder(tap.stream, {
    ...(mimeType && { mimeType }),
    audioBitsPerSecond: BITS_PER_SECOND,
  });
  // One after another: a small piece could otherwise overtake a large one.
  let line = Promise.resolve();
  recorder.ondataavailable = ({ data }) => {
    if (data.size) line = line.then(async () => onPiece(await data.arrayBuffer()));
  };
  recorder.start(PIECE_MS);
  node.connect(tap);
  return () => {
    recorder.ondataavailable = null;
    node.disconnect(tap);
    recorder.stop();
  };
}
