import type { MeasuredTrack } from '../src/core/bridge-api.ts';

/**
 * THE SEAM FOR BEAT ANALYSIS. The core has no analyser yet, so no track has a beat.
 *
 * When `src/core/analysis/` exists, return its result for `decodeMono(file, 22050)` here and raise
 * ANALYSIS_VERSION in analysis.ts. Nothing else on the Mac changes: this already runs in a worker
 * thread, and every file measured before is measured again at the next sync or studio start.
 * Never write a second analyser here; the browser and the Mac must agree on where a beat is.
 */
export function findBeat(_file: string): MeasuredTrack['beat'] {
  return null;
}
