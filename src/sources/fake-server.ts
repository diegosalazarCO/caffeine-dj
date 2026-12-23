// Stands in for the web server in tests of the sources. Anything it does not know is missing.
import { vi } from 'vitest';

type Answer = (request: RequestInit) => Response | Promise<Response>;

export class FakeServer {
  /** Every address that was asked for, in order. */
  readonly requests: string[] = [];
  private readonly answers = new Map<string, Answer>();

  constructor() {
    vi.stubGlobal('fetch', async (url: string, request: RequestInit) => {
      this.requests.push(url);
      return this.answers.get(url)?.(request) ?? new Response('<h1>Lost?</h1>', { status: 404 });
    });
  }

  set(url: string, answer: Answer) {
    this.answers.set(url, answer);
  }
}

export const bytes = (...values: number[]) => new Response(new Uint8Array(values));
export const offline = () => Promise.reject(new TypeError('Failed to fetch'));
export const refuses = (error: string, status = 400) => Response.json({ error }, { status });
/** A Mac that has fallen asleep: it neither answers nor hangs up. */
export const asleep: Answer = ({ signal }) =>
  new Promise((_, reject) => signal!.addEventListener('abort', () => reject(signal!.reason)));
