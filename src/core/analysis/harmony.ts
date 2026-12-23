// Which notes sound, about eleven times a second.
import { PowerSpectrum } from '../lib/fft.ts';
import { peakOffset } from '../lib/signal.ts';
import { ANALYSIS_RATE } from './hearing.ts';

const RATE = ANALYSIS_RATE / 2;
/** Long enough to tell the notes of a bass line apart. */
const WINDOW = 4096;
const HOP = 1024;
export const NOTES = 12;
const LOWEST_HZ = 55;
/** Below about C4 a note belongs to the bass. */
const BASS_HZ = 250;
const HIGHEST_HZ = 2100;

export interface Harmony {
  readonly frames: number;
  /** Twelve values per frame, C first: the share of each note in what sounds above the bass. */
  readonly chord: Float32Array;
  readonly bass: Float32Array;
}

export function hearHarmony(mono: Float32Array): Harmony {
  const { pitches, weights, ends } = findPartials(halveRate(mono));
  const frames = ends.length;
  const chord = new Float32Array(NOTES * frames);
  const bass = new Float32Array(NOTES * frames);
  const off = tuning(pitches, weights);
  const highestBass = pitchOf(BASS_HZ);
  for (let frame = 0, i = 0; frame < frames; frame++) {
    for (; i < ends[frame]!; i++) {
      const pitch = pitches[i]! - off;
      const note = Math.round(pitch);
      const at = NOTES * frame + (note % NOTES);
      const share = weights[i]! * Math.max(0, 1 - 2 * Math.abs(pitch - note));
      if (pitches[i]! < highestBass) bass[at] = bass[at]! + share;
      else chord[at] = chord[at]! + share;
    }
    asShares(chord.subarray(NOTES * frame, NOTES * (frame + 1)));
    asShares(bass.subarray(NOTES * frame, NOTES * (frame + 1)));
  }
  return { frames, chord, bass };
}

/** The frame in whose middle a moment lies. */
export function harmonyFrameAt(atS: number): number {
  return Math.round((atS * RATE - WINDOW / 2) / HOP);
}

/** Every peak of every spectrum: its pitch as a MIDI note with a fraction, and how strong it is. */
function findPartials(samples: Float32Array) {
  const spectrum = new PowerSpectrum(WINDOW);
  const bins = new Float64Array(spectrum.bins);
  const binHz = RATE / WINDOW;
  const last = Math.ceil(HIGHEST_HZ / binHz);
  const pitches: number[] = [];
  const weights: number[] = [];
  /** Where the peaks of each frame end. */
  const ends: number[] = [];
  for (let from = 0; from + WINDOW <= samples.length; from += HOP) {
    spectrum.read(samples, from, bins);
    for (let bin = Math.floor(LOWEST_HZ / binHz); bin <= last; bin++) {
      const [before, here, after] = [bins[bin - 1]!, bins[bin]!, bins[bin + 1]!];
      if (here <= before || here < after) continue;
      const offset = peakOffset(Math.log(before + 1e-9), Math.log(here), Math.log(after + 1e-9));
      pitches.push(pitchOf((bin + offset) * binHz));
      weights.push(Math.sqrt(here));
    }
    ends.push(pitches.length);
  }
  return { pitches, weights, ends };
}

function pitchOf(hz: number): number {
  return 69 + 12 * Math.log2(hz / 440);
}

/** How far the recording is from concert pitch, in semitones from -0.5 to 0.5. */
function tuning(pitches: readonly number[], weights: readonly number[]): number {
  let x = 0;
  let y = 0;
  for (let i = 0; i < pitches.length; i++) {
    x += weights[i]! * Math.cos(2 * Math.PI * pitches[i]!);
    y += weights[i]! * Math.sin(2 * Math.PI * pitches[i]!);
  }
  return Math.atan2(y, x) / (2 * Math.PI);
}

/** Loud and quiet chords count the same. */
function asShares(notes: Float32Array): void {
  let sum = 1e-6;
  for (const note of notes) sum += note;
  for (let i = 0; i < notes.length; i++) notes[i] = notes[i]! / sum;
}

/** Takes away what is too high for half the sample rate, and then every second sample. */
function halveRate(samples: Float32Array): Float32Array {
  const out = new Float32Array(samples.length >> 1);
  const at = (i: number) => samples[i] ?? 0;
  for (let i = 0; i < out.length; i++) {
    const near = at(2 * i - 1) + at(2 * i + 1);
    const far = at(2 * i - 3) + at(2 * i + 3);
    out[i] = (16 * at(2 * i) + 9 * near - far) / 32;
  }
  return out;
}
