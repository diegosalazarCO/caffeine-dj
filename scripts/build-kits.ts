// Makes the recordings of our own band from the libraries they come from:
//
//   npm run build-kits -- <folder with the originals>
//
// The folder holds one folder for each of `LIBRARIES`, laid out as on GitHub. The originals never enter the repo. If some are
// missing, the error says where to download them. Every version of a kit stays in git for ever, so build only what will ship.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { format, resolveConfig } from 'prettier';
import { decodeChannels, ffmpeg } from '../shared/ffmpeg.ts';
import { encodeWav } from '../shared/wav.ts';
import type { Instrument } from '../src/core/dsp/kit.ts';
import type { Genre } from '../src/core/genre.ts';
import type { KitFile, KitSounds, KitTake } from '../src/core/kit-files.ts';
import { gainToDb } from '../src/core/lib/decibels.ts';
import { roundTo } from '../src/core/lib/stats.ts';
import { KIT_LIMIT_BYTES } from './check-guardrails.ts';
import { latenessOf, lengthOf, RATE, type Sound } from './kit-dsp.ts';
import { KIT_RECIPES, LIBRARIES, type KitRecipe, type Recipe } from './kit-recipes.ts';
import { KitStudio, SOURCES, sourcesOf, type Made } from './kit-studio.ts';

const ROOT = join(import.meta.dirname, '..');
const KITS = join(ROOT, 'public/kits');
const TABLE = join(ROOT, 'src/core/kit-files.ts');

/** Of the two kits of a bridge, as a phone holds them. */
const MEMORY_LIMIT_BYTES = 25_000_000;
/** Below this the hi-hats begin to smear. */
const BITRATE = '96k';
/** Silence between two takes, longer than what the encoder smears. */
const GAP_S = 0.03;

/** The originals on this Mac. */
class Originals {
  private readonly folder: string;
  private readonly decoded = new Map<string, Sound>();

  constructor(folder: string) {
    this.folder = folder;
  }

  /** Stops with the addresses of all that are missing, before anything is made. */
  check(paths: readonly string[]): void {
    const missing = paths.filter((path) => !existsSync(join(this.folder, path)));
    if (missing.length)
      throw new Error(`Download these to ${this.folder}:\n${missing.map(addressOf).join('\n')}`);
    for (const path of paths) {
      const file = readFileSync(join(this.folder, path));
      const blob = createHash('sha1').update(`blob ${file.length}\0`).update(file).digest('hex');
      if (blob !== SOURCES[path])
        throw new Error(`${path} is not the file that the recipe was made for`);
    }
  }

  read(path: string): Sound {
    const known = this.decoded.get(path);
    if (known) return known;
    const sound = decodeChannels(join(this.folder, path), RATE, 2);
    this.decoded.set(path, sound);
    return sound;
  }
}

function addressOf(path: string): string {
  const library = path.slice(0, path.indexOf('/')) as keyof typeof LIBRARIES;
  const { repository, branch } = LIBRARIES[library];
  const file = path.slice(library.length + 1);
  return encodeURI(`https://raw.githubusercontent.com/${repository}/${branch}/${file}`).replace(
    '#',
    '%23',
  );
}

/** One file with every take of a kit, and where each of them is. */
function layOut(sounds: readonly (readonly [Instrument, Recipe, readonly Made[]])[]) {
  const gap = Math.round(GAP_S * RATE);
  const total = sounds
    .flatMap(([, , takes]) => takes)
    .reduce((sum, { sound }) => sum + lengthOf(sound) + gap, gap);
  const tape = [new Float32Array(total), new Float32Array(total)];
  let at = gap;
  const table = sounds.map(([instrument, recipe, takes]): [Instrument, KitSounds] => [
    instrument,
    {
      channels: recipe.isStereo ? 2 : 1,
      ...(recipe.pan !== undefined && { pan: recipe.pan }),
      takes: takes.map(({ sound, attackS, gain, isSoft, hz }): KitTake => {
        tape.forEach((side, i) => side.set(sound[i % sound.length]!, at));
        const fromS = at / RATE;
        at += lengthOf(sound) + gap;
        return {
          ...{ fromS: roundTo(fromS, 6), lengthS: roundTo(lengthOf(sound) / RATE, 6) },
          ...{ attackS: roundTo(attackS, 5), gain: roundTo(gain, 4) },
          ...(isSoft && { isSoft }),
          ...(hz && { hz: roundTo(hz, 2) }),
        };
      }),
    },
  ]);
  return { tape, table };
}

/** The same bytes on every run, and no name of the encoder inside. */
function encode(tape: Sound, output: string): void {
  const wav = join(tmpdir(), `kit-${process.pid}.wav`);
  writeFileSync(wav, encodeWav(tape, RATE));
  try {
    ffmpeg([
      ...['-i', wav, '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact'],
      ...['-c:a', 'libopus', '-b:a', BITRATE, '-ac', '2', '-ar', String(RATE), '-y', output],
    ]);
  } finally {
    rmSync(wav);
  }
}

const heldBytes = (table: readonly (readonly [Instrument, KitSounds])[]) =>
  table.reduce(
    (sum, [, { channels, takes }]) =>
      sum +
      takes.reduce(
        (all, { lengthS }) => all + lengthS * RATE * channels * Float32Array.BYTES_PER_ELEMENT,
        0,
      ),
    0,
  );

function buildKit(genre: Genre, { room, sounds }: KitRecipe, originals: Originals) {
  const studio = new KitStudio((file) => originals.read(file), room);
  const recipes = Object.entries(sounds) as [Instrument, Recipe][];
  const { tape, table } = layOut(
    recipes.map(([name, recipe]) => [name, recipe, studio.make(name, recipe)]),
  );
  const draft = join(KITS, `${genre}.webm`);
  encode(tape, draft);
  const bytes = readFileSync(draft);
  rmSync(draft);
  const file = `${genre}-${createHash('sha256').update(bytes).digest('hex').slice(0, 8)}.webm`;
  for (const old of readdirSync(KITS).filter((name) => name.startsWith(`${genre}-`)))
    rmSync(join(KITS, old));
  writeFileSync(join(KITS, file), bytes);

  const encoded = decodeChannels(join(KITS, file), RATE, 2);
  const takes = table.flatMap(([, { takes }]) => takes);
  const offBy = ({ fromS }: KitTake) => {
    const from = Math.round(fromS * RATE);
    return Math.abs(latenessOf(encoded[0]!.subarray(from), tape[0]!.subarray(from)));
  };
  const shift = Math.max(...takes.map(offBy));
  if (bytes.length > KIT_LIMIT_BYTES) throw new Error(`${genre} takes ${bytes.length} bytes`);
  if (shift > RATE / 1000) throw new Error(`${genre}: a take lies ${shift} samples off`);
  const held = heldBytes(table);
  console.log(
    `${genre}: ${takes.length} takes, ${(lengthOf(tape) / RATE).toFixed(1)} s, ${(bytes.length / 1000).toFixed(0)} kB, ` +
      `${(held / 1e6).toFixed(1)} MB in memory, ${shift} samples off at most`,
  );
  if (process.env['LEVELS'])
    for (const [name, { takes }] of table)
      console.log(
        `  ${name}: ${takes.map(({ gain, isSoft }) => `${isSoft ? 'soft ' : ''}${gainToDb(gain).toFixed(1)}`).join(', ')} dB`,
      );
  return { kit: { file, sounds: Object.fromEntries(table) } satisfies KitFile, held };
}

if (import.meta.main) {
  const [folder] = process.argv.slice(2);
  if (!folder) throw new Error('Use: npm run build-kits -- <folder with the originals>');
  const recipes = Object.entries(KIT_RECIPES) as [Genre, KitRecipe][];
  const originals = new Originals(folder);
  originals.check([
    ...new Set(recipes.flatMap(([, { sounds }]) => Object.values(sounds).flatMap(sourcesOf))),
  ]);
  mkdirSync(KITS, { recursive: true });
  const kits = recipes.map(
    ([genre, recipe]) => [genre, buildKit(genre, recipe, originals)] as const,
  );
  const [most = 0, second = 0] = kits.map(([, { held }]) => held).sort((a, b) => b - a);
  if (most + second > MEMORY_LIMIT_BYTES)
    throw new Error(`Two kits take ${((most + second) / 1e6).toFixed(1)} MB in memory`);

  const code = readFileSync(TABLE, 'utf8');
  const start = code.indexOf('export const KIT_FILES');
  const files = Object.fromEntries(kits.map(([genre, { kit }]) => [genre, kit]));
  const table = `export const KIT_FILES: Partial<Record<Genre, KitFile>> = ${JSON.stringify(files)};\n`;
  const style = { ...(await resolveConfig(TABLE)), filepath: TABLE };
  writeFileSync(TABLE, await format(code.slice(0, start) + table, style));
}
