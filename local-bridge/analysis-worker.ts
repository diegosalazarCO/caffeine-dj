import { parentPort } from 'node:worker_threads';
import { analyseFile } from './analysis.ts';
import type { Answer } from './background.ts';

// Lives for many songs, so whatever is read or worked out once at the top of a module serves them all.
parentPort!.on('message', (file: string) => {
  parentPort!.postMessage(answer(file));
});

function answer(file: string): Answer {
  try {
    return { analysed: analyseFile(file) };
  } catch (error) {
    return { error: (error as Error).message };
  }
}
