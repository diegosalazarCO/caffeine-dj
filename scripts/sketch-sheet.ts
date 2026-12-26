// Turns a sketch of the Producer into a sheet, the song as notes, which the figure can draw. A sketch lies in a folder
// outside this repository, and its `plan.json` is written by the Producer's own tools. Only what is read here is checked.
import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { asShare } from '../src/core/lib/share.ts';
import { quantile } from '../src/core/lib/stats.ts';
import type { Chord, Note, Part, Points, Role, Sheet } from '../src/core/sheet/sheet.ts';

/** What a sketch says about itself, as far as a sheet needs it. */
export interface SketchPlan {
  readonly bpm: number;
  readonly beatsPerBar: number;
  readonly barS: number;
  readonly lengthS: number;
  /** Where the first bar begins. */
  readonly firstS?: number;
  /** Its passages, each with how loud it was measured. */
  readonly form?: readonly {
    readonly fromS: number;
    readonly toS: number;
    readonly lufs: number;
  }[];
  /** The layers that are drums, and those in which somebody sings. */
  readonly drums?: readonly string[];
  readonly voices?: readonly string[];
  readonly chords?: readonly { readonly fromS: number; readonly notes: readonly number[] }[];
  /** For each layer what it plays. The first sketches have none. */
  readonly notes?: Readonly<Record<string, readonly PlanNote[]>>;
}
interface PlanNote {
  readonly atS: number;
  readonly lengthS: number;
  readonly midi?: number | null;
  readonly strength?: number;
}

/** The plan of a whole song, drawn before it was made: how much sounds and how much one waits, from 0 to 10, bar by bar. */
export interface SketchCurve {
  readonly curve: readonly {
    readonly bars: readonly [from: number, to: number];
    readonly intensity: number;
    readonly tension: number;
  }[];
}

/** A drum is the kick, a cymbal or one of the others, by the name of its layer. */
const KICK = /kick/;
const CYMBAL = /hat|cymbal|hiss|tick|grain|metal|shaker/;
/** Layers that are drums or voices also where an older plan does not list them. */
const DRUM = /snare|clap|tom|knock|hands|drum/;
const VOICE = /voice|vowel|words/;
/** What the other layers are, by their names. The first that fits counts. */
const NAMED: readonly (readonly [RegExp, Role])[] = [
  [/sub|bass|floor|ground/, 'bass'],
  [/figure|tune|lead|riff|pulse/, 'tune'],
];
/** A layer without a telling name that plays mostly below this note is a bass. It is the E of a bass guitar an octave up. */
const BASS_BELOW_MIDI = 40;
/** A song is so much quieter than its loudest passage where it counts as empty, as the figure's own ear has it. */
const EMPTY_BELOW_DB = 16;
/** A note without a strength is played as most of them are. */
const USUAL_STRENGTH = 0.7;

/** What a layer is in the song: by the lists of the plan, then by its name, then by how low it plays. */
export function roleOf(name: string, notes: readonly PlanNote[], plan: SketchPlan): Role {
  const isDrum = plan.drums?.includes(name) ?? false;
  if (isDrum || KICK.test(name) || CYMBAL.test(name) || DRUM.test(name)) {
    if (KICK.test(name)) return 'kick';
    return CYMBAL.test(name) ? 'cymbal' : 'drum';
  }
  if (plan.voices?.includes(name) || VOICE.test(name)) return 'voice';
  const named = NAMED.find(([pattern]) => pattern.test(name));
  if (named) return named[1];
  const pitches = notes.flatMap(({ midi }) => (typeof midi === 'number' ? [midi] : []));
  return pitches.length && quantile(pitches, 0.5) < BASS_BELOW_MIDI ? 'bass' : 'chords';
}

const HAS_NO_PITCH: readonly Role[] = ['kick', 'drum', 'cymbal'];

function partOf(name: string, notes: readonly PlanNote[], plan: SketchPlan): Part {
  const role = roleOf(name, notes, plan);
  return {
    name,
    role,
    notes: notes.map(({ atS, lengthS, midi, strength }): Note => ({
      atS,
      lengthS,
      // A drum's number says which drum it is, and not how high it sounds.
      midi: HAS_NO_PITCH.includes(role) ? null : (midi ?? null),
      strength: asShare(strength ?? USUAL_STRENGTH),
    })),
  };
}

/** The curve of the plan, held through each of its rows and gone over to the next one in its last beat. */
function drawn(
  { curve }: SketchCurve,
  { barS, beatsPerBar }: SketchPlan,
  what: 'intensity' | 'tension',
): Points {
  const beatS = barS / beatsPerBar;
  return curve.flatMap((row) => {
    const [from, to] = row.bars;
    const share = asShare(row[what] / 10);
    return [
      [from * barS, share],
      [Math.max(from * barS, to * barS - beatS), share],
    ] as const;
  });
}

/** Without a drawn plan: how loud each passage was measured, against the loudest. */
function measured({ form = [] }: SketchPlan): Points {
  const loudest = Math.max(...form.map(({ lufs }) => lufs));
  return form.flatMap(({ fromS, toS, lufs }) => {
    const share = asShare(1 + (lufs - loudest) / EMPTY_BELOW_DB);
    return [
      [fromS, share],
      [Math.max(fromS, toS - 0.5), share],
    ] as const;
  });
}

/** The sheet of a sketch. `curve` is the plan that a whole song has, and the first sketches lack. */
export function sheetOf(title: string, plan: SketchPlan, curve: SketchCurve | null = null): Sheet {
  for (const field of ['bpm', 'beatsPerBar', 'barS', 'lengthS'] as const)
    if (!(plan[field] > 0)) throw new Error(`The plan has no ${field}`);
  if (!plan.notes) throw new Error('The plan has no notes. Sketches before 2026-12-26 wrote none');
  const parts = Object.entries(plan.notes)
    .filter(([, notes]) => notes.length)
    .map(([name, notes]) => partOf(name, notes, plan));
  if (!parts.length) throw new Error('No layer of the plan has a note');
  const chords = (plan.chords ?? []).map(({ fromS, notes }): Chord => ({ atS: fromS, notes }));
  return {
    title,
    bpm: plan.bpm,
    beatsPerBar: plan.beatsPerBar,
    firstBeatS: plan.firstS ?? 0,
    lengthS: plan.lengthS,
    parts,
    fullness: curve ? drawn(curve, plan, 'intensity') : measured(plan),
    tension: curve ? drawn(curve, plan, 'tension') : [],
    chords,
  };
}

/** The files of a sketch that a video needs. */
export interface Sketch {
  readonly sheet: Sheet;
  /** The finished song: the WAV if it is there, as an M4A would be packed a second time. */
  readonly sound: string;
}

/** Reads the folder of a sketch. Its title is the folder's name unless another one is given. */
export function readSketch(folder: string, title = basename(folder)): Sketch {
  const read = (name: string) => JSON.parse(readFileSync(join(folder, name), 'utf8')) as unknown;
  if (!existsSync(join(folder, 'plan.json'))) throw new Error(`${folder} has no plan.json`);
  const curve = existsSync(join(folder, 'curve.json')) ? (read('curve.json') as SketchCurve) : null;
  const sheet = sheetOf(title, read('plan.json') as SketchPlan, curve);
  const sound = ['mix.wav', `${basename(folder)}.m4a`]
    .map((name) => join(folder, name))
    .find((file) => existsSync(file));
  if (!sound) throw new Error(`${folder} has neither mix.wav nor ${basename(folder)}.m4a`);
  return { sheet, sound };
}
