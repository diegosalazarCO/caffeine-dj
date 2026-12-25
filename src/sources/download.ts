import type { BridgeError } from '../core/bridge-api.ts';
import { SourceUnreachable } from '../core/ports.ts';

/** Longer than the gaps on a bad mobile line. */
const SILENCE_MS = 20_000;

export interface DownloadOptions extends Pick<
  RequestInit,
  'method' | 'headers' | 'body' | 'cache' | 'signal' | 'keepalive'
> {
  /** How long nothing may arrive. A slow line may take as long as it needs. */
  readonly silenceMs?: number;
}

/**
 * Fetches an address and reads the answer. Rejects with SourceUnreachable when another try may help, and
 * otherwise with a sentence to show.
 */
export async function download<T>(
  url: string,
  read: (response: Response) => Promise<T>,
  { silenceMs = SILENCE_MS, signal, ...request }: DownloadOptions = {},
): Promise<T> {
  const line = new AbortController();
  let silence: ReturnType<typeof setTimeout> | undefined;
  const heard = () => {
    clearTimeout(silence);
    // A Mac that falls asleep does not hang up.
    silence = setTimeout(() => line.abort(), silenceMs);
  };
  heard();
  const stop = signal ? AbortSignal.any([signal, line.signal]) : line.signal;
  try {
    const response = await fetch(url, { ...request, signal: stop }).catch(unreachable);
    heard();
    if (response.status >= 500 || response.status === 429) return unreachable();
    if (!response.ok) throw new Error(await refusalOf(response));
    // The line can also drop halfway through.
    return await read(listenIn(response, heard)).catch((error: unknown) => {
      if (error instanceof SyntaxError) throw error;
      return unreachable();
    });
  } finally {
    clearTimeout(silence);
  }
}

export function downloadJson<T>(url: string, options?: DownloadOptions): Promise<T> {
  return download(url, (response) => response.json() as Promise<T>, options);
}

/** Calls back for every piece that arrives. */
function listenIn(response: Response, heard: () => void): Response {
  const pieces = new TransformStream<Uint8Array, Uint8Array>({
    transform(piece, passOn) {
      heard();
      passOn.enqueue(piece);
    },
  });
  return new Response(response.body?.pipeThrough(pieces) ?? null);
}

/** The Mac gives its reason. Any other server has a page for people who are lost. */
async function refusalOf(response: Response): Promise<string> {
  const answer = (await response.json().catch(() => null)) as Partial<BridgeError> | null;
  return typeof answer?.error === 'string' ? answer.error : 'This file is missing';
}

function unreachable(): never {
  throw new SourceUnreachable('This file cannot be reached');
}
