// Ears for agents that cannot hear: measures an audio file and draws its spectrogram.
//
//   node scripts/listen.ts mix.wav --bpm 124 --first-beat 0.12 --from 30 --to 62 --png mix.png
//
// Prints JSON. Needs ffmpeg on the PATH.
import { parseArgs } from 'node:util';
import { audioInput, decodeMono, ffmpeg, filterLog, type Excerpt } from '../shared/ffmpeg.ts';
import { quantile, roundTo } from '../src/core/lib/stats.ts';

const RATE = 22_050;
const HOP = 22; // about 1 ms

export interface ListenOptions extends Excerpt {
  /** Expected tempo. Without it the beat check is skipped. */
  bpm?: number;
  /** Seconds from the start of the file (not of the excerpt) to any beat. */
  firstBeat?: number;
}

export interface Report {
  durationS: number;
  integratedLufs: number;
  truePeakDbtp: number;
  /** Lowest and highest 3-second loudness against the median, in LU. A smooth mix stays close to 0. */
  loudnessDip: { lu: number; atS: number };
  loudnessBump: { lu: number; atS: number };
  /** Gaps below -60 dBFS lasting 50 ms or more. */
  silences: { startS: number; endS: number }[];
  beats?: {
    /** How far the attacks sit from the grid. The offset is constant bias; the spread is wobble. */
    offsetMs: number;
    spreadMs: number;
    /** Share of beats with a clear attack near the grid. Below 0.7, do not trust the two numbers. */
    found: number;
  };
}

function checkBeats(file: string, options: ListenOptions & { bpm: number }): Report['beats'] {
  const samples = decodeMono(file, RATE, options);

  // Attack strength: how much louder the next 8 ms are than the last 8 ms.
  const power = new Float64Array(Math.floor(samples.length / HOP));
  for (let i = 0; i < power.length; i++)
    for (let j = 0; j < HOP; j++) power[i]! += samples[i * HOP + j]! ** 2;
  const attack = power.map((_, i) => {
    let before = 1e-6;
    let after = 1e-6;
    for (let k = 1; k <= 8; k++) {
      before += power[i - k] ?? 0;
      after += power[i + k - 1] ?? 0;
    }
    return Math.log(after / before);
  });

  const hopS = HOP / RATE;
  const beatS = 60 / options.bpm;
  const reach = Math.round(beatS / 8 / hopS); // a 32nd note either side
  const phase = (options.firstBeat ?? 0) - (options.from ?? 0);
  const errors: number[] = [];
  let beats = 0;
  for (let t = ((phase % beatS) + beatS) % beatS; t < power.length * hopS - beatS / 8; t += beatS) {
    beats++;
    const centre = Math.round(t / hopS);
    let best = Math.max(0, centre - reach);
    for (let i = best; i <= centre + reach; i++) if (attack[i]! > attack[best]!) best = i;
    if (attack[best]! > 0.7) errors.push((best * hopS - t) * 1000);
  }
  return {
    offsetMs: roundTo(quantile(errors, 0.5), 1),
    spreadMs: roundTo(quantile(errors, 0.95) - quantile(errors, 0.05), 1),
    found: roundTo(errors.length / beats, 2),
  };
}

export function listen(file: string, options: ListenOptions = {}): Report {
  const start = options.from ?? 0;
  const filter = 'silencedetect=noise=-60dB:d=0.05,ebur128=peak=true:dualmono=true:framelog=info';
  const log = filterLog(file, filter, options);
  const summary = log.slice(log.lastIndexOf('Summary:'));
  const number = (text: string, pattern: RegExp) => Number(text.match(pattern)?.[1] ?? NaN);

  const frames = [...log.matchAll(/t:\s*([\d.]+)\s.*?S:\s*(-?[\d.]+)/g)].map((m) => ({
    atS: Number(m[1]),
    lufs: Number(m[2]),
  }));
  const durationS = frames.at(-1)?.atS ?? 0;
  // The 3-second window is only full after 3 seconds.
  const full = frames.filter((frame) => frame.atS >= 3);
  const median = quantile(
    full.map((frame) => frame.lufs),
    0.5,
  );
  const extreme = (sign: 1 | -1) => {
    const none = { atS: 0, lufs: median };
    const found = full.reduce((a, b) => (sign * b.lufs > sign * a.lufs ? b : a), none);
    return { lu: roundTo(found.lufs - median, 1), atS: roundTo(found.atS + start, 1) };
  };

  const starts = [...log.matchAll(/silence_start: (-?[\d.]+)/g)].map((m) => Number(m[1]));
  const ends = [...log.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]));

  return {
    durationS: roundTo(durationS, 1),
    integratedLufs: number(summary, /I:\s*(-?[\d.]+) LUFS/),
    truePeakDbtp: number(summary, /Peak:\s*(-?[\d.]+) dBFS/),
    loudnessDip: extreme(-1),
    loudnessBump: extreme(1),
    silences: starts.map((s, i) => ({
      startS: roundTo(Math.max(0, s) + start, 2),
      endS: roundTo((ends[i] ?? durationS) + start, 2),
    })),
    ...(options.bpm ? { beats: checkBeats(file, { ...options, bpm: options.bpm }) } : {}),
  };
}

export function drawSpectrogram(file: string, png: string, options: ListenOptions = {}): void {
  const graph =
    '[0:a:0]asplit[a][b];[a]showwavespic=s=1600x200:split_channels=0,format=rgb24[wave];' +
    '[b]showspectrumpic=s=1600x600:legend=0:scale=log:fscale=log:stop=16000,format=rgb24[spec];' +
    '[wave][spec]vstack';
  ffmpeg([...audioInput(file, options), '-filter_complex', graph, '-frames:v', '1', '-y', png]);
}

if (import.meta.main) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      bpm: { type: 'string' },
      'first-beat': { type: 'string' },
      from: { type: 'string' },
      to: { type: 'string' },
      png: { type: 'string' },
    },
  });
  const file = positionals[0];
  if (!file) {
    console.error(
      'Usage: node scripts/listen.ts <file> [--bpm N --first-beat S] [--from S --to S] [--png out.png]',
    );
    process.exit(1);
  }
  const options = Object.fromEntries(
    Object.entries({
      bpm: values.bpm,
      firstBeat: values['first-beat'],
      from: values.from,
      to: values.to,
    }).flatMap(([key, value]) => (value === undefined ? [] : [[key, Number(value)]])),
  );
  console.log(JSON.stringify(listen(file, options), null, 2));
  if (values.png) drawSpectrogram(file, values.png, options);
}
