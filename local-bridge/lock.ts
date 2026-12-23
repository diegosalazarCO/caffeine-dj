// Locks are ports, not files: only one program can listen on a port, and the system frees it after
// any crash. A lock file let two syncs through when both found a stale one.
import { createServer } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { PORT } from './config.ts';

export const SYNC_LOCK = PORT - 1;
export const CACHE_LOCK = PORT - 2;

/** Resolves to a release function, or null when another program holds the lock. */
export function acquireLock(port: number): Promise<(() => Promise<void>) | null> {
  return new Promise((resolve, reject) => {
    const server = createServer((socket) => socket.destroy());
    server.once('error', (error: NodeJS.ErrnoException) =>
      error.code === 'EADDRINUSE' ? resolve(null) : reject(error),
    );
    server.listen({ port, host: '127.0.0.1', exclusive: true }, () =>
      resolve(() => new Promise((released) => server.close(() => released()))),
    );
  });
}

/** Runs a short step that only one program may do at a time, waiting for its turn. */
export async function withLock<T>(port: number, step: () => Promise<T>): Promise<T> {
  for (let waitedMs = 0; ; waitedMs += 20) {
    const release = await acquireLock(port);
    if (release) {
      try {
        return await step();
      } finally {
        await release();
      }
    }
    if (waitedMs > 10_000) throw new Error(`Port ${port} on this Mac is in use by something else.`);
    await sleep(20);
  }
}
