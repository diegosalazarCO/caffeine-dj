import { chmodSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { FakeMac } from './fake-mac.ts';

let mac: FakeMac;
afterEach(() => {
  vi.unstubAllEnvs();
  mac.destroy();
});

it('never writes over the developer’s own program when a test replaces it', () => {
  mac = new FakeMac();
  const own = path.join(mac.root, 'some-program');
  writeFileSync(own, 'the real one');
  chmodSync(own, 0o755);
  vi.stubEnv('PATH', mac.root);
  mac.link('some-program');
  mac.install('some-program', 'exit 1');
  expect(readFileSync(own, 'utf8')).toBe('the real one');
  expect(readFileSync(path.join(mac.bin, 'some-program'), 'utf8')).toContain('exit 1');
});
