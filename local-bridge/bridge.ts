import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import path from 'node:path';
import {
  parseSyncRequest,
  type BridgeError,
  type Crate,
  type StudioStatus,
} from '../src/core/bridge-api.ts';
import { AUDIO_TYPES } from './audio-files.ts';
import { LIMIT_BYTES } from './config.ts';
import { Library } from './library.ts';
import { Problem } from './problem.ts';
import { UsageMeter } from './quota.ts';
import { denyReason, isFromThisMac, localHosts } from './request-guard.ts';
import { sendFile } from './send-file.ts';
import type { StudioSync } from './studio-sync.ts';

const MAX_BODY_BYTES = 4096;
const SITE_TYPES: Partial<Record<string, string>> = {
  ...AUDIO_TYPES,
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

export interface BridgeOptions {
  library: string;
  /** Folder with the built site. */
  site: string;
  port: number;
  /** The Mac's name on Tailscale, when it is connected. */
  tailscaleHost?: string;
  sync: StudioSync;
}

/** The studio: the built site, the owner's library and the download button, on one address. */
export function createBridge({ library, site, port, tailscaleHost, sync }: BridgeOptions): Server {
  const tracks = new Library(library);
  const usage = new UsageMeter(library);
  const hosts = new Set([
    ...localHosts(port),
    ...(tailscaleHost ? [tailscaleHost.toLowerCase()] : []),
  ]);

  async function answer(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const { method = 'GET', url = '/', headers } = req;
    const pathname = decodePath(url);
    if (pathname === null) return refuse(res, 400, 'That address makes no sense');
    const denied = denyReason(method, pathname, headers, hosts);
    if (denied) return refuse(res, denied.status, denied.reason);

    // Before the site, whose own api/status.json says "demo".
    if (pathname.startsWith('/api/')) return answerApi(req, res, method, pathname);
    if (method !== 'GET' && method !== 'HEAD') return refuse(res, 405, 'Only GET works here');
    const file = path.join(site, pathname.endsWith('/') ? `${pathname}index.html` : pathname);
    if (!file.startsWith(site + path.sep)) return refuse(res, 404, 'Not found');
    await sendFile(req, res, file, SITE_TYPES[path.extname(file)] ?? 'application/octet-stream');
  }

  async function answerApi(
    req: IncomingMessage,
    res: ServerResponse,
    method: string,
    pathname: string,
  ): Promise<void> {
    if (method === 'POST' && pathname === '/api/sync') return startSync(req, res);
    if (method !== 'GET' && method !== 'HEAD') return refuse(res, 405, 'Only GET works here');
    if (pathname === '/api/status.json') {
      const usedBytes = await usage.read();
      return sendJson<StudioStatus>(res, 200, {
        ...{ mode: 'studio', usedBytes, limitBytes: LIMIT_BYTES, sync: sync.status },
        ...{ measuring: null, maySync: isFromThisMac(req.headers, port) },
      });
    }
    if (pathname === '/api/crates') return sendJson<Crate[]>(res, 200, await tracks.crates());
    const [, id, cover] = /^\/api\/tracks\/([\w-]{16})(\/cover)?$/.exec(pathname) ?? [];
    const files = id ? await tracks.find(id) : null;
    if (!files) return refuse(res, 404, 'Not found');
    if (cover) return sendFile(req, res, files.cover, 'image/jpeg');
    return sendFile(req, res, files.audio, AUDIO_TYPES[path.extname(files.audio).toLowerCase()]!);
  }

  async function startSync(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!isFromThisMac(req.headers, port))
      return refuse(res, 403, 'Downloads can only be started on the Mac itself.');
    const body = await readJson(req);
    const request = parseSyncRequest(body);
    if (!request) return refuse(res, 400, 'Send a playlist link and a crate name.');
    try {
      if (await sync.start(request)) return sendJson(res, 202, {});
      return refuse(res, 409, 'Another sync is running. Wait for it to finish.');
    } catch (error) {
      if (error instanceof Problem) return refuse(res, 400, error.message);
      throw error;
    }
  }

  return createServer((req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    // Another site could otherwise show this one in an invisible frame and borrow a click.
    res.setHeader('Content-Security-Policy', "frame-ancestors 'none'");
    answer(req, res).catch((error: NodeJS.ErrnoException) => {
      // A phone that hangs up in the middle of a song is normal.
      if (error.code !== 'ERR_STREAM_PREMATURE_CLOSE') console.error(error);
      if (res.headersSent) res.destroy();
      else refuse(res, 500, 'Something went wrong on the Mac.');
    });
  });
}

function decodePath(url: string): string | null {
  try {
    const { pathname } = new URL(`http://bridge${url}`);
    const decoded = decodeURIComponent(pathname);
    return decoded.includes('\0') ? null : decoded;
  } catch {
    return null;
  }
}

function sendJson<T>(res: ServerResponse, status: number, body: T): void {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function refuse(res: ServerResponse, status: number, error: string): void {
  sendJson<BridgeError>(res, status, { error });
}

/** Reads a small JSON body. Null when it is too big or is not JSON. */
async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > MAX_BODY_BYTES) return null;
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString());
  } catch {
    return null;
  }
}
