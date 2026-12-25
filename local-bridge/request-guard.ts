import type { IncomingHttpHeaders } from 'node:http';

/** Why a request may not pass, or null. Every request goes through this before anything else. */
export function denyReason(
  method: string,
  path: string,
  headers: IncomingHttpHeaders,
  hosts: ReadonlySet<string>,
): { status: number; reason: string } | null {
  if (headers['tailscale-funnel-request'] !== undefined)
    return { status: 403, reason: 'Funnel traffic is refused' };
  // Stops a hostile website whose name resolves to this Mac.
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
  // No other site can send either of the two without asking first.
  const type = path.startsWith('/api/broadcast/')
    ? /^application\/octet-stream$/i
    : /^application\/json(;|$)/i;
  if (!type.test(headers['content-type'] ?? '')) return { status: 415, reason: 'JSON only' };
  return null;
}

export const localHosts = (port: number): string[] => [`localhost:${port}`, `127.0.0.1:${port}`];

/**
 * Whether a request was made on the Mac itself. Tailscale keeps the `Host` a visitor sent, which a
 * device other than a browser can forge, but it always adds who it forwards for.
 */
export function isFromThisMac(headers: IncomingHttpHeaders, port: number): boolean {
  return (
    localHosts(port).includes((headers.host ?? '').toLowerCase()) &&
    headers['x-forwarded-for'] === undefined
  );
}
