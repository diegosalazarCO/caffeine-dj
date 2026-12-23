import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { pipeline } from 'node:stream/promises';
import { parseRange } from './ranges.ts';

/** Sends a file, or the piece a player asked for. A missing file is a 404, and so is a link. */
export async function sendFile(
  req: IncomingMessage,
  res: ServerResponse,
  path: string,
  type: string,
): Promise<void> {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW).catch(
    (error: NodeJS.ErrnoException) => {
      if (['ENOENT', 'ENOTDIR', 'ENAMETOOLONG', 'ELOOP'].includes(error.code!)) return null;
      throw error;
    },
  );
  if (!file) return void res.writeHead(404).end();
  let ours = true;
  try {
    const stat = await file.stat();
    if (!stat.isFile()) return void res.writeHead(404).end();
    const etag = `"${stat.size.toString(36)}-${Math.trunc(stat.mtimeMs).toString(36)}"`;
    const headers = {
      'Content-Type': type,
      'Accept-Ranges': 'bytes',
      ETag: etag,
      'Cache-Control': 'private, no-cache',
    };
    if (req.headers['if-none-match'] === etag) return void res.writeHead(304, headers).end();
    const ifRange = req.headers['if-range'];
    // A range applies to GET only: HEAD answers with the full length.
    const range =
      req.method === 'GET' && (!ifRange || ifRange === etag)
        ? parseRange(req.headers.range, stat.size)
        : ({ kind: 'full' } as const);
    if (range.kind === 'unsatisfiable')
      return void res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` }).end();
    const [start, end] = range.kind === 'partial' ? [range.start, range.end] : [0, stat.size - 1];
    res.writeHead(range.kind === 'partial' ? 206 : 200, {
      ...headers,
      'Content-Length': end - start + 1,
      ...(range.kind === 'partial' && { 'Content-Range': `bytes ${start}-${end}/${stat.size}` }),
    });
    if (req.method === 'HEAD' || stat.size === 0) return void res.end();
    ours = false; // the stream closes the file from here on
    await pipeline(file.createReadStream({ start, end }), res);
  } finally {
    if (ours) await file.close();
  }
}
