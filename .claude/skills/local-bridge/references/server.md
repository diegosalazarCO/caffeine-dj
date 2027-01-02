# Server

Contents: [routes](#routes) · [broadcast](#the-broadcast) · [sending files](#sending-files) · [ranges](#ranges) · [request guard](#request-guard)
· [names and URLs](#names-and-urls)

Ran on Node 22.24 with curl and Chromium 159. Twenty-five downloads aborted midway left no open handles.

## Routes

| Route                         | Answers                                                                                                                                                                   |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET api/status.json`         | `StudioStatus`: space, the last sync, how far the measuring is, and whether this browser may sync. On GitHub Pages it is a static file                                    |
| `GET api/crates`              | Every crate with its tracks and their profile, without paths. `isMix` marks a crate filled by a YouTube Mix. Read from the disk each time, so a new song is there at once |
| `GET api/tracks/:id`          | The audio, with range support                                                                                                                                             |
| `GET api/tracks/:id/cover`    | The `.jpg`, or 404                                                                                                                                                        |
| `GET api/tracks/:id/analysis` | The complete `TrackAnalysis`, measured on the spot if need be, which takes seconds. 422 with a sentence for a file that cannot be read                                    |
| `POST api/sync`               | `{ url, crate? }`. 202 started, 409 already running, 400 with a sentence to show                                                                                          |
| `GET api/pads`                | `pack.json` of the live Remixer, or `null` with 200 when there is none that can be used, also for a moment while a new one takes its place                                |
| `GET api/pads/:id`            | A sound of the pack as `audio/webm`, `immutable`: its id is a hash of the file, so a phone never asks again. 404 for an id that the pack does not list                    |
| `POST api/broadcast`          | Begins a broadcast in the place of any other. 201 with `{ code, link }`, 409 with a sentence when the Mac is in no home network                                           |
| `POST api/broadcast/:code/:n` | Piece `n` of the recording, from 0, as `application/octet-stream`. One that is already there is not taken twice. An empty one ends it. 404 when it is over                |
| anything else, `GET`          | The built site from `dist/`                                                                                                                                               |

`POST api/sync` answers before the playlist is opened. `sync.crate` in the status is null until its title is known, and
a playlist that does not open ends there as `failed`, with the sentence.

A `Problem` anywhere becomes a 500 with its sentence, for example when the music folder is gone. Everything else is
logged in the terminal, and the page only hears that something went wrong.

Answer the API before serving static files. The built site contains its own `api/status.json` that says `demo`,
so in the wrong order the owner's Mac would open in demo mode. Test that.

A track id is the first 16 characters of the base64url SHA-256 of `crate/file` in NFC. Paths never leave the
server. Set `X-Content-Type-Options: nosniff` and `Cross-Origin-Resource-Policy: same-origin` on every
response.

A phone asks for the list of crates again and again, and with 5,000 songs it is 2.4 MB. `sendJson` therefore gives
every JSON answer an `ETag` and compresses it: 0.6 MB, or nothing but a 304 when it has not changed. It needs
`Cache-Control: private, no-cache`, because with `no-store` the browser keeps no copy to ask about. Building the list
takes about 50 ms. Refusals and answers to a POST stay `no-store`.

Types: `.webm` is `audio/webm`, `.m4a` `audio/mp4`, `.mp3` `audio/mpeg`, `.wasm` `application/wasm`,
`.webmanifest` `application/manifest+json`.

Send `Content-Security-Policy: frame-ancestors 'none'` with every page. Otherwise another site could show the app in an
invisible frame and trick the owner into pressing the sync button.

In development Vite serves the page and forwards `/api` here. The guard then sees Vite's address, so add
`localhost:5173` to `hosts` in development only. The string form of `server.proxy` keeps the original `Host`.

## The broadcast

`Broadcast` pipes the pieces that a page records into ffmpeg, and its MP3 to everybody who listens. Learned on the way:

- The pieces are only of use in order and complete, because only the first holds the header. Chromium sends WebM and Safari
  fragmented MP4, and ffmpeg reads both from a pipe.
- MP3, because a device can join it at any byte. Whoever joins gets the last 4 seconds at once, or players wait for them.
- ffmpeg ignores `SIGTERM` while it waits for its input, and a listener that is paused never picks up the end. Either one kept
  the studio from stopping, so `stop` uses `SIGKILL` and closes all connections after half a second.
- Forget the listeners before the encoder is quiet. A write to an answer that has ended is an `error` that nobody hears, and Node
  ends the whole studio.
- While the music is paused nothing arrives, and it goes on afterwards. After 10 minutes without a piece it ends.

## Sending files

```ts
export async function sendFile(
  req: IncomingMessage,
  res: ServerResponse,
  path: string,
  type: string,
  cache = 'private, no-cache',
): Promise<void> {
  const file = await openFile(path); // a link is a 404, like a missing file
  let ours = true;
  try {
    const stat = await file.stat();
    if (!stat.isFile()) return void res.writeHead(404).end();
    const etag = `"${stat.size.toString(36)}-${Math.trunc(stat.mtimeMs).toString(36)}"`;
    const headers = {
      'Content-Type': type,
      'Accept-Ranges': 'bytes',
      ETag: etag,
      'Cache-Control': cache,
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
    await pipeline(file.createReadStream({ start, end }), res); // node:stream/promises
  } finally {
    if (ours) await file.close();
  }
}
```

A phone can hang up before the first byte too. `pipeline` then refuses with `ERR_STREAM_UNABLE_TO_PIPE`, takes nothing over and
leaves the file open, and Node 26 ends the whole server when it collects that file (it closed the control room on 2027-01-02).
So look at `res.destroyed` right before it, with no `await` in between.

`pipeline` rejects with `ERR_STREAM_PREMATURE_CLOSE` when a phone hangs up. That is normal; do not log it as
an error. Use it instead of `.pipe()`, which leaves the file open.

## Ranges

```ts
export type RangeResult =
  { kind: 'full' } | { kind: 'partial'; start: number; end: number } | { kind: 'unsatisfiable' };

export function parseRange(header: string | undefined, size: number): RangeResult {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header?.trim() ?? '');
  const [, first = '', last = ''] = match ?? [];
  if (!first && !last) return { kind: 'full' };
  if (!first) {
    const count = Number(last); // "-500": the last 500 bytes
    if (count === 0 || size === 0) return { kind: 'unsatisfiable' };
    return { kind: 'partial', start: Math.max(0, size - count), end: size - 1 };
  }
  const start = Number(first);
  if (last && Number(last) < start) return { kind: 'full' }; // malformed, so ignored
  if (start >= size) return { kind: 'unsatisfiable' };
  return { kind: 'partial', start, end: last ? Math.min(Number(last), size - 1) : size - 1 };
}
```

Test `0-1`, `-100`, `500-`, past the end, several ranges at once, and a unit that is not bytes.

## Request guard

`hosts` holds `localhost:PORT`, `127.0.0.1:PORT` and the Tailscale name without a port. Returns null when the
request may pass.

```ts
export function denyReason(
  method: string,
  path: string,
  headers: IncomingHttpHeaders,
  hosts: ReadonlySet<string>,
): { status: number; reason: string } | null {
  if (headers['tailscale-funnel-request'] !== undefined)
    return { status: 403, reason: 'Funnel traffic is refused' };
  if (!hosts.has((headers.host ?? '').toLowerCase()))
    return { status: 421, reason: 'Unknown host' };
  const site = headers['sec-fetch-site'];
  const opensPage = headers['sec-fetch-mode'] === 'navigate' && !path.startsWith('/api/');
  if (site !== undefined && site !== 'same-origin' && site !== 'none' && !opensPage)
    return { status: 403, reason: 'Another site may not call this' };
  if (method === 'GET' || method === 'HEAD') return null;
  const origin = URL.parse(headers.origin ?? '');
  if (!origin || !hosts.has(origin.host.toLowerCase()))
    return { status: 403, reason: 'Origin not allowed' };
  if (!/^application\/json(;|$)/i.test(headers['content-type'] ?? ''))
    return { status: 415, reason: 'JSON only' };
  return null;
}
```

Test each of these from a real browser on another origin: a `no-cors` POST, a JSON POST, a form POST, and a
hostname that resolves to `127.0.0.1`.

## Names and URLs

```ts
const CRATE = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} _\-&'().,+]{0,63}$/u;

export function normalizeCrateName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const name = raw.normalize('NFC').trim();
  if (!CRATE.test(name) || /[. ]$/.test(name)) return null;
  return Buffer.byteLength(name) <= 200 ? name : null;
}
```

This is the rule for a new crate. A folder that `listCrates` has found may be called anything Finder allows.

After that, still check that `path.dirname(path.join(realRoot, name)) === realRoot`, and with `lstat` that an
existing crate is a real folder and not a link to somewhere else.

A playlist URL must parse, use `https`, carry no user name, password or port, and have one of these hosts:
`youtube.com`, `www.youtube.com`, `m.youtube.com`, `music.youtube.com`, `youtu.be`, `soundcloud.com`,
`www.soundcloud.com`, `m.soundcloud.com`, or one label under `.bandcamp.com`. Short links such as `on.soundcloud.com` do not work: ask for the full address.
