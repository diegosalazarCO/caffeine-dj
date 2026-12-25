import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import path from 'node:path';
import {
  parseSyncRequest,
  type Crate,
  type OpenBroadcast,
  type StudioStatus,
} from '../src/core/bridge-api.ts';
import type { TrackAnalysis } from '../src/core/track.ts';
import { AUDIO_TYPES } from './audio-files.ts';
import { Broadcast } from './broadcast.ts';
import { LIMIT_BYTES } from './config.ts';
import { Library, type TrackFiles } from './library.ts';
import type { Measurer } from './measure.ts';
import { Pads } from './pads.ts';
import { Problem } from './problem.ts';
import { UsageMeter } from './quota.ts';
import { denyReason, isFromThisMac, localHosts } from './request-guard.ts';
import { sendFile } from './send-file.ts';
import { refuse, reply, sendJson } from './send-json.ts';
import type { StudioSync } from './studio-sync.ts';

const MAX_BODY_BYTES = 4096;
/** Half a second is 16 KB. */
const MAX_PIECE_BYTES = 1_000_000;
/** For what has another address as soon as it is another file, so nobody ever has to ask for it twice. */
const FOR_GOOD = 'private, max-age=31536000, immutable';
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
  /** Where other devices at home hear a broadcast. 0 for any free port. */
  broadcastPort: number;
  sync: StudioSync;
  measurer: Measurer;
}

/** The studio: the built site, the owner's library and the download button, on one address. */
export function createBridge(options: BridgeOptions): Server {
  const { library, site, port, tailscaleHost, broadcastPort, sync, measurer } = options;
  const tracks = new Library(library, measurer.cache);
  const pads = new Pads(library);
  const usage = new UsageMeter(library);
  const broadcast = new Broadcast(broadcastPort);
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
    if (method === 'POST' && pathname === '/api/broadcast') return startBroadcast(res);
    const [, code, number] = /^\/api\/broadcast\/(\w+)\/(\d+)$/.exec(pathname) ?? [];
    if (method === 'POST' && code) return takePiece(req, res, code, Number(number));
    if (method !== 'GET' && method !== 'HEAD') return refuse(res, 405, 'Only GET works here');
    if (pathname === '/api/status.json') {
      const usedBytes = await usage.read();
      return sendJson<StudioStatus>(req, res, {
        ...{ mode: 'studio', usedBytes, limitBytes: LIMIT_BYTES, sync: sync.status },
        ...{ measuring: measurer.progress, maySync: isFromThisMac(req.headers, port) },
      });
    }
    if (pathname === '/api/crates') return sendJson<Crate[]>(req, res, await tracks.crates());
    if (pathname === '/api/pads') return sendJson(req, res, await pads.pack());
    const [, sound] = /^\/api\/pads\/([\w-]{16})$/.exec(pathname) ?? [];
    const loop = sound ? await pads.find(sound) : null;
    if (loop) return sendFile(req, res, loop, 'audio/webm', FOR_GOOD);
    const [, id, part] = /^\/api\/tracks\/([\w-]{16})(?:\/(cover|analysis))?$/.exec(pathname) ?? [];
    const track = id ? await tracks.find(id) : null;
    if (!track) return refuse(res, 404, 'Not found');
    if (part === 'analysis') return sendAnalysis(req, res, track);
    if (part === 'cover') return sendFile(req, res, track.cover, 'image/jpeg');
    return sendFile(req, res, track.audio, AUDIO_TYPES[path.extname(track.audio).toLowerCase()]!);
  }

  async function sendAnalysis(
    req: IncomingMessage,
    res: ServerResponse,
    { crate, file }: TrackFiles,
  ): Promise<void> {
    let analysis: TrackAnalysis;
    try {
      analysis = await measurer.analysisOf(crate, file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return refuse(res, 404, 'Not found');
      return refuse(res, 422, 'The Mac cannot read this song. Its file may be damaged.');
    }
    await sendJson<TrackAnalysis>(req, res, analysis);
  }

  async function startSync(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!isFromThisMac(req.headers, port))
      return refuse(res, 403, 'Downloads can only be started on the Mac itself.');
    const body = await readJson(req);
    const request = parseSyncRequest(body);
    if (!request) return refuse(res, 400, 'Send the link of a playlist.');
    try {
      if (await sync.start(request)) return reply(res, 202, {});
      return refuse(res, 409, 'Another sync is running. Wait for it to finish.');
    } catch (error) {
      if (error instanceof Problem) return refuse(res, 400, error.message);
      throw error;
    }
  }

  async function startBroadcast(res: ServerResponse): Promise<void> {
    try {
      reply<OpenBroadcast>(res, 201, await broadcast.start());
    } catch (error) {
      if (error instanceof Problem) return refuse(res, 409, error.message);
      throw error;
    }
  }

  async function takePiece(
    req: IncomingMessage,
    res: ServerResponse,
    code: string,
    number: number,
  ): Promise<void> {
    const piece = await readBody(req, MAX_PIECE_BYTES);
    if (!piece) return refuse(res, 413, 'That is too much at once');
    if (!broadcast.add(code, number, piece)) return refuse(res, 404, 'The broadcast is over.');
    if (!piece.length) broadcast.stop();
    reply(res, 202, {});
  }

  const server = createServer((req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    // Another site could otherwise show this one in an invisible frame and borrow a click.
    res.setHeader('Content-Security-Policy', "frame-ancestors 'none'");
    answer(req, res).catch((error: NodeJS.ErrnoException) => {
      const known = error instanceof Problem;
      // A phone that hangs up in the middle of a song is normal.
      if (!known && error.code !== 'ERR_STREAM_PREMATURE_CLOSE') console.error(error);
      if (res.headersSent) res.destroy();
      else refuse(res, 500, known ? error.message : 'Something went wrong on the Mac.');
    });
  });
  return server.on('close', () => broadcast.stop());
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

/** Reads a small JSON body. Null when it is too big or is not JSON. */
async function readJson(req: IncomingMessage): Promise<unknown> {
  const body = await readBody(req, MAX_BODY_BYTES);
  try {
    return body && JSON.parse(body.toString());
  } catch {
    return null;
  }
}

/** Null when it is longer than that. */
async function readBody(req: IncomingMessage, mostBytes: number): Promise<Buffer | null> {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > mostBytes) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
