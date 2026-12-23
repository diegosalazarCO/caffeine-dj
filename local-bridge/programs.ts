import { spawn, type ChildProcessByStdio } from 'node:child_process';
import { access, constants } from 'node:fs/promises';
import path from 'node:path';
import type { Readable } from 'node:stream';
import { programEnv } from '../shared/programs.ts';
import { Problem } from './problem.ts';

const GRACE_MS = 10_000;

/** Finds a program the way a terminal would. Null when it is not installed. */
export async function findProgram(name: string): Promise<string | null> {
  for (const dir of (process.env.PATH ?? '').split(path.delimiter)) {
    const file = path.join(dir, name);
    if (
      await access(file, constants.X_OK).then(
        () => true,
        () => false,
      )
    )
      return file;
  }
  return null;
}

/** Everything a download needs, by Homebrew name. ffprobe comes with ffmpeg. */
export async function requireDownloadTools(signal: AbortSignal): Promise<void> {
  const found = await Promise.all(['yt-dlp', 'ffmpeg', 'ffprobe'].map(findProgram));
  const missing = [...(found[0] ? [] : ['yt-dlp']), ...(found[1] && found[2] ? [] : ['ffmpeg'])];
  if (missing.length)
    throw new Problem(
      `Your Mac needs ${missing.join(' and ')} first. Paste this, then try again:\n\n  brew install ${missing.join(' ')}\n`,
    );
  const started = await Promise.all([
    firstLine('ffmpeg', '-version', signal),
    firstLine('ffprobe', '-version', signal),
  ]);
  // Every song would look damaged.
  if (started.includes(null))
    throw new Problem(
      'ffmpeg is on your Mac but does not start. Paste this, then try again:\n\n  brew reinstall ffmpeg\n',
    );
}

/**
 * The first line a program prints about its version. Null when it does not start, as after Homebrew has
 * replaced something that it needs.
 */
export async function firstLine(
  program: string,
  flag: string,
  signal: AbortSignal,
): Promise<string | null> {
  const failed = { code: null, stdout: '' };
  const { code, stdout } = await runProgram(program, [flag], signal).catch(() => failed);
  return code === 0 ? stdout.split('\n')[0]! : null;
}

export interface StartedProgram {
  child: ChildProcessByStdio<null, Readable, Readable>;
  exited: Promise<number | null>;
}

/**
 * Starts a program and stops it with SIGINT when `signal` aborts, so that it can clean up.
 *
 * It gets a process group of its own because Ctrl-C reaches everything in the terminal's group. It
 * would be interrupted by the terminal and again by us, and abandon its own cleaning.
 */
export function startProgram(
  name: string,
  args: readonly string[],
  signal: AbortSignal,
): StartedProgram {
  const child = spawn(name, args, {
    shell: false,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: programEnv(),
  });
  let force: NodeJS.Timeout | undefined;
  const stop = () => {
    child.kill('SIGINT');
    force = setTimeout(() => {
      try {
        if (child.pid) process.kill(-child.pid, 'SIGKILL'); // the whole group, ffmpeg included
      } catch {
        // It ended just now.
      }
    }, GRACE_MS);
  };
  // Attached before any await: a missing program would otherwise crash Node.
  const exited = new Promise<number | null>((resolve, reject) => {
    child.on('error', reject);
    child.on('close', resolve);
  }).finally(() => {
    clearTimeout(force);
    signal.removeEventListener('abort', stop);
  });
  exited.catch(() => {}); // still handled where it is awaited
  if (signal.aborted) stop();
  else signal.addEventListener('abort', stop, { once: true });
  return { child, exited };
}

/**
 * Hands over a program's output line by line. Not `readline`, which also ends a line at a lone carriage
 * return: yt-dlp writes "ERROR: \r[download] Got error…" when a connection breaks, and the reason
 * would be lost.
 */
export function eachLine(stream: Readable, onLine: (line: string) => void): void {
  let rest = '';
  stream.setEncoding('utf8');
  stream.on('data', (text: string) => {
    const lines = (rest + text).split('\n');
    rest = lines.pop()!;
    lines.forEach(onLine);
  });
  stream.on('end', () => rest && onLine(rest));
}

/** Runs a program to its end and returns what it printed. */
export async function runProgram(
  name: string,
  args: readonly string[],
  signal: AbortSignal,
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  const { child, exited } = startProgram(name, args, signal);
  const [stdout, stderr] = [child.stdout, child.stderr].map((stream) => {
    const chunks: Buffer[] = [];
    stream.on('data', (chunk: Buffer) => chunks.push(chunk));
    return () => Buffer.concat(chunks).toString();
  }) as [() => string, () => string];
  const code = await exited;
  return { code, stdout: stdout(), stderr: stderr() };
}
