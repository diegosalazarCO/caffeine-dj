// The one place that runs ffmpeg. Used by scripts/ and local-bridge/.
import { spawnSync } from 'node:child_process';

export interface Excerpt {
  /** Seconds from the start of the file. */
  from?: number;
  to?: number;
}

/** Arguments that open a file, or part of it. */
export function audioInput(file: string, { from, to }: Excerpt = {}): string[] {
  return [
    ...(from ? ['-ss', String(from)] : []),
    ...(to ? ['-to', String(to)] : []),
    ...['-i', file],
  ];
}

const FIRST_AUDIO = ['-map', '0:a:0'];

export function ffmpeg(args: string[]): { stdout: Buffer; log: string } {
  const run = spawnSync('ffmpeg', ['-hide_banner', '-nostdin', '-nostats', ...args], {
    maxBuffer: 2 ** 30,
  });
  if (run.error) throw new Error(`Could not start ffmpeg: ${run.error.message}`);
  const log = run.stderr.toString();
  if (run.status !== 0) throw new Error(`ffmpeg failed:\n${log}`);
  return { stdout: run.stdout, log };
}

/** Runs an audio filter for the measurements it logs, and returns the log. */
export function filterLog(file: string, filter: string, excerpt?: Excerpt): string {
  return ffmpeg([...audioInput(file, excerpt), ...FIRST_AUDIO, '-af', filter, '-f', 'null', '-'])
    .log;
}

export function decodeMono(file: string, sampleRate: number, excerpt?: Excerpt): Float32Array {
  const format = ['-ac', '1', '-ar', String(sampleRate), '-f', 'f32le', '-'];
  const { buffer, byteOffset, length } = ffmpeg([
    ...audioInput(file, excerpt),
    ...FIRST_AUDIO,
    ...format,
  ]).stdout;
  return new Float32Array(buffer.slice(byteOffset, byteOffset + length));
}
