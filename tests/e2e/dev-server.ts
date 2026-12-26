// The Vite dev server, for pages that only it has: the page for music videos, `src/ui/video/video.html`.
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';

export interface DevServer {
  /** The address of a file of the repository, such as `src/ui/video/video.html`. */
  at(path: string): string;
  close(): Promise<void>;
}

/** On a port of its own, with a cache of its own, so that a second copy of the repository cannot answer for this one. */
export async function startDevServer(): Promise<DevServer> {
  const cacheDir = mkdtempSync(join(tmpdir(), 'dev-server-'));
  const server = await createServer({
    root: resolve(import.meta.dirname, '../..'),
    cacheDir,
    logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, hmr: false },
  });
  await server.listen();
  const { port } = server.httpServer!.address() as AddressInfo;
  return {
    at: (path) => `http://127.0.0.1:${port}/${path}`,
    async close() {
      await server.close();
      rmSync(cacheDir, { recursive: true, force: true });
    },
  };
}
