import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodeChannels } from '../shared/ffmpeg.ts';
import { BASSES, madeAtHz, strike, type Instrument } from '../src/core/dsp/kit.ts';
import type { Genre } from '../src/core/genre.ts';
import { KIT_FILES } from '../src/core/kit-files.ts';
import { gainToDb } from '../src/core/lib/decibels.ts';
import { midiToHz } from '../src/core/lib/pitch.ts';
import { atRate, heardAt, louder, RATE, withSilence, type Sound } from './kit-dsp.ts';
import { KIT_RECIPES, type KitRecipe, type Note, type PowerChord } from './kit-recipes.ts';
import { KitStudio } from './kit-studio.ts';

/** The computed voice of an instrument, playing another note. */
const voiceAt = (instrument: Instrument, hz: number, voice: Sound = strike(instrument, RATE)) =>
  atRate(voice, hz / madeAtHz(instrument)!);
/** The sound that a recording should be as loud as. */
const wantedAt = (instrument: Instrument, hz: number, voice: Sound = strike(instrument, RATE)) =>
  (BASSES as readonly Instrument[]).includes(instrument) ? voice : voiceAt(instrument, hz, voice);
/** Of the loudest part, with whatever silence follows. */
const loudnessDb = (sound: Sound, windowS: number) =>
  gainToDb(heardAt(withSilence(sound, windowS * RATE), windowS).gain);
const treated = { lengthS: 1, room: 0 } as const;

/** Makes a kit out of these recordings, and says how much louder each take is than the sound that it should be as loud as. */
function offDb(
  [instrument, recipe]: readonly [Instrument, Note | PowerChord],
  recordings: Readonly<Record<string, Sound>>,
) {
  const { heardS = 0.25 } = recipe;
  const studio = new KitStudio((file) => recordings[file]!, [0.3, 0]);
  return studio
    .make(instrument, recipe)
    .map(
      ({ sound, gain, hz }) =>
        loudnessDb(louder(sound, gain), heardS) - loudnessDb(wantedAt(instrument, hz!), heardS),
    );
}

describe('a recorded note', () => {
  // The highest one of a mallet is over before the ear has made up its mind.
  it.each(['stab', 'bell', 'twang', 'mallet'] as const)(
    'of a %s is as loud as the computed voice that plays the same note',
    (instrument) => {
      const midis = [57, 69, 81, 93];
      // Any other loudness, and another sound.
      const recordings = Object.fromEntries(
        midis.map((midi) => [`${midi}`, louder(voiceAt('keys', midiToHz(midi)), 0.2)]),
      );
      const recipe: Note = {
        ...{ kind: 'note', ...treated },
        notes: midis.map((midi) => [midi, `${midi}`]),
      };
      for (const db of offDb([instrument, recipe], recordings))
        expect(Math.abs(db)).toBeLessThan(0.1);
    },
  );

  it('is as loud as that too when it is over sooner than the ear listens', () => {
    const recipe: Note = {
      ...{ kind: 'note', ...treated, lengthS: 0.1 },
      notes: [[69, 'a']],
    };
    const [db] = offDb(['stab', recipe], { a: voiceAt('keys', midiToHz(69)) });
    expect(Math.abs(db!)).toBeLessThan(0.1);
  });

  it('of a guitar too, as long as its strokes last', () => {
    const strings = Object.fromEntries(
      [52, 59, 64].map((midi) => [`${midi}`, voiceAt('twang', midiToHz(midi))]),
    );
    const recipe: PowerChord = {
      ...{ kind: 'chord', heardS: 0.12, roots: [52], takes: 1, strumS: 0, ...treated },
      notes: [52, 59, 64].map((midi) => [midi, `${midi}`]),
    };
    const [db] = offDb(['chug', recipe], strings);
    expect(Math.abs(db!)).toBeLessThan(0.1);
  });

  it('of a bass is as loud as the voice at the pitch at which the owner has heard it', () => {
    const recipe: Note = { ...{ kind: 'note', ...treated }, notes: [[45, 'a']] };
    const recordings = { a: louder(voiceAt('picked', midiToHz(45)), 0.2) };
    const [db] = offDb(['upright', recipe], recordings);
    expect(Math.abs(db!)).toBeLessThan(0.1);
  });

  // The balance of a bridge counts on it, and a kit that was not built again would tell nobody.
  it.each(Object.entries(KIT_RECIPES) as [Genre, KitRecipe][])(
    'in the kit of %s, as it ships, is as loud as its voice is now',
    (genre, { sounds }) => {
      const kit = KIT_FILES[genre]!;
      const tape = decodeChannels(join(import.meta.dirname, '../public/kits', kit.file), RATE, 2);
      for (const [name, recipe] of Object.entries(sounds) as [Instrument, Note | PowerChord][]) {
        if (!['note', 'chord'].includes(recipe.kind)) continue;
        const { heardS = 0.25 } = recipe;
        const { channels, takes } = kit.sounds[name]!;
        const voice = strike(name, RATE);
        for (const { fromS, lengthS, gain, hz } of takes) {
          const [from, to] = [fromS, fromS + lengthS].map((atS) => Math.round(atS * RATE));
          const take = tape.slice(0, channels).map((side) => side.slice(from, to));
          const wanted = wantedAt(name, hz!, voice);
          const db = loudnessDb(louder(take, gain), heardS) - loudnessDb(wanted, heardS);
          expect(Math.abs(db), `${name} at ${hz} Hz`).toBeLessThan(0.5);
        }
      }
    },
  );
});
