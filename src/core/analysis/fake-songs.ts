// Made-up songs whose every beat, bar, chord and section is known. Only tests import this.
import { midiToHz } from '../lib/pitch.ts';
import { seededRandom } from '../lib/random.ts';
import type { BeatsPerBar } from '../track.ts';
import { ANALYSIS_RATE as RATE } from './hearing.ts';

type Drum = 'kick' | 'snare' | 'hat' | 'ride' | 'rim';
type Pitched = 'bass' | 'keys' | 'pad' | 'voice';

/** Strokes of one bar, in beats from its first. */
export interface Style {
  readonly beatsPerBar?: BeatsPerBar;
  readonly drums: Partial<Record<Drum, readonly number[]>>;
  readonly bass?: readonly number[];
  readonly keys?: readonly number[];
  readonly pad?: boolean;
  /** Where the tune can start a note. */
  readonly voice?: readonly number[];
  /** Late second halves: 0.5 is straight, 0.67 a full shuffle. Of a beat, or of half a beat. */
  readonly swing?: { readonly of: 1 | 0.5; readonly to: number };
}

const eighths = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5];
const sixteenths = Array.from({ length: 16 }, (_, i) => i / 4);
const triplets = Array.from({ length: 12 }, (_, i) => i / 3);
const beats = [0, 1, 2, 3];

export const STYLES = {
  house: {
    drums: { kick: beats, snare: [1, 3], hat: [0.5, 1.5, 2.5, 3.5] },
    bass: [0.5, 1.5, 2.5, 3.5],
    keys: [0, 0.75, 1.5, 2.5, 3.25],
    pad: true,
  },
  techno: {
    drums: { kick: beats, hat: sixteenths },
    bass: [0.25, 0.5, 0.75, 1.25, 1.5, 1.75, 2.25, 2.5, 2.75, 3.25, 3.5, 3.75],
    pad: true,
  },
  rock: {
    drums: { kick: [0, 2, 2.5], snare: [1, 3], hat: eighths },
    bass: eighths,
    keys: eighths,
    voice: eighths,
  },
  pop: {
    drums: { kick: [0, 1.75, 2.5], snare: [1, 3], hat: sixteenths },
    bass: [0, 1.75, 2.5],
    keys: beats,
    pad: true,
    voice: sixteenths,
  },
  ballad: {
    drums: { kick: [0, 2.5], snare: [1, 3], hat: eighths },
    bass: [0, 2.5],
    keys: eighths,
    pad: true,
    voice: eighths,
  },
  hipHop: {
    drums: { kick: [0, 0.75, 2.25], snare: [1, 3], hat: eighths },
    bass: [0, 0.75, 2.25],
    keys: [0, 1.5],
    voice: sixteenths,
    swing: { of: 0.5, to: 0.58 },
  },
  trap: {
    drums: { kick: [0, 1.5, 2.75], snare: [2], hat: sixteenths },
    bass: [0, 2.75],
    pad: true,
    voice: eighths,
  },
  reggaeton: {
    drums: { kick: beats, snare: [0.75, 1.5, 2.75, 3.5], hat: eighths },
    bass: [0, 0.75, 1.5, 2, 2.75, 3.5],
    keys: [0.75, 1.5, 2.75, 3.5],
    voice: sixteenths,
  },
  salsa: {
    drums: { rim: [0, 1.5, 3], ride: beats, hat: [0.5, 1, 1.5, 2.5, 3, 3.5], kick: [1.5, 3] },
    bass: [1.5, 3],
    keys: [0, 0.5, 1.5, 2.5, 3.5],
    voice: eighths,
  },
  bossa: {
    drums: { kick: [0, 1.5, 2, 3.5], rim: [0, 1.5, 3], hat: eighths },
    bass: [0, 1.5, 2, 3.5],
    keys: [0, 1, 2.5, 3.5],
    voice: eighths,
  },
  reggae: {
    drums: { kick: [2], rim: [2], hat: eighths },
    bass: [0, 0.75, 1.5, 3],
    keys: [0.5, 1.5, 2.5, 3.5],
    voice: eighths,
  },
  swing: {
    drums: { ride: [0, 1, 1.5, 2, 3, 3.5], hat: [1, 3], kick: [0] },
    bass: beats,
    keys: [0, 1.5, 3.5],
    voice: eighths,
    swing: { of: 1, to: 0.64 },
  },
  shuffle: {
    drums: { kick: [0, 2], snare: [1, 3], hat: eighths },
    bass: eighths,
    keys: [1, 3],
    voice: eighths,
    swing: { of: 1, to: 0.667 },
  },
  motown: {
    drums: { kick: [0, 1.5, 2, 2.5], snare: beats, hat: eighths },
    bass: [0, 0.5, 1.5, 2, 3.5],
    keys: [1, 3],
    voice: eighths,
  },
  drumAndBass: {
    drums: { kick: [0, 2.5], snare: [1, 3], hat: eighths },
    bass: [0, 1.5, 2.5],
    pad: true,
  },
  waltz: {
    beatsPerBar: 3,
    drums: { kick: [0], hat: [1, 2] },
    bass: [0],
    keys: [1, 2],
    voice: [0, 1, 2, 2.5],
  },
  sixEight: {
    drums: { kick: [0, 2], snare: [1, 3], hat: triplets },
    bass: [0, 2],
    keys: triplets,
    voice: triplets,
  },
  polka: {
    drums: { kick: [0, 2], hat: [1, 3] },
    bass: [0, 2],
    keys: [1, 3],
    voice: eighths,
  },
  guitarAndVoice: {
    drums: {},
    bass: [0, 2],
    keys: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5],
    voice: eighths,
  },
  pianoAndVoice: {
    drums: {},
    bass: [0],
    keys: beats,
    voice: eighths,
  },
} as const satisfies Record<string, Style>;

/** What plays from a bar on. */
export interface Section {
  readonly bars: number;
  readonly drums?: boolean;
  readonly bass?: boolean;
  readonly chords?: boolean;
  readonly voice?: boolean;
  readonly gain?: number;
}

export interface FakeSong {
  readonly style: Style;
  /** One time per beat, from the first downbeat on, and one more where the last bar ends. */
  readonly beatsS: readonly number[];
  readonly sections: readonly Section[];
  /** Pitch class of the home note, 0 for C. */
  readonly tonic: number;
  readonly minor: boolean;
  /** Chords of a loop, as steps of the scale from 0. */
  readonly chords?: readonly number[];
  readonly beatsPerChord?: number;
  /** Seconds every stroke may be early or late. */
  readonly looseS?: number;
  /** Beats of the tune before the first downbeat. */
  readonly pickupBeats?: number;
  readonly silenceAfterS?: number;
  readonly seed?: number;
}

/** Evenly spaced beats for a number of bars, and the end of the last. */
export function steadyBeats(bpm: number, bars: number, { from = 0.5, beatsPerBar = 4 } = {}) {
  return Array.from({ length: bars * beatsPerBar + 1 }, (_, beat) => from + (beat * 60) / bpm);
}

export function renderSong(song: FakeSong): Float32Array {
  const { style, beatsS, sections, tonic, minor, looseS = 0, seed = 1 } = song;
  const random = seededRandom(seed);
  const { beatsPerBar = 4, swing }: Style = style;
  const chords = song.chords ?? (minor ? [0, 5, 2, 6] : [0, 4, 5, 3]);
  const beatsPerChord = song.beatsPerChord ?? beatsPerBar;
  const scale = minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11];
  const note = (step: number) => tonic + scale[((step % 7) + 7) % 7]! + 12 * Math.floor(step / 7);
  const out = new Float32Array(Math.ceil((beatsS.at(-1)! + (song.silenceAfterS ?? 0.5)) * RATE));
  const band = new Band(out, seededRandom(seed + 1));

  const timeOf = (beat: number) => {
    const swung = swing ? swingTo(beat, swing) : beat;
    const whole = Math.min(Math.max(0, Math.floor(swung)), beatsS.length - 2);
    const from = beatsS[whole]!;
    return from + (swung - whole) * (beatsS[whole + 1]! - from) + looseS * (2 * random() - 1);
  };

  let bar = 0;
  let step = 7;
  for (const { bars, gain = 1, ...parts } of sections) {
    for (const lastOfSection = bar + bars; bar < lastOfSection; bar++) {
      const first = bar * beatsPerBar;
      const chordAt = (at: number) =>
        chords[Math.floor((first + at) / beatsPerChord) % chords.length]!;
      const accent = (at: number) => gain * (at % 1 === 0 ? 1 : 0.7) * (0.85 + 0.3 * random());
      const beatS = beatsS[first + 1]! - beatsS[first]!;
      if (parts.drums !== false)
        for (const [drum, strokes] of Object.entries(style.drums))
          for (const at of strokes) band.hit(drum as Drum, timeOf(first + at), accent(at));
      if (parts.bass !== false)
        for (const at of style.bass ?? [])
          band.play('bass', note(chordAt(at)) + 36, timeOf(first + at), 0.8 * beatS, gain);
      if (parts.chords !== false) {
        for (const at of style.keys ?? [])
          for (const third of [0, 2, 4])
            band.play(
              'keys',
              note(chordAt(at) + third) + 60,
              timeOf(first + at),
              beatS,
              accent(at) / 2,
            );
        if (style.pad)
          for (let at = 0; at < beatsPerBar; at += beatsPerChord)
            for (const third of [0, 2, 4])
              band.play(
                'pad',
                note(chordAt(at) + third) + 60,
                timeOf(first + at),
                beatsPerChord * beatS,
                gain,
              );
      }
      if (parts.voice !== false)
        for (const at of style.voice ?? [])
          if (random() < 0.45) {
            step = Math.max(4, Math.min(13, step + Math.round(4 * random() - 2)));
            // Singers glide, and take their time.
            const late = 0.03 * (random() - 0.3);
            band.play(
              'voice',
              note(step) + 60,
              timeOf(first + at) + late,
              beatS * (0.4 + random()),
              gain,
            );
          }
    }
  }
  for (let i = 1; i <= (song.pickupBeats ?? 0) * 2; i++)
    band.play('keys', note(7 - i) + 60, beatsS[0]! - (i / 2) * (beatsS[1]! - beatsS[0]!), 0.3, 1);
  return out;
}

function swingTo(beat: number, { of, to }: NonNullable<Style['swing']>): number {
  const unit = Math.floor(beat / of) * of;
  const inside = (beat - unit) / of;
  const bent = inside < 0.5 ? (inside / 0.5) * to : to + ((inside - 0.5) / 0.5) * (1 - to);
  return unit + bent * of;
}

/** Instruments that add their notes to one recording. Each note is made once and copied. */
class Band {
  private readonly out: Float32Array;
  private readonly random: () => number;
  private readonly made = new Map<string, Float32Array>();

  constructor(out: Float32Array, random: () => number) {
    this.out = out;
    this.random = random;
  }

  hit(drum: Drum, atS: number, gain: number): void {
    this.add(`${drum}${Math.floor(3 * this.random())}`, () => this.drum(drum), atS, gain);
  }

  play(instrument: Pitched, midi: number, atS: number, lengthS: number, gain: number): void {
    const rounded = Math.max(0.05, Math.round(lengthS * 20) / 20);
    const make = () => tone(instrument, midiToHz(midi), rounded);
    this.add(`${instrument}${midi}/${rounded}`, make, atS, gain);
  }

  private add(name: string, make: () => Float32Array, atS: number, gain: number): void {
    const sound = this.made.get(name) ?? make();
    this.made.set(name, sound);
    const from = Math.round(atS * RATE);
    for (let i = Math.max(0, -from); i < sound.length && from + i < this.out.length; i++)
      this.out[from + i] = this.out[from + i]! + gain * sound[i]!;
  }

  private drum(drum: Drum): Float32Array {
    const noise = () => 2 * this.random() - 1;
    const decayS = { kick: 0.12, snare: 0.07, hat: 0.02, ride: 0.12, rim: 0.015 }[drum];
    let phase = 0;
    let last = 0;
    return Float32Array.from({ length: 6 * decayS * RATE }, (_, i) => {
      const s = i / RATE;
      const fade = Math.exp(-s / decayS);
      if (drum === 'kick') {
        phase += (2 * Math.PI * (48 + 110 * Math.exp(-s / 0.025))) / RATE;
        return 0.9 * fade * Math.sin(phase) + (s < 0.004 ? 0.25 * noise() : 0);
      }
      const now = noise();
      const treble = now - last;
      last = now;
      if (drum === 'snare') return fade * (0.35 * now + 0.3 * Math.sin(2 * Math.PI * 190 * s));
      if (drum === 'rim') return fade * 0.5 * Math.sin(2 * Math.PI * 1700 * s);
      return (drum === 'hat' ? 0.16 : 0.09) * fade * treble;
    });
  }
}

function tone(instrument: Pitched, hz: number, lengthS: number): Float32Array {
  const releaseS = instrument === 'pad' ? 0.15 : 0.04;
  const attackS = { bass: 0.006, keys: 0.003, pad: 0.12, voice: 0.05 }[instrument];
  const partials = Math.min(
    { bass: 8, keys: 10, pad: 6, voice: 14 }[instrument],
    Math.floor(9000 / hz),
  );
  const level = { bass: 0.3, keys: 0.13, pad: 0.05, voice: 0.16 }[instrument];
  const weights = Array.from({ length: partials }, (_, i) => {
    const n = i + 1;
    if (instrument !== 'voice') return 1 / n ** 1.2;
    // Two resonances, as in an open vowel.
    const near = (centre: number, width: number) => Math.exp(-(((n * hz - centre) / width) ** 2));
    return 0.15 / n + near(700, 250) + 0.5 * near(1200, 300);
  });
  let phase = 0;
  return Float32Array.from({ length: (lengthS + releaseS) * RATE }, (_, i) => {
    const s = i / RATE;
    const vibrato =
      instrument === 'voice'
        ? 0.02 * Math.min(1, s / 0.3) * Math.sin(2 * Math.PI * 5.5 * s) - 0.05 * Math.exp(-s / 0.03)
        : 0;
    phase += (2 * Math.PI * hz * (1 + vibrato)) / RATE;
    let sum = 0;
    for (let n = 1; n <= partials; n++)
      sum +=
        weights[n - 1]! *
        Math.sin(n * phase) *
        (instrument === 'keys' ? Math.exp((-s * (1 + n)) / 0.9) : 1);
    return (
      level * sum * Math.min(1, s / attackS) * Math.min(1, (lengthS + releaseS - s) / releaseS)
    );
  });
}

/** Someone talking: syllables of uneven length in short sentences. */
export function renderSpeech(lengthS: number, random: () => number): Float32Array {
  const out = new Float32Array(lengthS * RATE);
  const band = new Band(out, random);
  for (let atS = 0.3; atS < lengthS - 1; atS += 0.15 + 0.8 * random() ** 2)
    for (let syllables = 2 + 12 * random(); syllables > 0; syllables--) {
      const soundS = 0.09 + 0.16 * random();
      if (random() < 0.4) band.hit('rim', atS - 0.04, 0.3 * random());
      band.play('voice', 45 + Math.round(5 * random()), atS, soundS, 0.5 + 0.5 * random());
      atS += soundS + 0.05 * random();
    }
  return out;
}
