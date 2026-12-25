// Makes the sounds of the recorded kits, one take after the other, as `kit-recipes.ts` says.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BASSES, madeAtHz, strike, type Instrument } from '../src/core/dsp/kit.ts';
import { LEVELS, SOFT } from '../src/core/levels.ts';
import { gainToDb } from '../src/core/lib/decibels.ts';
import { midiToHz } from '../src/core/lib/pitch.ts';
import { peakOf } from '../src/core/lib/signal.ts';
import { mean } from '../src/core/lib/stats.ts';
import {
  attackOf,
  atRate,
  bent,
  cut,
  driven,
  heardAt,
  inRoom,
  lengthOf,
  louder,
  mixed,
  onsetOf,
  pitchNear,
  RATE,
  through,
  toMono,
  withSilence,
  type Sound,
} from './kit-dsp.ts';
import type {
  KitRecipe,
  Note,
  PowerChord,
  Recipe,
  Recordings,
  Stroke,
  Swell,
} from './kit-recipes.ts';

/** Git hash of every original that a recipe names, from the listings of GitHub. */
export const SOURCES: Readonly<Record<string, string>> = JSON.parse(
  readFileSync(join(import.meta.dirname, 'kit-sources.json'), 'utf8'),
);

/** Kept before the attack at least, and at most if the sound grows into its beat like a shaker. */
const [LEAD_S, MAX_LEAD_S] = [0.005, 0.06];
const FADE_IN_S = 0.001;
/** The end of a sound fades out over this share of it, and never over more than this many seconds. */
const [FADE_SHARE, FADE_S] = [0.6, 0.35];
/** Where a recording lies in its file. The encoder works best with sounds that are neither faint nor clipped. */
const FILE_PEAK = 0.8;
/** The ear needs about this long to tell how loud a stroke is, and longer for a note. */
const [STROKE_S, NOTE_S] = [0.06, 0.25];
/** The highest peak of a full stroke at the level of its groove. Alone it stays under the limiter, which sits at .89. */
const PEAK = 0.89;
/** From this share of the highest peak on it is bent. */
const KNEE = 0.7;
/** Of the way to equal loudness that takes of one stroke are moved. A drummer is not a machine. */
const EVENED = 0.5;
/** A pitch that is further away from the note is another note. */
const [MAX_CENTS, MIN_OVER_OCTAVE_DB] = [40, 6];
/** A string sounds before its body does, and it is the string that is on the beat. */
const PLUCK_S = 0.003;
/** What is left of a swell after its loudest moment. */
const AFTER_PEAK_S = 0.03;

/** One take, ready for its file. */
export interface Made {
  readonly sound: Sound;
  readonly attackS: number;
  readonly gain: number;
  readonly isSoft?: true;
  readonly hz?: number;
}

/** So many of them, spread evenly from the first to the last. */
const spread = <T>(all: readonly T[], count: number): T[] =>
  Array.from({ length: count }, (_, i) => all[Math.floor((i * all.length) / count)]!);

/** Every recording that a recipe may choose from, as the files of its microphones with their library in front. */
function choiceOf({ folder, files, mics = {} }: Recordings): string[][] {
  const inMic = (mic: string) => folder.replace('MIC', mic);
  const [first = ''] = Object.keys(mics);
  const names = Object.keys(SOURCES)
    .filter((path) => path.startsWith(`${inMic(first)}/`))
    .map((path) => path.slice(inMic(first).length + 1))
    .filter((name) => files.test(name))
    .sort(byNumber);
  if (!names.length) throw new Error(`No recording in ${folder} is called ${files}`);
  const heardBy = Object.keys(mics).length ? Object.keys(mics) : [''];
  return names.map((name) => heardBy.map((mic) => `${inMic(mic)}/${name}`));
}

const filesOf = (recordings: Recordings) => spread(choiceOf(recordings), recordings.takes);

const byNumber = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true });

const namedBy = (recipe: Recipe, inFolder: (recordings: Recordings) => string[][]): string[] => {
  switch (recipe.kind) {
    case 'stroke':
      return [recipe.full, ...(recipe.soft ? [recipe.soft] : [])].flatMap(inFolder).flat();
    case 'swell':
      return [recipe.file];
    default:
      return recipe.notes.map(([, file]) => file);
  }
};
/** What a recipe is made of. */
export const sourcesOf = (recipe: Recipe) => namedBy(recipe, filesOf);
/** What it was chosen from. The list of originals holds all of these, or the choice would be another one. */
export const candidatesOf = (recipe: Recipe) => namedBy(recipe, choiceOf);

/** The computed voice that a recording stands in for, at the pitch of that recording. */
type VoiceAt = (hz?: number) => Sound;
/**
 * A higher note is over sooner, and the balance of a bridge counts on that. Only the basses are matched at the pitch that they
 * are made at, because that is how the owner has heard and approved them.
 */
function voiceOf(instrument: Instrument, hz?: number): Sound {
  const voice = strike(instrument, RATE);
  const madeAt = madeAtHz(instrument);
  const isBass = (BASSES as readonly Instrument[]).includes(instrument);
  return hz && madeAt && !isBass ? atRate(voice, hz / madeAt) : voice;
}

/** Makes the sounds of one kit. */
export class KitStudio {
  private readonly read: (file: string) => Sound;
  private readonly room: KitRecipe['room'];

  /** `read` decodes one of the originals. `sourcesOf` names those that a recipe needs. */
  constructor(read: (file: string) => Sound, room: KitRecipe['room']) {
    this.read = read;
    this.room = room;
  }

  make(instrument: Instrument, recipe: Recipe): Made[] {
    const made = this.takesOf(recipe, (hz) => voiceOf(instrument, hz));
    return made.map(({ sound, gain, ...take }) => {
      const ceiling = PEAK / LEVELS[instrument] / (take.isSoft ? SOFT : 1);
      const tamed = bent(sound, (KNEE * ceiling) / gain, ceiling / gain);
      const lost = heardAt(sound, STROKE_S).gain / heardAt(tamed, STROKE_S).gain;
      const level = FILE_PEAK / peakOf(tamed);
      if (process.env['LEVELS'])
        console.log(
          `${instrument}: peak ${gainToDb((peakOf(sound) * gain) / ceiling).toFixed(1)} dB over the ceiling`,
        );
      return { ...take, sound: louder(tamed, level), gain: (gain * lost) / level };
    });
  }

  private takesOf(recipe: Recipe, voiceAt: VoiceAt): Made[] {
    switch (recipe.kind) {
      case 'stroke':
        return this.strokes(recipe, voiceAt());
      case 'note':
        return this.notes(recipe, voiceAt);
      case 'chord':
        return this.chords(recipe, voiceAt);
      case 'swell':
        return [this.swell(recipe, voiceAt())];
    }
  }

  private strokes(recipe: Stroke, computed: Sound): Made[] {
    const { full, soft, softShare, drive, vary = 0, rate = 1 } = recipe;
    const play = (recordings: Recordings) => {
      const mics = recordings.mics ? Object.values(recordings.mics) : [1];
      return filesOf(recordings).map((files) =>
        through(
          mixed(files.map((file, mic) => ({ sound: this.read(file), gain: mics[mic]! }))),
          recipe.filters,
        ),
      );
    };
    const strong = play(full);
    // Soft strokes are driven as softly as they are played.
    const loudest = Math.max(...strong.map(peakOf));
    const finish = (sounds: readonly Sound[]) =>
      sounds.map((sound, i) => {
        const bentSound = drive
          ? driven(louder(sound, FILE_PEAK / loudest), drive, FILE_PEAK)
          : sound;
        // From the slowest to the fastest, one after the other.
        const off = sounds.length > 1 ? vary * ((2 * i) / (sounds.length - 1) - 1) : 0;
        return this.finish(atRate(bentSound, rate * (1 + off)), recipe, attackOf);
      });
    const gainFor = (takes: readonly { heard: number }[], wanted: number) => {
      const average = averageOf(takes);
      return takes.map(({ heard }) => (wanted / average) * (1 + (average / heard - 1) * EVENED));
    };
    const listen = (sounds: ReturnType<typeof finish>) =>
      sounds.map((take) => ({ ...take, heard: heardAt(take.sound, STROKE_S).gain }));
    const [x, o] = [listen(finish(strong)), soft ? listen(finish(play(soft))) : []];
    const wanted = heardAt(computed, STROKE_S).gain;
    const share = softShare ?? Math.min(1, averageOf(o) / averageOf(x));
    // A soft recording is quieter already. It goes half of the way to what a groove takes off.
    const wantedSoft = (wanted * Math.sqrt(SOFT * share)) / SOFT;
    const gains = [gainFor(x, wanted), gainFor(o, wantedSoft)];
    return [
      ...x.map(({ sound, attackS }, i) => ({ sound, attackS, gain: gains[0]![i]! })),
      ...o.map(({ sound, attackS }, i) => ({
        sound,
        attackS,
        gain: gains[1]![i]!,
        isSoft: true as const,
      })),
    ];
  }

  private notes(recipe: Note, voiceAt: VoiceAt): Made[] {
    return recipe.notes.map(([midi, file]) => {
      const sound = this.read(file);
      const hz = hzOf(midi, file, sound);
      return { ...this.pitched(through(sound, recipe.filters), recipe, voiceAt(hz)), hz };
    });
  }

  private chords(recipe: PowerChord, voiceAt: VoiceAt): Made[] {
    const strings = recipe.notes.map(([midi, file]) => {
      const sound = this.read(file);
      const clean = through(sound, recipe.filters);
      return { midi, hz: hzOf(midi, file, sound), sound: louder(clean, 1 / peakOf(clean)) };
    });
    return recipe.roots.flatMap((root) =>
      Array.from({ length: recipe.takes }, (_, take) => {
        const near = (midi: number) => {
          const off = (string: { midi: number }) => Math.abs(string.midi - midi);
          const best = Math.min(...strings.map(off));
          const all = strings.filter((string) => off(string) === best);
          return all[take % all.length]!;
        };
        const { hz } = near(root);
        const parts = CHORD.map(([semitones, gain], i) => {
          const string = near(root + semitones);
          // A pure fifth, as a guitar that is tuned for them.
          const wantedHz = hz * PURE[i]!;
          return {
            sound: atRate(string.sound, wantedHz / string.hz),
            gain,
            lateS: i * recipe.strumS,
          };
        });
        return { ...this.pitched(mixed(parts), recipe, voiceAt(hz)), hz };
      }),
    );
  }

  private pitched(sound: Sound, recipe: Note | PowerChord, computed: Sound) {
    const loud = louder(sound, FILE_PEAK / peakOf(sound));
    const bentSound = recipe.drive ? driven(loud, recipe.drive, FILE_PEAK) : loud;
    const isBlown = 'isBlown' in recipe;
    const attack = (whole: Sound) =>
      isBlown ? attackOf(whole) : Math.min(attackOf(whole), onsetOf(whole) + PLUCK_S);
    const made = this.finish(through(bentSound, recipe.after), recipe, attack);
    const { heardS = NOTE_S } = recipe;
    // Either of them may be over before that, such as a high note of a computed voice.
    const heard = (whole: Sound) => heardAt(withSilence(whole, heardS * RATE), heardS).gain;
    return { ...made, gain: heard(computed) / heard(made.sound) };
  }

  private swell(recipe: Swell, computed: Sound): Made {
    const sound = through(this.read(recipe.file), recipe.filters);
    const { atS, gain } = heardAt(sound, NOTE_S);
    const attackS = Math.min(atS, recipe.lengthS - AFTER_PEAK_S);
    return {
      sound: cut(sound, atS - attackS, attackS + AFTER_PEAK_S, FADE_IN_S, AFTER_PEAK_S),
      ...{ attackS, gain: heardAt(computed, NOTE_S).gain / gain },
    };
  }

  /** The room, the side, and the part that is kept. */
  private finish(sound: Sound, recipe: Recipe, attack: (sound: Sound) => number) {
    const [deadAfterS, amount] = this.room;
    const sides = recipe.isStereo ? sound : toMono(sound);
    const attackS = attack(sides);
    const whole = inRoom(sides, deadAfterS, amount * (recipe.room ?? 1));
    const grows = Math.min(attackS - onsetOf(sides) + LEAD_S, MAX_LEAD_S);
    const lead = Math.min(attackS, Math.max(LEAD_S, grows));
    const lengthS = Math.min(lead + recipe.lengthS, lengthOf(whole) / RATE - attackS + lead);
    return {
      sound: cut(whole, attackS - lead, lengthS, FADE_IN_S, Math.min(FADE_SHARE * lengthS, FADE_S)),
      attackS: lead,
    };
  }
}

/** Root, fifth and octave: semitones, and how loud each is. */
const CHORD = [
  [0, 1],
  [7, 0.8],
  [12, 0.7],
] as const;
const PURE = [1, 3 / 2, 2] as const;

const averageOf = (takes: readonly { heard: number }[]) =>
  takes.length ? mean(takes.map(({ heard }) => heard)) : 0;

/** The pitch of a recording, if it is the note that its name promises. */
function hzOf(midi: number, file: string, sound: Sound): number {
  const expectedHz = midiToHz(midi);
  const { hz, overOctaveDb } = pitchNear(sound, expectedHz);
  const cents = 1200 * Math.log2(hz / expectedHz);
  if (Math.abs(cents) > MAX_CENTS || overOctaveDb < MIN_OVER_OCTAVE_DB)
    throw new Error(
      `${file} is ${cents.toFixed(0)} cents off MIDI ${midi}, ${overOctaveDb.toFixed(0)} dB over the octave below`,
    );
  return hz;
}
