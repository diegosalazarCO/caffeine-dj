import type { SoundCommand } from '../../../src/core/conductor/state.ts';
import { sourceAt, timeOfBeat, type Deck, type DeckId } from '../../../src/core/deck.ts';
import { LookaheadLimiter, MASTER_LIMITER } from '../../../src/core/dsp/limiter.ts';
import type { Genre } from '../../../src/core/genre.ts';
import { gainToDb } from '../../../src/core/lib/decibels.ts';
import { peakOf } from '../../../src/core/lib/signal.ts';
import type { Plan } from '../../../src/core/plan.ts';
import type { TrackAnalysis } from '../../../src/core/track.ts';

const RATE = 48_000;

/** The tests take it from here, with the rest of what they measure. */
export { peakOf };

/** Every genre that has a part in this. */
export const genresIn = ({ drums }: Plan): Genre[] => [
  ...new Set(drums?.hits.map(({ kit }) => kit)),
];

export const difference = (a: Float32Array, b: Float32Array) => a.map((x, i) => x - b[i]!);

export function rms(samples: Float32Array): number {
  return Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
}

/** The biggest step from one sample to the next. A click is a big one. */
export function largestJump(samples: Float32Array): number {
  let largest = 0;
  for (let i = 1; i < samples.length; i++)
    largest = Math.max(largest, Math.abs(samples[i]! - samples[i - 1]!));
  return largest;
}

/**
 * How strong the highest treble is in every 5 ms. A click has treble and a steady note has none: on a
 * drone at half volume a step from one sample to the next measures about 0.1, and the attack of a kick
 * drum 0.0017.
 */
export function treblePeaks(samples: Float32Array, stepS = 0.005): number[] {
  let treble = samples;
  for (let pass = 0; pass < 4; pass++) {
    const before = treble;
    treble = before.subarray(1).map((x, i) => (x - before[i]!) / 2);
  }
  const step = Math.round(stepS * RATE);
  return Array.from({ length: Math.floor(treble.length / step) }, (_, i) =>
    peakOf([treble.subarray(i * step, (i + 1) * step)]),
  );
}

export interface Attack {
  readonly atS: number;
  /** On the scale of `treblePeaks`. */
  readonly peak: number;
}

/** The strongest attack between two moments, to the half millisecond. */
export function attackIn(samples: Float32Array, fromS: number, toS: number): Attack {
  const first = Math.round(fromS * RATE);
  const peaks = treblePeaks(samples.subarray(first, Math.round(toS * RATE)), 0.0005);
  const peak = Math.max(...peaks);
  return { atS: first / RATE + peaks.indexOf(peak) * 0.0005, peak };
}

/** Every attack at least as strong as `least`, no closer together than a fast roll. */
export function attacksIn(
  samples: Float32Array,
  fromS: number,
  toS: number,
  least: number,
): Attack[] {
  const attacks: Attack[] = [];
  const peaks = treblePeaks(
    samples.subarray(Math.round(fromS * RATE), Math.round(toS * RATE)),
    0.0005,
  );
  for (const [i, peak] of peaks.entries()) {
    if (peak < least) continue;
    const atS = fromS + i * 0.0005;
    const last = attacks.at(-1);
    if (last && atS - last.atS < 0.03) {
      if (peak > last.peak) attacks[attacks.length - 1] = { atS, peak };
    } else attacks.push({ atS, peak });
  }
  return attacks;
}

/** A kick of the track at `trackS`, due at `heardS` from a deck that runs at `rate`. */
export interface Kick {
  readonly heardS: number;
  readonly trackS: number;
  readonly rate: number;
}

/**
 * How late each kick is heard, in milliseconds. It compares the centre of the kick's energy with the
 * one in the track. Stretching bends a kick's waveform and softens its first milliseconds, so matching
 * the waveform or looking for the attack can find errors of 5 to 15 ms that are not there.
 */
export function kickErrorsMs(
  heard: Float32Array,
  track: Float32Array,
  kicks: readonly Kick[],
): number[] {
  return kicks.map(
    ({ heardS, trackS, rate }) =>
      1000 * (kickCentre(heard, heardS, rate) - kickCentre(track, trackS, 1) / rate),
  );
}

/** Seconds from `atS` to the centre of the kick's energy. At a higher rate the whole kick is shorter. */
function kickCentre(samples: Float32Array, atS: number, rate: number): number {
  let energy = 0;
  let moment = 0;
  // Most of a kick and nothing else: at 150 BPM the bass comes in after 0.2 s.
  const last = (atS + 0.17 / rate) * RATE;
  for (let i = Math.round((atS - 0.02 / rate) * RATE); i < last; i++) {
    const power = samples[i]! ** 2;
    energy += power;
    moment += power * (i / RATE - atS);
  }
  return moment / energy;
}

export function meanAndWorst(errors: readonly number[]): { mean: number; worst: number } {
  return {
    mean: errors.reduce((sum, x) => sum + x, 0) / errors.length,
    worst: errors.reduce((worst, x) => (Math.abs(x) > Math.abs(worst) ? x : worst), 0),
  };
}

/** Strength of one frequency, as the amplitude of a sine wave. */
export function toneLevel(samples: Float32Array, hz: number): number {
  let re = 0;
  let im = 0;
  samples.forEach((x, i) => {
    re += x * Math.cos((2 * Math.PI * hz * i) / RATE);
    im += x * Math.sin((2 * Math.PI * hz * i) / RATE);
  });
  return (2 * Math.hypot(re, im)) / samples.length;
}

/** One track from its start on a deck until the mix that ends it is over. */
export interface Turn {
  readonly deck: Deck;
  readonly endS: number;
}

/** Who played when, worked out from the orders the mixer got. Not for sets with a hold loop. */
export function turnsOf(
  commands: readonly SoundCommand[],
  analyses: readonly TrackAnalysis[],
  endS: number,
): Turn[] {
  const turns: { deck: Deck; endS: number }[] = [];
  const latestOn = (id: DeckId) => turns.findLast(({ deck }) => deck.id === id)!;
  const open = (id: DeckId, [first, ...later]: Deck['segments']) =>
    turns.push({
      deck: {
        id,
        analysis: analyses[turns.length % analyses.length]!,
        segments: [first, ...later],
        entryBar: 0,
      },
      endS,
    });
  for (const command of commands) {
    if (command.type === 'play')
      open(command.start.deck, [...command.start.segments] as unknown as Deck['segments']);
    if (command.type === 'mix') {
      latestOn(command.mix.outgoing).endS = command.mix.endS;
      open(command.mix.incoming.deck, [
        ...command.mix.incoming.segments,
      ] as unknown as Deck['segments']);
    }
    if (command.type === 'changeTempo') {
      const turn = latestOn(command.deck);
      turn.deck = { ...turn.deck, segments: [...turn.deck.segments, command.segment] };
    }
  }
  return turns;
}

/** Every kick this deck has to play between two moments. */
export function kicksOf({ deck, endS }: Turn, fromS = 0, toS = Infinity): Kick[] {
  const kicks: Kick[] = [];
  for (let beat = 0; ; beat++) {
    const heardS = timeOfBeat(deck, beat);
    if (heardS > Math.min(endS, toS) - 0.2) return kicks;
    if (heardS < Math.max(deck.segments[0].atS - 1e-6, fromS - 1e-6)) continue;
    const { rate } = deck.segments.findLast(({ atS }) => atS <= heardS + 1e-6)!;
    kicks.push({ heardS, trackS: sourceAt(deck, heardS), rate });
  }
}

/** What a limiter like that of the master takes from a sound: at most, and in which share of the time more than 1 dB. */
export function limitedBy(channels: readonly Float32Array[], fromS: number, toS: number) {
  const limiter = new LookaheadLimiter({ sampleRate: RATE, ...MASTER_LIMITER });
  const frames = channels[0]!.length;
  // Too quiet to matter, it shows the gain that all get.
  const pilot = new Float32Array(frames).fill(0.001);
  const out = [...channels, pilot].map(() => new Float32Array(frames));
  limiter.process([...channels, pilot], out);
  const takenDb = Array.from(
    out.at(-1)!.subarray(Math.round(fromS * RATE), Math.round(toS * RATE)),
    (x) => -gainToDb(x / 0.001),
  );
  return {
    mostDb: takenDb.reduce((most, db) => Math.max(most, db), 0),
    overOneDb: takenDb.filter((db) => db > 1).length / takenDb.length,
  };
}
