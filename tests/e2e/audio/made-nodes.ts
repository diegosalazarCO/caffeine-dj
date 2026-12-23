// Catches every deck the engine makes, so that a test can listen to one before its strip, ask it
// something or break it. The app itself keeps them private.
import type { StretchNode } from '../../../src/audio/vendor/signalsmith-stretch.mjs';

const made: AudioWorkletNode[] = [];

globalThis.AudioWorkletNode = class extends AudioWorkletNode {
  constructor(context: BaseAudioContext, name: string, options?: AudioWorkletNodeOptions) {
    super(context, name, options);
    if (name === 'signalsmith-stretch') made.push(this);
  }
};

/** In the order in which they were made: deck A, then deck B, then replacements. */
export function decksMade(): StretchNode[] {
  // A node gets its methods once its processor has answered.
  return made.filter((node): node is StretchNode => 'latency' in node);
}
