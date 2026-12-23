import type { StudioStatus } from '../core/bridge-api.ts';
import { downloadJson } from './download.ts';

/** Far more than a small file on the way since the page began should need. */
const PATIENCE_MS = 5000;

/**
 * Whether the page came from the owner's Mac or from the public site. Asks only the address it came from:
 * a browser would ask every visitor for permission to look for a Mac elsewhere. When in doubt, a demo.
 */
export async function findMode(siteUrl: string): Promise<'studio' | 'demo'> {
  const url = new URL('api/status.json', siteUrl).href;
  try {
    const { mode } = await downloadJson<Partial<StudioStatus>>(url, { silenceMs: PATIENCE_MS });
    return mode === 'studio' ? 'studio' : 'demo';
  } catch {
    return 'demo';
  }
}
