// What the owner's Mac needs, checked without contacting any music service.
import { existsSync } from 'node:fs';
import { access, constants } from 'node:fs/promises';
import { libraryPath, openLibrary } from './config.ts';
import { findProgram, runProgram } from './programs.ts';
import { hasRoom, measureRoom, usableBytes } from './quota.ts';
import { describeRoom, describeSpace } from './words.ts';

export interface Check {
  name: string;
  /** `later` is worth knowing and stops nothing. */
  state: 'ready' | 'missing' | 'later';
  says: string;
  /** Homebrew name of what to install. */
  install?: string;
}

const STALE_DAYS = 60;
const DAY_MS = 86_400_000;

/** Days since a yt-dlp release, whose version is its date. Null for a version of another shape. */
export function ytDlpAgeDays(version: string, now: Date): number | null {
  const [, year, month, day] = /^(\d{4})\.(\d{1,2})\.(\d{1,2})/.exec(version) ?? [];
  if (!year) return null;
  return Math.floor((now.getTime() - Date.UTC(+year, +month! - 1, +day!)) / DAY_MS);
}

/** First line a program prints about its version. Null when it is missing or does not start. */
async function versionOf(program: string, flag: string, signal: AbortSignal) {
  if (!(await findProgram(program))) return null;
  const { code, stdout } = await runProgram(program, [flag], signal);
  return code === 0 ? (stdout.split('\n')[0] ?? '') : null;
}

async function checkYtDlp(signal: AbortSignal): Promise<Check> {
  const name = 'yt-dlp, which downloads';
  const version = await versionOf('yt-dlp', '--version', signal);
  if (version === null) return { name, state: 'missing', says: 'not installed', install: 'yt-dlp' };
  const age = ytDlpAgeDays(version, new Date());
  return age !== null && age > STALE_DAYS
    ? {
        name,
        state: 'later',
        says: `${version} is ${age} days old. If downloads fail, paste: brew upgrade yt-dlp`,
      }
    : { name, state: 'ready', says: version };
}

async function checkFfmpeg(signal: AbortSignal): Promise<Check> {
  const name = 'ffmpeg, which reads the audio';
  const [ffmpeg, ffprobe] = await Promise.all(
    ['ffmpeg', 'ffprobe'].map((program) => versionOf(program, '-version', signal)),
  );
  return ffmpeg && ffprobe
    ? { name, state: 'ready', says: ffmpeg.split(' ')[2] ?? 'installed' }
    : { name, state: 'missing', says: 'not installed', install: 'ffmpeg' };
}

/** yt-dlp needs it for YouTube only. Homebrew installs the two together. */
async function checkDeno(signal: AbortSignal): Promise<Check> {
  const name = 'deno, which YouTube needs';
  const version = await versionOf('deno', '--version', signal);
  return version === null
    ? { name, state: 'missing', says: 'not installed', install: 'deno' }
    : { name, state: 'ready', says: version.split(' ')[1] ?? 'installed' };
}

async function checkLibrary(): Promise<Check> {
  const name = 'The music folder';
  const wanted = libraryPath();
  try {
    const library = await openLibrary();
    await access(library, constants.W_OK);
    const room = await measureRoom(library);
    const says = hasRoom(room)
      ? `There is room for ${describeSpace(usableBytes(room))}.`
      : 'There is no room for more songs.';
    return {
      name,
      state: hasRoom(room) ? 'ready' : 'later',
      says: `${library}. ${describeRoom(room)} ${says}`,
    };
  } catch {
    return { name, state: 'missing', says: `cannot write to ${wanted}. Is the disk connected?` };
  }
}

async function checkTailscale(): Promise<Check> {
  const name = 'Tailscale, for the phone';
  const inApp = '/Applications/Tailscale.app/Contents/MacOS/Tailscale';
  return (await findProgram('tailscale')) || existsSync(inApp)
    ? { name, state: 'ready', says: 'installed' }
    : { name, state: 'later', says: 'not installed. Only the phone needs it; downloads do not' };
}

export async function checkMac(signal: AbortSignal): Promise<Check[]> {
  return Promise.all([
    { name: 'Node, which runs this', state: 'ready', says: process.versions.node },
    checkYtDlp(signal),
    checkDeno(signal),
    checkFfmpeg(signal),
    checkLibrary(),
    checkTailscale(),
  ]);
}
