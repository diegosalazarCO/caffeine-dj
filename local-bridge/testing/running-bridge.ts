// The bridge on a throwaway Mac with one song in its library, and a way to ask it anything.
import { once } from 'node:events';
import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { request, type IncomingHttpHeaders } from 'node:http';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { vi } from 'vitest';
import type { Crate, LibraryTrack } from '../../src/core/bridge-api.ts';
import { createBridge } from '../bridge.ts';
import { Measurer } from '../measure.ts';
import { StudioSync } from '../studio-sync.ts';
import { FakeMac, renderTone } from './fake-mac.ts';

export interface Answer {
  status: number;
  headers: IncomingHttpHeaders;
  body: Buffer;
  json: any;
}

export interface RunningBridge {
  mac: FakeMac;
  measurer: Measurer;
  /** `fetch` refuses to set `Host`, and tidies up paths like `/../x`. */
  ask(
    target: string,
    headers?: Record<string, string>,
    post?: string,
    method?: string,
  ): Promise<Answer>;
  crates(): Promise<Crate[]>;
  firstTrack(): Promise<LibraryTrack>;
  /** Ends the bridge and what it started, and takes the Mac away. */
  stop(): Promise<void>;
}

const unpack = (body: Buffer, headers: IncomingHttpHeaders) =>
  String(headers['content-encoding'] === 'gzip' ? gunzipSync(body) : body);

/** For the `beforeEach` of a test file. Its `afterEach` calls `stop`. */
export async function startBridge(): Promise<RunningBridge> {
  const mac = new FakeMac();
  vi.stubEnv('PATH', mac.bin);
  const site = path.join(mac.root, 'site');
  mkdirSync(path.join(site, 'api'), { recursive: true });
  writeFileSync(path.join(site, 'index.html'), '<h1>caffeine-dj</h1>');
  writeFileSync(path.join(site, 'api/status.json'), '{"mode":"demo"}');
  writeFileSync(path.join(mac.root, 'secret.txt'), 'secret');
  const crate = path.join(mac.library, 'Años 80');
  mkdirSync(crate);
  renderTone(path.join(crate, 'Song [1].webm'), 3, { title: 'A / Song', artist: 'Someone' });
  writeFileSync(path.join(crate, 'Song [1].jpg'), 'a picture');
  writeFileSync(path.join(crate, '._Song [1].webm'), 'Finder');
  symlinkSync(path.join(mac.root, 'secret.txt'), path.join(crate, 'link.mp3'));
  symlinkSync('/etc', path.join(mac.library, 'etc'));

  const stopping = new AbortController();
  const measurer = new Measurer(mac.library, stopping.signal);
  const sync = new StudioSync(mac.library, measurer, mac.port - 1);
  const { port, library } = mac;
  const tailscaleHost = 'Studio.tail1.ts.net';
  const server = createBridge({
    ...{ library, site, port, tailscaleHost, broadcastPort: 0, sync, measurer },
  });
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');

  const ask: RunningBridge['ask'] = (target, headers = {}, post, method) =>
    new Promise<Answer>((resolve, reject) => {
      const req = request({
        ...{ host: '127.0.0.1', port, path: target },
        ...{ method: method ?? (post === undefined ? 'GET' : 'POST') },
        headers: { host: `localhost:${port}`, ...headers },
      });
      req.on('error', reject).on('response', async (res) => {
        const body = Buffer.concat(await res.toArray());
        const isJson = res.headers['content-type'] === 'application/json';
        resolve({
          ...{ status: res.statusCode!, headers: res.headers, body },
          json: isJson && body.length ? JSON.parse(unpack(body, res.headers)) : null,
        });
      });
      req.end(post);
    });
  const crates = async (): Promise<Crate[]> => (await ask('/api/crates')).json;

  return {
    ...{ mac, measurer, ask, crates },
    firstTrack: async () => (await crates())[0]!.tracks[0]!,
    async stop() {
      stopping.abort();
      await sync.stop();
      await measurer.measureUnknown([]);
      server.close();
      server.closeAllConnections();
      vi.unstubAllEnvs();
      mac.destroy();
    },
  };
}
