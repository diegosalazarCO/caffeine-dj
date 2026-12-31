// A throwaway Mac for the tests: its own programs, its own library, its own ports.
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync } from 'node:fs';
import { rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ffmpeg } from '../../shared/ffmpeg.ts';
import type { CachedTrack } from '../cache.ts';
import type { FakeTrack, Scenario } from './yt-dlp-stand-in.ts';

const BRIDGE = path.join(import.meta.dirname, '..');
const STAND_IN = path.join(import.meta.dirname, 'yt-dlp-stand-in.ts');

/** A playlist, as far as `checkPlaylistUrl` can tell. The stand-in answers for any address. */
export const LINK = 'https://music.youtube.com/playlist?list=PL1';
/** What no sentence for the owner may look like. */
export const STACK_TRACE = /\n\s+at |node:internal/;

export interface Finished {
  code: number | null;
  /** Everything printed, in order. */
  text: string;
}

export interface RunningCommand {
  pid: number;
  finished: Promise<Finished>;
  /** Resolves when the output matches. */
  sees(pattern: RegExp): Promise<void>;
  kill(signal: NodeJS.Signals): void;
  /** Interrupts it and everything it started that is still in its group, as a terminal does. */
  ctrlC(): void;
}

export class FakeMac {
  readonly root = realpathSync(mkdtempSync(path.join(tmpdir(), 'mac-')));
  readonly library = path.join(this.root, 'DJ-Crates');
  readonly bin = path.join(this.root, 'bin');
  /** Three seconds of a quiet tone, in the format most downloads have. */
  readonly tone = path.join(this.root, 'tone.webm');
  readonly port: number;
  /** What a test adds to the environment of the commands it starts from here on. */
  readonly settings: Record<string, string> = {};
  #scenario = path.join(this.root, 'scenario.json');
  readonly #started: number[] = [];

  constructor() {
    // The bridge uses this port, the two below it are its locks, and test files run at the same time.
    this.port = 10_000 + Math.floor(Math.random() * 7000) * 3;
    mkdirSync(this.library);
    mkdirSync(this.bin);
    renderTone(this.tone, 3);
    for (const program of ['node', 'ffmpeg', 'ffprobe']) this.link(program);
    this.install('yt-dlp', `exec node "${STAND_IN}" "${this.#scenario}" "$@"`);
  }

  /** Makes one of the developer's own programs available. */
  link(program: string): void {
    const found = (process.env.PATH ?? '')
      .split(path.delimiter)
      .map((dir) => path.join(dir, program))
      .find(existsSync);
    if (!found) throw new Error(`The tests need ${program}`);
    symlinkSync(realpathSync(found), path.join(this.bin, program));
  }

  /** Adds a program, as the body of a shell script. */
  install(name: string, body: string): void {
    const file = path.join(this.bin, name);
    // Writing through a link from `link` would overwrite the developer's own program.
    rmSync(file, { force: true });
    writeFileSync(file, `#!/bin/sh\n${body}\n`);
    chmodSync(file, 0o755);
  }

  uninstall(name: string): void {
    rmSync(path.join(this.bin, name));
  }

  /** What yt-dlp finds from now on. Tracks without an audio file get the tone. */
  playlist(scenario: Scenario): void {
    const tracks = scenario.tracks.map((track) => ({ audio: this.tone, ...track }));
    writeFileSync(this.#scenario, JSON.stringify({ ...scenario, tracks }));
  }

  /** What yt-dlp was asked so far. */
  ytDlpLog(): [event: string, detail: any][] {
    const file = `${this.#scenario}.log`;
    if (!existsSync(file)) return [];
    return readFileSync(file, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
  }

  /** How many times a download was started, not counting looks at the list. */
  downloads(): number {
    return this.ytDlpLog().filter(([event, run]) => event === 'run' && !run.args.includes('-J'))
      .length;
  }

  /** Only this folder on the PATH: a real yt-dlp could be anywhere else. */
  get env(): NodeJS.ProcessEnv {
    return {
      PATH: this.bin,
      HOME: this.root,
      LANG: 'C.UTF-8',
      TMPDIR: this.root,
      DJ_CRATES: this.library,
      PORT: String(this.port),
      DJ_LOCK_PORT: String(this.port - 2),
      ...this.settings,
    };
  }

  /** Starts one of the bridge's commands the way npm would. */
  start(script: string, ...args: string[]): RunningCommand {
    return this.exec('node', path.join(BRIDGE, script), ...args);
  }

  exec(program: string, ...args: string[]): RunningCommand {
    const child = spawn(program, args, {
      env: this.env,
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true, // a group of its own, like a command in a terminal
    });
    this.#started.push(child.pid!);
    let text = '';
    const waiting = new Set<() => void>();
    for (const stream of [child.stdout, child.stderr])
      stream.on('data', (chunk) => {
        text += chunk;
        for (const check of waiting) check();
      });
    return {
      pid: child.pid!,
      finished: new Promise((resolve) => child.on('close', (code) => resolve({ code, text }))),
      sees: (pattern) =>
        new Promise((resolve) => {
          const check = () => {
            if (!pattern.test(text)) return;
            waiting.delete(check);
            resolve();
          };
          waiting.add(check);
          check();
        }),
      kill: (signal) => child.kill(signal),
      ctrlC: () => process.kill(-child.pid!, 'SIGINT'),
    };
  }

  run(script: string, ...args: string[]): Promise<Finished> {
    return this.start(script, ...args).finished;
  }

  /** Also ends what a failed test left running: without this folder it would go on for ever. */
  destroy(): void {
    for (const group of this.#started) {
      try {
        process.kill(-group, 'SIGKILL');
      } catch {
        // It has ended by itself.
      }
    }
    rmSync(this.root, { recursive: true, force: true });
  }
}

/** What bpm-cache.jsonl holds, by its key. */
export function storedTracks(library: string): Map<string, CachedTrack> {
  const file = path.join(library, 'bpm-cache.jsonl');
  const lines = existsSync(file) ? readFileSync(file, 'utf8').split('\n') : [];
  const whole = lines.filter((line) => line.endsWith('}')).map((line) => JSON.parse(line));
  return new Map(whole.map(({ key, ...track }) => [key, track]));
}

export function isRunning(pid: number): boolean {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
}

/** The tones made so far, by what was asked for. */
const rendered = new Map<string, Buffer>();

/**
 * Writes a 440 Hz tone. The file name decides the format. ffmpeg renders each kind of tone once for a
 * test file, and whoever asks for it again gets the same bytes: starting ffmpeg takes 40 ms.
 */
export function renderTone(
  file: string,
  seconds: number,
  tags: Record<string, string> = {},
  gain = 1,
): void {
  const asked = JSON.stringify([path.extname(file), seconds, tags, gain]);
  const known = rendered.get(asked);
  if (known) return writeFileSync(file, known);
  const metadata = Object.entries(tags).flatMap(([tag, value]) => ['-metadata', `${tag}=${value}`]);
  const tone = `sine=frequency=440:sample_rate=48000:duration=${seconds}`;
  ffmpeg(['-f', 'lavfi', '-i', tone, '-af', `volume=${gain}`, ...metadata, '-y', file]);
  rendered.set(asked, readFileSync(file));
}

export const track = (id: string, more: Partial<FakeTrack> = {}): FakeTrack => ({
  ...{ id, title: `Song ${id}`, durationS: 200 },
  ...more,
});
