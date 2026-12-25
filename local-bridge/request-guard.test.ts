import { expect, it } from 'vitest';
import { denyReason, isFromThisMac, localHosts } from './request-guard.ts';

const PORT = 8765;
const hosts = new Set([...localHosts(PORT), 'studio.tail1.ts.net']);
const local = { host: 'localhost:8765' };
const json = { 'content-type': 'application/json', origin: 'http://localhost:8765' };
const status = (method: string, headers: Record<string, string>, path = '/api/crates') =>
  denyReason(method, path, headers, hosts)?.status ?? 'passes';

it.each([
  ['the Mac itself', 'GET', local, 'passes'],
  ['the phone', 'GET', { host: 'Studio.tail1.ts.net' }, 'passes'],
  ['a name that resolves to the Mac', 'GET', { host: 'evil.test:8765' }, 421],
  ['no host', 'GET', {}, 421],
  ['Funnel', 'GET', { ...local, 'tailscale-funnel-request': '?1' }, 403],
  ['a script on another site', 'GET', { ...local, 'sec-fetch-site': 'cross-site' }, 403],
  ['another port on the Mac', 'GET', { ...local, 'sec-fetch-site': 'same-site' }, 403],
  ['our own page writing', 'POST', { ...local, ...json }, 'passes'],
  ['a write without an origin', 'POST', { ...local, 'content-type': 'application/json' }, 403],
  ['a write from another site', 'POST', { ...local, ...json, origin: 'https://evil.test' }, 403],
  ['a write from a sandboxed frame', 'POST', { ...local, ...json, origin: 'null' }, 403],
  ['a form', 'POST', { ...local, ...json, 'content-type': 'text/plain' }, 415],
])('%s', (_name, method, headers, expected) => expect(status(method, headers)).toBe(expected));

it('takes the pieces of a broadcast, and nothing else that is not JSON', () => {
  const piece = { ...local, ...json, 'content-type': 'application/octet-stream' };
  expect(status('POST', piece, '/api/broadcast/abc')).toBe('passes');
  expect(status('POST', { ...local, ...json }, '/api/broadcast')).toBe('passes');
  expect(status('POST', piece, '/api/sync')).toBe(415);
  expect(status('POST', { ...piece, origin: 'https://evil.test' }, '/api/broadcast/abc')).toBe(403);
});

it('lets a link on another site open the page, but not the API', () => {
  const link = { ...local, 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate' };
  expect(status('GET', link, '/')).toBe('passes');
  expect(status('GET', link, '/api/crates')).toBe(403);
});

it('knows the Mac from a device that forges the host through Tailscale', () => {
  expect(isFromThisMac(local, PORT)).toBe(true);
  expect(isFromThisMac({ host: 'studio.tail1.ts.net' }, PORT)).toBe(false);
  expect(isFromThisMac({ ...local, 'x-forwarded-for': '100.64.0.2' }, PORT)).toBe(false);
});
