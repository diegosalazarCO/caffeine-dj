// Makes the demo's audio files and its manifest from the original downloads:
//
//   node scripts/demo-tracks.ts <folder with discipline.mp3, bust-this.mp3 and the others>
//
// The originals never enter the repo. If one is missing, the error says where to download it.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { format, resolveConfig } from 'prettier';
import { soundOf } from '../shared/ears.ts';
import { decodeMono, ffmpeg, filterLog } from '../shared/ffmpeg.ts';
import { loudnessFilter, readLoudness } from '../shared/loudness.ts';
import { analyseMusic, ANALYSIS_RATE } from '../src/core/analysis.ts';
import type { TrackAnalysis } from '../src/core/track.ts';
import { demoSet, type DemoTrack, type Recipe } from './demo-set.ts';
import { beatErrors } from './grid-check.ts';
import { LICENSES } from './licenses.ts';

const PUBLIC = join(import.meta.dirname, '../public');
/** Raise it when the numbers of an unchanged file would come out different. */
const ANALYSIS_VERSION = 1;
const BEATS_PER_BAR = 4;
/** Highest peak between samples of an encoded file. */
const CEILING_DBTP = -1;
/** The ears hear all of a demo song: in one this short, five moments are too few to agree on its moods. */
const MOMENT_S = 3;
/** Checked by hand against drums, bass and where the parts of the song begin, so the DJ may trust it. */
const GRID_CONFIDENCE = 1;

/** The file starts this long before its first beat, so that the attack is whole. */
const LEAD_IN_S = 0.03;
const FADE_IN_S = 0.01;
/** The music fades out in the second after its last bar. */
const FADE_OUT_S = 1;
/** Where the last bar ends in the encoded file. */
const musicEndS = ({ bpm, bars }: Recipe) => LEAD_IN_S + (bars * BEATS_PER_BAR * 60) / bpm;

function encode(recipe: Recipe, original: string, output: string) {
  const { downbeatS, gainDb } = recipe;
  const endS = musicEndS(recipe);
  const startS = downbeatS - LEAD_IN_S;
  const chain = [
    `[0:a:0]atrim=${startS}:${startS + endS + FADE_OUT_S}`,
    'asetpts=PTS-STARTPTS',
    `volume=${gainDb}dB`,
    'aresample=48000',
    `afade=t=in:d=${FADE_IN_S}`,
    `afade=t=out:st=${endS}:d=${FADE_OUT_S}`,
  ];
  ffmpeg([
    ...['-i', original, '-filter_complex', `${chain.join(',')}[out]`, '-map', '[out]'],
    // Bit-exact: the same bytes on every run, and no name of the encoder inside.
    ...['-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact'],
    ...['-c:a', 'libopus', '-b:a', '112k', '-ac', '2', '-ar', '48000', '-y', output],
  ]);
}

function analyse(recipe: Recipe, file: string): TrackAnalysis {
  const { integratedLufs, peakDb } = readLoudness(filterLog(file, loudnessFilter('sample')));
  const mono = decodeMono(file, ANALYSIS_RATE);
  const { key } = analyseMusic(mono);
  return {
    version: ANALYSIS_VERSION,
    // Not rounded: ending a hair earlier would cost the whole last bar.
    musicEndS: musicEndS(recipe),
    grid: {
      bpm: recipe.bpm,
      firstDownbeatS: LEAD_IN_S,
      confidence: GRID_CONFIDENCE,
      beatsPerBar: BEATS_PER_BAR,
      feel: 'straight',
    },
    ...(key && { key }),
    integratedLufs,
    samplePeakDb: peakDb,
    cues: recipe.cues,
    sound: soundOf(mono, mono.length / ANALYSIS_RATE / MOMENT_S),
  };
}

function findOriginal(folder: string, { id, original }: Recipe): string {
  const file = join(folder, `${id}.mp3`);
  if (!existsSync(file)) throw new Error(`Download ${original.url} to ${file}`);
  const sha256 = createHash('sha256').update(readFileSync(file)).digest('hex');
  if (sha256 !== original.sha256)
    throw new Error(`${file} is not the file the recipe was made for`);
  return file;
}

function makeTrack(recipe: Recipe, original: string): DemoTrack {
  const { id, title, artist, genre, license, sourceUrl } = recipe;
  const file = `demo-tracks/${id}.webm`;
  const output = join(PUBLIC, file);
  encode(recipe, original, output);

  const { peakDb } = readLoudness(filterLog(output, loudnessFilter('true')));
  if (peakDb > CEILING_DBTP) throw new Error(`${id} peaks at ${peakDb} dBTP: lower its gain`);
  const analysis = analyse(recipe, output);
  console.log(
    `${id}: ${statSync(output).size} bytes, ${analysis.integratedLufs} LUFS, ${peakDb} dBTP, ` +
      `beats off by ${beatErrors(output, analysis).map(({ medianMs }) => medianMs)} ms per 30 s`,
  );
  const licenseUrl = LICENSES[license];
  return { id, file, title, artist, genre, license, licenseUrl, sourceUrl, analysis };
}

const folder = process.argv[2];
if (!folder) {
  console.error('Usage: node scripts/demo-tracks.ts <folder with the original MP3 files>');
  process.exit(1);
}
mkdirSync(join(PUBLIC, 'demo-tracks'), { recursive: true });
// All of them are found and checked before the first one is encoded.
const originals = demoSet.map((recipe) => [recipe, findOriginal(folder, recipe)] as const);
const tracks = originals.map(([recipe, original]) => makeTrack(recipe, original));
const manifest = join(PUBLIC, 'demo-manifest.json');
const style = { ...(await resolveConfig(manifest)), filepath: manifest };
writeFileSync(manifest, await format(JSON.stringify({ tracks }), style));
