import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { startLiveMp3 } from '../shared/ffmpeg.ts';
import type { OpenBroadcast } from '../src/core/bridge-api.ts';
import { Problem } from './problem.ts';

const PAGE = readFileSync(path.join(import.meta.dirname, 'listen.html'));
/** Easy to type on a television: no letter or number that looks like another. */
const SIGNS = 'abcdefghjkmnpqrstuvwxyz23456789';
const CODE_LENGTH = 6;
/** Four seconds. Whoever joins gets them at once, and with them a cushion against gaps in the Wi-Fi. */
const CUSHION_BYTES = 96_000;
/** More than a minute that a device has not picked up. It has gone, or somebody paused it. */
const LEFT_BEHIND_BYTES = 2_000_000;
/** A pause in the music is no end, but a page that was closed never says goodbye. */
const FORGOTTEN_MS = 10 * 60_000;
const GOODBYE_MS = 500;

interface OnAir {
  readonly code: string;
  readonly encoder: ChildProcessWithoutNullStreams;
  readonly server: Server;
  readonly listeners: Set<ServerResponse>;
  cushion: Buffer;
  /** How many pieces of the recording have arrived. */
  pieces: number;
  forgotten?: NodeJS.Timeout;
}

/**
 * What one page plays, for every device in the same network that has the link. This is the only thing the Mac
 * offers outside itself and Tailscale: a port of its own, open while a broadcast runs, with nothing on
 * it but the sound and a page to hear it.
 */
export class Broadcast {
  private readonly port: number;
  private onAir: OnAir | null = null;

  /** `port` is 0 for any free one. */
  constructor(port: number) {
    this.port = port;
  }

  /** Takes the place of a broadcast that still runs. */
  async start(): Promise<OpenBroadcast> {
    this.stop();
    const address = homeAddress();
    if (!address) throw new Problem('Connect your Mac to your Wi-Fi first.');
    const code = Array.from({ length: CODE_LENGTH }, () => SIGNS[randomInt(SIGNS.length)]).join('');
    const listeners = new Set<ServerResponse>();
    const server = createServer((req, res) => this.answer(req, res));
    server.listen(this.port, address);
    await once(server, 'listening').catch((cause: unknown) => {
      throw new Problem('The Mac cannot open the broadcast. Start the studio again.', { cause });
    });
    const { port } = server.address() as { port: number };
    const encoder = startLiveMp3();
    const onAir: OnAir = { code, encoder, server, listeners, cushion: Buffer.alloc(0), pieces: 0 };
    const end = () => this.onAir === onAir && this.stop();
    encoder.on('error', end).on('exit', end);
    // It says so by ending as well.
    encoder.stdin.on('error', () => {});
    encoder.stderr.on('data', (words: Buffer) => console.error(`Broadcast: ${words}`.trimEnd()));
    encoder.stdout.on('data', (mp3: Buffer) => pass(onAir, mp3));
    // Two pages may have asked at the same time.
    this.stop();
    this.onAir = onAir;
    this.expectMore(onAir);
    return { code, link: `http://${address}:${port}/${code}` };
  }

  /**
   * Takes the next piece of the recording, counted from 0. False when that broadcast is over. A page sends a piece
   * again when it did not hear that it arrived, and twice the same would spoil the rest of the recording.
   */
  add(code: string, number: number, piece: Buffer): boolean {
    const { onAir } = this;
    if (onAir?.code !== code) return false;
    this.expectMore(onAir);
    if (number < onAir.pieces) return true;
    onAir.pieces = number + 1;
    onAir.encoder.stdin.write(piece);
    return true;
  }

  stop(): void {
    const { onAir } = this;
    if (!onAir) return;
    this.onAir = null;
    clearTimeout(onAir.forgotten);
    // It takes no notice of a milder signal while it waits for more sound.
    onAir.encoder.kill('SIGKILL');
    for (const listener of onAir.listeners) listener.end();
    // What the encoder still had must not reach them any more: Node ends the studio over that.
    onAir.listeners.clear();
    onAir.server.close();
    // A device that is paused never picks up the end, and would keep the studio from stopping.
    setTimeout(() => onAir.server.closeAllConnections(), GOODBYE_MS);
  }

  private expectMore(onAir: OnAir): void {
    clearTimeout(onAir.forgotten);
    onAir.forgotten = setTimeout(() => this.stop(), FORGOTTEN_MS).unref();
  }

  private answer(req: IncomingMessage, res: ServerResponse): void {
    const { onAir } = this;
    const { address, port } = req.socket.address() as { address: string; port: number };
    const [pathname] = (req.url ?? '').split('?');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    // The host, so that no website can reach this through a name of its own.
    if (!onAir || req.headers.host !== `${address}:${port}`) return void res.writeHead(404).end();
    if (req.method !== 'GET' && req.method !== 'HEAD') return void res.writeHead(405).end();
    if (pathname === `/${onAir.code}`) {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy':
          "default-src 'none'; media-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors 'none'",
      });
      return void res.end(PAGE);
    }
    if (pathname !== `/${onAir.code}.mp3`) return void res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': 'audio/mpeg' });
    if (req.method === 'HEAD') return void res.end();
    onAir.listeners.add(res);
    res.on('close', () => onAir.listeners.delete(res)).on('error', () => {});
    res.write(onAir.cushion);
  }
}

function pass(onAir: OnAir, mp3: Buffer): void {
  // An MP3 can be joined anywhere: a player looks for the next frame.
  onAir.cushion = Buffer.concat([onAir.cushion, mp3]).subarray(-CUSHION_BYTES);
  for (const listener of onAir.listeners) {
    if (listener.writableLength > LEFT_BEHIND_BYTES) listener.destroy();
    else listener.write(mp3);
  }
}

/** Where other devices at home reach this Mac. Tailscale's own address is none of these. */
function homeAddress(): string | undefined {
  return Object.values(networkInterfaces())
    .flatMap((addresses) => addresses ?? [])
    .find(
      ({ family, internal, address }) =>
        family === 'IPv4' && !internal && /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(address),
    )?.address;
}
