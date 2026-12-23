// What the three commands share: Ctrl-C, questions, and sentences instead of stack traces.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { programEnv } from '../shared/programs.ts';
import { Problem } from './problem.ts';

/** Runs a command until it ends or the owner presses Ctrl-C. Its result is the exit code. */
export async function runCommand(command: (signal: AbortSignal) => Promise<number>): Promise<void> {
  const controller = new AbortController();
  // SIGHUP comes from closing the window.
  for (const name of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const)
    process.on(name, () => controller.abort());
  // Closing the window can also break a write before its SIGHUP is handled. Left alone, that ends us
  // on the spot, with yt-dlp still running and the lock free.
  for (const stream of [process.stdout, process.stderr])
    stream.on('error', () => controller.abort());
  try {
    process.exitCode = await command(controller.signal);
  } catch (error) {
    if (controller.signal.aborted) console.error('\nStopped.');
    else if (error instanceof Problem) console.error(`\n${error.message}`);
    else console.error(error);
    process.exitCode = 1;
  }
  if (controller.signal.aborted) process.exitCode = 130;
}

/** Asks a question in the terminal. An empty answer means `fallback`. */
export async function ask(question: string, signal: AbortSignal, fallback = ''): Promise<string> {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  const closed = new AbortController();
  terminal.once('SIGINT', () => process.kill(process.pid, 'SIGINT'));
  terminal.once('close', () => closed.abort()); // Ctrl-D
  try {
    const hint = fallback && ` [${fallback}]`;
    const both = AbortSignal.any([signal, closed.signal]);
    return (await terminal.question(`${question}${hint}: `, { signal: both })).trim() || fallback;
  } catch {
    throw signal.aborted ? signal.reason : new Problem('No answer, so nothing was done.');
  } finally {
    terminal.close();
  }
}

/** Keeps the Mac from sleeping until this process ends. Does nothing on other systems. */
export function stayAwake(): void {
  const child = spawn('caffeinate', ['-i', '-w', String(process.pid)], {
    stdio: 'ignore',
    env: programEnv(),
  });
  child.on('error', () => {});
  child.unref();
}
