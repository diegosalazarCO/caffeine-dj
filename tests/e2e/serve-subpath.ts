// Serves dist/ under /caffeine-dj/ and nothing else, the way GitHub Pages does,
// so an absolute asset path fails here and not after the deploy. Further folders, such as the audio
// harness, are looked in when dist/ does not have a file. Port 0 takes a free one. The first line it prints
// is the port.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize } from 'node:path';

const BASE = '/caffeine-dj/';
const [port, ...folders] = process.argv.slice(2);
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.wasm': 'application/wasm',
  '.webm': 'video/webm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

const server = createServer(async (req, res) => {
  const { pathname } = new URL(req.url ?? '/', 'http://localhost');
  const file = normalize(pathname.slice(BASE.length) || 'index.html');
  try {
    if (!pathname.startsWith(BASE) || file.startsWith('..')) throw new Error('outside the site');
    const body = await readFirst(['dist', ...folders].map((folder) => join(folder, file)));
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});
server.listen(Number(port), '127.0.0.1', () => console.log((server.address() as AddressInfo).port));

/** In order, so that a test folder can never stand in for a file of the site. */
async function readFirst([path, ...others]: string[]): Promise<Buffer> {
  if (!path) throw new Error('not found');
  return readFile(path).catch(() => readFirst(others));
}
