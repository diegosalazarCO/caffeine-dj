// One sync in the process of the test, on a throwaway Mac, against the stand-in for yt-dlp.
import { lstatSync } from 'node:fs';
import path from 'node:path';
import { steadyTrack } from '../../src/core/fake-tracks.ts';
import { backgroundAnalyser, type Analyse } from '../background.ts';
import { Measurer } from '../measure.ts';
import { syncPlaylist, type SyncJob } from '../sync.ts';
import { listPlaylist } from '../yt-dlp.ts';
import { LINK, type FakeMac } from './fake-mac.ts';

export const never = new AbortController().signal;

/**
 * Knows every song without listening to it. The real one takes a quarter of a second for each song, so only
 * the tests that are about what is measured use that: they call `syncAndListen`.
 */
const knownAtOnce: Analyse = async () => ({ analysis: steadyTrack(120) });

/**
 * A sync starts whatever is called yt-dlp on the PATH. Left to the PATH of whoever runs the tests, that is
 * the owner's own, which would ask a music service. So the PATH has to be the folder of the throwaway Mac,
 * and its yt-dlp a file that was written there: the stand-in, or what a test installed in its place.
 */
function refuseRealYtDlp(mac: FakeMac): void {
  const linked = lstatSync(path.join(mac.bin, 'yt-dlp'), {
    throwIfNoEntry: false,
  })?.isSymbolicLink();
  if (process.env.PATH !== mac.bin || linked)
    throw new Error(
      "A sync in a test runs only the stand-in for yt-dlp. Call vi.stubEnv('PATH', mac.bin) first, and never link a real yt-dlp into mac.bin.",
    );
}

/** Syncs the playlist at LINK into the crate House, unless `more` says otherwise, and waits for the measuring. */
export async function sync(mac: FakeMac, more: Partial<SyncJob> = {}, analyse = knownAtOnce) {
  refuseRealYtDlp(mac);
  const measurer = new Measurer(mac.library, never, analyse);
  const playlist = await listPlaylist(LINK, never);
  const report = await syncPlaylist({
    ...{ library: mac.library, url: LINK, playlist, crate: 'House', measurer, signal: never },
    ...more,
  });
  return { ...report, unmeasured: await measurer.measureUnknown([report.crate]) };
}

/** The same, with the real analyser in its own threads. */
export const syncAndListen = (mac: FakeMac, more: Partial<SyncJob> = {}) =>
  sync(mac, more, backgroundAnalyser());

/** The addresses that yt-dlp was last given. */
export function lastAsked(mac: FakeMac): string[] {
  const { args } = mac.ytDlpLog().findLast(([event]) => event === 'run')![1];
  return args.slice(args.indexOf('--') + 1);
}
