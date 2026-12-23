// Answers with the number of its thread, and dies of some files.
import { parentPort, threadId } from 'node:worker_threads';

parentPort!.on('message', (file: string) => {
  if (file === 'exits') process.exit(1);
  if (file === 'throws') throw new Error('out of memory');
  const answer = file === 'damaged' ? { error: 'damaged' } : { analysed: { title: `${threadId}` } };
  setTimeout(() => parentPort!.postMessage(answer), file === 'slow' ? 500 : 0);
});
