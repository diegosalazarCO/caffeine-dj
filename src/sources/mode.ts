import type { StudioStatus } from '../core/bridge-api.ts';
import { SourceUnreachable } from '../core/ports.ts';
import { downloadJson } from './download.ts';

/** Far more than a small file should need. */
const PATIENCE_MS = 5000;
const PAUSE_MS = 1000;

/**
 * How the owner's Mac is doing if this page came from it, or null for the demo. Asks only the address it
 * came from: a browser would ask every visitor for permission to look for a Mac elsewhere.
 *
 * `publicUrl` always has the demo, so nobody waits there. Anywhere else a Mac that is silent or fails is asked
 * until it answers, because in place of their own songs the demo would look as if those were gone.
 */
export async function findStudio(siteUrl: string, publicUrl: string): Promise<StudioStatus | null> {
  if (new URL(siteUrl).host === new URL(publicUrl).host) return null;
  const url = new URL('api/status.json', siteUrl).href;
  for (;;) {
    try {
      const status = await downloadJson<StudioStatus>(url, { silenceMs: PATIENCE_MS });
      // A preview of the site has a file here with another mode.
      return status.mode === 'studio' ? status : null;
    } catch (error) {
      if (!(error instanceof SourceUnreachable)) return null;
    }
    await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
  }
}
