import { once } from 'node:events';
import { Worker } from 'node:worker_threads';
import type { AnalysedFile } from './analysis.ts';

export type Answer = { analysed: AnalysedFile } | { error: string };
export type Analyse = (file: string, signal: AbortSignal) => Promise<AnalysedFile>;

interface Thread {
  worker: Worker;
  /** Aborts when the thread has ended, for whatever reason. */
  gone: AbortSignal;
  resting?: NodeJS.Timeout;
}

/**
 * Analyses files off the main thread, because running ffmpeg would hold up every song the server is
 * sending. Each call takes a thread that has nothing to do, or starts one, and a thread that has had
 * nothing to do for a while gives its memory back. One that dies takes only its own file with it. When
 * `signal` aborts, a file ends early, at the latest when the ffmpeg in progress is through.
 */
export function backgroundAnalyser({
  program = './analysis-worker.ts',
  restMs = 10_000,
} = {}): Analyse {
  const free: Thread[] = [];
  const forget = (thread: Thread) => {
    if (free.includes(thread)) free.splice(free.indexOf(thread), 1);
  };

  function start(): Thread {
    const worker = new Worker(new URL(program, import.meta.url));
    const gone = new AbortController();
    const thread = { worker, gone: gone.signal };
    worker.on('error', () => {}); // told to whoever waits for the file
    worker.once('exit', () => {
      gone.abort();
      forget(thread);
    });
    return thread;
  }

  function rest(thread: Thread): void {
    free.push(thread);
    thread.worker.unref(); // a program that is through does not wait for it
    thread.resting = setTimeout(() => {
      forget(thread);
      void thread.worker.terminate();
    }, restMs).unref();
  }

  return async (file, signal) => {
    signal.throwIfAborted();
    const thread = free.pop() ?? start();
    const { worker, gone } = thread;
    clearTimeout(thread.resting);
    worker.ref();
    const stop = () => void worker.terminate();
    signal.addEventListener('abort', stop, { once: true });
    try {
      worker.postMessage(file);
      const [answer] = (await once(worker, 'message', { signal: gone })) as [Answer];
      rest(thread);
      if ('error' in answer) throw new Error(answer.error);
      return answer.analysed;
    } finally {
      signal.removeEventListener('abort', stop);
    }
  };
}
