// What the owner's Mac needs, checked without contacting any music service.
import { existsSync } from 'node:fs';
import { access, constants } from 'node:fs/promises';
import { libraryPath, openLibrary } from './config.ts';
import { findProgram, firstLine } from './programs.ts';
import { hasRoom, measureRoom, usableBytes } from './quota.ts';
import { describeRoom, describeSpace } from './words.ts';

export interface Check {
  name: string;
  /** `later` is worth knowing and stops nothing. */
  state: 'ready' | 'missing' | 'broken' | 'later';
  says: string;
  /** What Homebrew calls it, when Homebrew can put it right. */
  formula?: string;
}

const STALE_DAYS = 60;
const DAY_MS = 86_400_000;

/** Days since a yt-dlp release, whose version is its date. Null for a version of another shape. */
export function ytDlpAgeDays(version: string, now: Date): number | null {
  const [, year, month, day] = /^(\d{4})\.(\d{1,2})\.(\d{1,2})/.exec(version) ?? [];
  if (!year) return null;
  return Math.floor((now.getTime() - Date.UTC(+year, +month! - 1, +day!)) / DAY_MS);
}

/** `word` is where the version stands in the first line that a program prints about it. */
async function checkProgram(
  { name, formula, flag = '--version', word = 0 }: ProgramFacts,
  signal: AbortSignal,
  program = formula,
): Promise<Check> {
  if (!(await findProgram(program)))
    return { name, formula, state: 'missing', says: 'not installed' };
  const line = await firstLine(program, flag, signal);
  return line === null
    ? { name, formula, state: 'broken', says: 'it is on your Mac but does not start' }
    : { name, state: 'ready', says: line.split(' ')[word] ?? 'installed' };
}

interface ProgramFacts {
  name: string;
  formula: string;
  flag?: string;
  word?: number;
}

async function checkYtDlp(signal: AbortSignal): Promise<Check> {
  const check = await checkProgram({ name: 'yt-dlp, which downloads', formula: 'yt-dlp' }, signal);
  const age = check.state === 'ready' ? ytDlpAgeDays(check.says, new Date()) : null;
  if (age === null || age <= STALE_DAYS) return check;
  const says = `${check.says} is ${age} days old. If downloads fail, paste: brew upgrade yt-dlp`;
  return { ...check, state: 'later', says };
}

async function checkFfmpeg(signal: AbortSignal): Promise<Check> {
  const name = 'ffmpeg, which reads the audio';
  const facts = { name, formula: 'ffmpeg', flag: '-version', word: 2 };
  const ffmpeg = await checkProgram(facts, signal);
  return ffmpeg.state === 'ready' ? checkProgram(facts, signal, 'ffprobe') : ffmpeg;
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
    // yt-dlp needs it for YouTube only. Homebrew installs the two together.
    checkProgram({ name: 'deno, which YouTube needs', formula: 'deno', word: 1 }, signal),
    checkFfmpeg(signal),
    checkLibrary(),
    checkTailscale(),
  ]);
}
