import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import type { BridgeError } from '../src/core/bridge-api.ts';

const compress = promisify(gzip);
/** What fits in one packet is not worth compressing. */
const PACKET_BYTES = 1_400;

/**
 * Answers a GET. The browser may keep the answer but asks every time whether it still holds, so a phone
 * that looks at a list of thousands of songs again and again gets it only when it has changed.
 */
export async function sendJson<T>(req: IncomingMessage, res: ServerResponse, body: T) {
  const json = Buffer.from(JSON.stringify(body));
  // Weak, because it stands for the compressed form too.
  const etag = `W/"${createHash('sha256').update(json).digest('base64url').slice(0, 22)}"`;
  const headers = { ETag: etag, 'Cache-Control': 'private, no-cache', Vary: 'Accept-Encoding' };
  if (req.headers['if-none-match'] === etag) return void res.writeHead(304, headers).end();
  const zips =
    json.length > PACKET_BYTES && /\bgzip\b/.test(String(req.headers['accept-encoding']));
  const sent = zips ? await compress(json) : json;
  res.writeHead(200, {
    ...headers,
    'Content-Type': 'application/json',
    'Content-Length': sent.length,
    ...(zips && { 'Content-Encoding': 'gzip' }),
  });
  res.end(sent);
}

/** Answers that nobody may keep: what a POST led to, and refusals. */
export function reply<T>(res: ServerResponse, status: number, body: T): void {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

export function refuse(res: ServerResponse, status: number, error: string): void {
  reply<BridgeError>(res, status, { error });
}
