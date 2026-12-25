// A kit whose recordings are short ticks, each exactly where the table says that its beat is. What is heard of them shows
// what the player does with a recording, without the recording itself in the way.
import { encodeWav } from '../../../shared/wav.ts';
import { KIT_FILES } from '../../../src/core/kit-files.ts';
import type { Kits } from '../../../src/core/ports.ts';

const RATE = 48_000;
/** High enough for a sharp edge, and clear of the crossovers of a strip. */
const TICK_HZ = 6000;
const TICK_S = 0.004;

/** `isEndless` fills every recording with a steady tone from there on, to hear how it ends. */
export function markedKits(isEndless = false): Kits {
  return {
    read: async (file) => {
      const kit = Object.values(KIT_FILES).find((other) => other.file === file)!;
      const takes = Object.values(kit.sounds).flatMap((sound) => sound.takes);
      const endS = Math.max(...takes.map(({ fromS, lengthS }) => fromS + lengthS));
      const tape = new Float32Array(Math.ceil(endS * RATE));
      for (const { fromS, attackS, lengthS, gain } of takes) {
        const tickS = isEndless ? lengthS - attackS : TICK_S;
        for (let i = 0; i < tickS * RATE; i++) {
          const fade = isEndless ? 1 : 1 - i / (TICK_S * RATE);
          // As loud as the gain of its stroke says.
          const at = Math.round((fromS + attackS) * RATE) + i;
          tape[at] = (fade * Math.cos((2 * Math.PI * TICK_HZ * i) / RATE)) / gain;
        }
      }
      return encodeWav([tape, tape], RATE).buffer;
    },
  };
}
