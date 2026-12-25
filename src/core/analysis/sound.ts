// What a song is like: measured in the sound itself, and heard by the listening model.
import { ANALYSIS_RATE } from '../analysis.ts';
import { dbToPower } from '../lib/decibels.ts';
import { asShare } from '../lib/share.ts';
import { PowerSpectrum } from '../lib/fft.ts';
import { quantile, roundTo } from '../lib/stats.ts';
import type { Sound } from '../track.ts';

/** How sure the listening model is of each of its tags, such as `sad`, averaged over the song. */
export type Heard = ReadonlyMap<string, number>;

interface Leaning {
  readonly towards: readonly string[];
  readonly away: readonly string[];
  /** How many times surer the model is of the first than of the second for an ordinary song, which gets 0.5. */
  readonly usually: number;
}

/** The numbers that come from the model, in its own words. */
const LEANINGS = {
  glad: { towards: ['happy', 'party'], away: ['sad', 'beautiful'], usually: 0.3 },
  electronic: {
    towards: ['electronic', 'electronica', 'electro'],
    away: ['acoustic', 'folk', 'guitar'],
    usually: 4,
  },
  hypnotic: {
    towards: ['electronica', 'ambient', 'chillout'],
    away: ['happy', 'pop', 'rock'],
    usually: 3,
  },
  heavy: {
    towards: ['metal', 'heavy metal', 'hard rock', 'punk'],
    away: ['Mellow', 'easy listening', 'pop'],
    usually: 0.2,
  },
  mellow: {
    towards: ['Mellow', 'easy listening', 'beautiful'],
    away: ['party', 'metal', 'electro'],
    usually: 1.4,
  },
  soulful: {
    towards: ['soul', 'jazz', 'sexy', 'blues'],
    away: ['electronic', 'rock', 'metal'],
    usually: 0.25,
  },
  indie: {
    towards: ['indie', 'indie rock', 'indie pop'],
    away: ['electronic', 'jazz', 'metal', 'dance'],
    usually: 0.8,
  },
} satisfies Record<Exclude<keyof Sound, 'energy' | 'rap'>, Leaning>;

/** Below this the model says "Hip-Hop" about anything with a beat. */
const HEARS_RAP = 0.1;
const BORROWS_FROM_RAP = { tags: ['rnb', 'pop', 'dance'], usually: 0.66 };

/** The song from start to end at ANALYSIS_RATE, and what the model heard in it. */
export function describeSound(mono: Float32Array, heard: Heard): Sound {
  const leaning = ({ towards, away, usually }: Leaning) =>
    shareOf(typical(heard, towards), usually * typical(heard, away));
  return {
    energy: roundTo(energyOf(mono), 2),
    glad: leaning(LEANINGS.glad),
    electronic: leaning(LEANINGS.electronic),
    hypnotic: leaning(LEANINGS.hypnotic),
    heavy: leaning(LEANINGS.heavy),
    mellow: leaning(LEANINGS.mellow),
    soulful: leaning(LEANINGS.soulful),
    indie: leaning(LEANINGS.indie),
    rap: rapIn(heard),
  };
}

function rapIn(heard: Heard): number {
  const rap = heard.get('Hip-Hop') ?? 0;
  if (rap <= HEARS_RAP) return 0;
  return shareOf(rap, BORROWS_FROM_RAP.usually * typical(heard, BORROWS_FROM_RAP.tags));
}

const shareOf = (a: number, b: number): number => roundTo(a / (a + b), 2);

/** The geometric mean, because the model is far less sure of rare tags than of common ones. */
function typical(heard: Heard, tags: readonly string[]): number {
  const logs = tags.map((tag) => Math.log(Math.max(1e-5, heard.get(tag) ?? 0)));
  return Math.exp(logs.reduce((sum, log) => sum + log) / tags.length);
}

const WINDOW = 1024;
const HOP = 512;
const BANDS_PER_OCTAVE = 4;
/** Voices, guitars and cymbals: where a full, distorted sound shows. */
const NOISE_HZ = { from: 200, to: 8000 };
/** Quieter than the loud parts by more than this is an intro, an ending or a gap. */
const QUIET_DB = 25;
/** From a lone piano to a wall of guitars: how even the spectrum is, as a natural logarithm. */
const EVENNESS = { none: -7, full: -2 };
/** From held chords to a drummer who never rests: how much every band rises from one frame to the next. */
const BUSYNESS = { none: 0.09, full: 0.2 };

/** From a lullaby to a wall of sound. Not how loud the file is: today even lullabies are mastered loud. */
export function energyOf(mono: Float32Array): number {
  const { evenness, power, levels, bands } = hearFrames(mono);
  const loud = quantile(Array.from(power), 0.9);
  if (!(loud > 0)) return 0;

  const quiet = loud / dbToPower(QUIET_DB);
  let even = 0;
  let rises = 0;
  let count = 0;
  const heardAt = (at: number) => Math.log1p(100 * Math.sqrt(levels[at]! / loud));
  for (let frame = 1; frame < power.length; frame++) {
    if (power[frame]! < quiet) continue;
    count++;
    even += evenness[frame]!;
    for (let at = frame * bands; at < (frame + 1) * bands; at++)
      rises += Math.max(0, heardAt(at) - heardAt(at - bands));
  }
  if (!count) return 0;
  return (scale(even / count, EVENNESS) + scale(rises / count / bands, BUSYNESS)) / 2;
}

function scale(value: number, { none, full }: { none: number; full: number }): number {
  return asShare((value - none) / (full - none));
}

interface Frames {
  /** Of every frame. */
  readonly power: Float64Array;
  readonly evenness: Float64Array;
  /** Power in every band, frame after frame. */
  readonly levels: Float32Array;
  readonly bands: number;
}

function hearFrames(mono: Float32Array): Frames {
  const spectrum = new PowerSpectrum(WINDOW);
  const bins = new Float64Array(spectrum.bins);
  const binAt = (hz: number) => Math.round((hz * WINDOW) / ANALYSIS_RATE);
  const [from, to] = [binAt(NOISE_HZ.from), binAt(NOISE_HZ.to)];
  const edges = bandEdges(spectrum.bins);
  const bands = edges.length - 1;
  const frames = Math.max(0, Math.floor((mono.length - WINDOW) / HOP) + 1);
  const power = new Float64Array(frames);
  const evenness = new Float64Array(frames);
  const levels = new Float32Array(frames * bands);
  for (let frame = 0; frame < frames; frame++) {
    spectrum.read(mono, frame * HOP, bins);
    for (let band = 0; band < bands; band++) {
      let sum = 0;
      for (let bin = edges[band]!; bin < edges[band + 1]!; bin++) sum += bins[bin]!;
      levels[frame * bands + band] = sum;
      power[frame]! += sum;
    }
    evenness[frame] = spectralEvenness(bins, from, to);
  }
  return { power, evenness, levels, bands };
}

/** Geometric mean over plain mean, as a logarithm: 0 for hiss, far below for a few clear notes. */
function spectralEvenness(bins: Float64Array, from: number, to: number): number {
  let logs = 0;
  let sum = 1e-9;
  for (let bin = from; bin < to; bin++) {
    logs += Math.log(bins[bin]! + 1e-9);
    sum += bins[bin]!;
  }
  return logs / (to - from) - Math.log(sum / (to - from));
}

function bandEdges(bins: number): number[] {
  const edges = [2];
  while (edges.at(-1)! < bins) {
    const next = Math.round(edges.at(-1)! * 2 ** (1 / BANDS_PER_OCTAVE));
    edges.push(Math.min(bins, Math.max(edges.at(-1)! + 1, next)));
  }
  return edges;
}
