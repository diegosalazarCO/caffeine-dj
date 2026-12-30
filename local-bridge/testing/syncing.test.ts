import { chmodSync, existsSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { FakeMac, track } from './fake-mac.ts';
import { sync } from './syncing.ts';

let mac: FakeMac;
afterEach(() => {
  vi.unstubAllEnvs();
  mac.destroy();
});

it('starts no yt-dlp but the stand-in, so that no test can ask a music service', async () => {
  mac = new FakeMac();
  mac.playlist({ title: 'House', tracks: [track('1')] });
  // What stands for the owner's own yt-dlp. It would leave a trace.
  const own = path.join(mac.root, 'own');
  const trace = path.join(mac.root, 'the real one ran');
  mkdirSync(own);
  writeFileSync(path.join(own, 'yt-dlp'), `#!/bin/sh\n: > "${trace}"\n`);
  chmodSync(path.join(own, 'yt-dlp'), 0o755);

  vi.stubEnv('PATH', `${own}:${mac.bin}`);
  await expect(sync(mac)).rejects.toThrow('only the stand-in');
  vi.stubEnv('PATH', mac.bin);
  mac.uninstall('yt-dlp');
  symlinkSync(path.join(own, 'yt-dlp'), path.join(mac.bin, 'yt-dlp'));
  await expect(sync(mac)).rejects.toThrow('only the stand-in');
  expect([existsSync(trace), mac.ytDlpLog()]).toEqual([false, []]);
});
