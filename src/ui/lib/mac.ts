import type { StudioStatus } from '../../core/bridge-api.ts';

/** From 36 GB of 40. */
export function isNearlyFull({ usedBytes, limitBytes }: StudioStatus): boolean {
  return usedBytes >= 0.9 * limitBytes;
}

/** `MacWork` has something to show. A phone sees only what is going on right now. */
export function hasWork(status: StudioStatus | null): boolean {
  if (!status) return false;
  return status.maySync || status.sync?.state === 'running' || status.measuring !== null;
}

/** What to do when the Mac does not answer. On the Mac itself, only the studio can be missing. */
export function adviceFor(onMac: boolean): string {
  return onMac
    ? 'Is the studio window still open? If not, start the studio again. The rest happens by itself.'
    : 'Is the Mac awake, and is the studio window still open? The rest happens by itself.';
}
