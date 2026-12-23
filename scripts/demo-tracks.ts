// Makes the demo's audio files and its manifest from the original downloads:
//
//   node scripts/demo-tracks.ts <folder with rising-sun.mp3, ode-to-joy.mp3 and the others>
//
// The originals never enter the repo. If one is missing, the error says where to download it.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { format, resolveConfig } from 'prettier';
import { ffmpeg, filterLog } from '../shared/ffmpeg.ts';
import { loudnessFilter, readLoudness } from '../shared/loudness.ts';
import { roundTo } from '../src/core/lib/stats.ts';
import type { BeatGrid, TrackAnalysis } from '../src/core/track.ts';
import { demoSet, type DemoTrack, type Recipe } from './demo-set.ts';
import { beatErrors } from './grid-check.ts';

const PUBLIC = join(import.meta.dirname, '../public');
/** Raise it when the numbers of an unchanged file would come out different. */
const ANALYSIS_VERSION = 1;
const BEATS_PER_BAR = 4;
/** Highest peak between samples of an encoded file. */
const CEILING_DBTP = -1;
/** Checked by hand against chords, bass, drums and the famous tune, so the DJ may trust them. */
const CONFIDENCE = { grid: 1, key: 0.9 };

/** The file starts this long before its first beat, so that the attack is whole. */
const LEAD_IN_S = 0.03;
const FADE_IN_S = 0.01;
/** The music fades out in the second after its last bar. */
const FADE_OUT_S = 1;
/** Two parts are joined this long before the beat, whose attack hides the seam. */
const JOIN_LEAD_S = 0.006;
const JOIN_S = 0.004;

/** Everything about a song that follows from its recipe. Times are seconds in the encoded file. */
function timing({ bpm, bars, retune, drift }: Recipe) {
  const speed = retune ? retune.toHz / retune.fromHz : 1;
  const beatS = 60 / (bpm * speed);
  const beatsS = Array.from({ length: bars * BEATS_PER_BAR + 1 }, (_, beat) => {
    if (!drift) return LEAD_IN_S / speed + beat * beatS;
    const share = (beat / BEATS_PER_BAR - drift.fromBar) / (drift.toBar - drift.fromBar);
    return LEAD_IN_S + beat * beatS + Math.min(1, Math.max(0, share)) * drift.byS;
  });
  return { speed, beatsS, musicEndS: beatsS.at(-1)! };
}

function gridOf(recipe: Recipe): BeatGrid {
  const { beatsS, speed } = timing(recipe);
  const first = beatsS[0]!;
  const averageBpm = ((beatsS.length - 1) * 60) / (beatsS.at(-1)! - first);
  return {
    bpm: recipe.drift ? averageBpm : recipe.bpm * speed,
    firstDownbeatS: roundTo(first, 4),
    confidence: CONFIDENCE.grid,
    ...(recipe.drift && { beatsS: beatsS.map((beatS) => roundTo(beatS, 4)) }),
    beatsPerBar: BEATS_PER_BAR,
    feel: 'straight',
  };
}

function encode(recipe: Recipe, original: string, output: string) {
  const { bpm, downbeatS, skip, retune, gainDb, limit } = recipe;
  const { speed, musicEndS } = timing(recipe);
  const skippedS = skip ? (skip.beats * 60) / bpm : 0;
  const startS = downbeatS - LEAD_IN_S;
  const endS = startS + (musicEndS + FADE_OUT_S) * speed + skippedS;
  const cut = (fromS: number, toS: number) => `[0:a:0]atrim=${fromS}:${toS},asetpts=PTS-STARTPTS`;

  let source = cut(startS, endS);
  if (skip) {
    const joinS = downbeatS + (skip.beforeBar * BEATS_PER_BAR * 60) / bpm - JOIN_LEAD_S;
    source =
      `${cut(startS, joinS + JOIN_S)}[before];${cut(joinS + skippedS, endS)}[after];` +
      `[before][after]acrossfade=d=${JOIN_S}`;
  }
  const chain = [
    source,
    ...(retune ? [`asetrate=${retune.toHz}`] : []),
    `volume=${gainDb}dB`,
    // At four times the rate it also catches peaks between samples.
    ...(limit ? ['aresample=192000', `alimiter=limit=-2dB:level=0:latency=1`] : []),
    'aresample=48000',
    `afade=t=in:d=${FADE_IN_S}`,
    `afade=t=out:st=${musicEndS}:d=${FADE_OUT_S}`,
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
  return {
    version: ANALYSIS_VERSION,
    musicEndS: roundTo(timing(recipe).musicEndS, 4),
    grid: gridOf(recipe),
    key: { camelot: recipe.camelot, confidence: CONFIDENCE.key },
    integratedLufs,
    samplePeakDb: peakDb,
    cues: recipe.cues,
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
  const { id, title, artist, genre, license, licenseUrl, sourceUrl } = recipe;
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
