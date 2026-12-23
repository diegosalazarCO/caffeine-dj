// npm run sync                              asks for the link and the crate
// npm run sync -- "<playlist link>" <crate>
import { openLibrary } from './config.ts';
import { chooseCrate, findCrate, type CrateFolder } from './crate.ts';
import { acquireLock, SYNC_LOCK } from './lock.ts';
import { Measurer } from './measure.ts';
import { readOwned } from './owned.ts';
import { checkPlaylistUrl } from './playlist-url.ts';
import { Problem } from './problem.ts';
import { requireDownloadTools } from './programs.ts';
import { measureRoom } from './quota.ts';
import { syncPlaylist, type SyncProgress } from './sync.ts';
import { ask, runCommand, stayAwake } from './terminal.ts';
import {
  describePlan,
  describeReport,
  describeUnmeasured,
  describeUnsaved,
  MORE_FROM_MIX,
  nothingWorked,
} from './words.ts';
import { listPlaylist } from './yt-dlp.ts';

const inTerminal = process.stdin.isTTY && process.stdout.isTTY;

/** Shows a line in place of the last one, or nothing to clear it. */
function showLine(text = ''): void {
  if (inTerminal) process.stdout.write(`\r\x1b[K${text.slice(0, process.stdout.columns - 1)}`);
}

let shown = 0;
function showProgress({ done, total, title, percent }: SyncProgress): void {
  const line = `${done} of ${total}  ${title}`;
  showLine(`${line}  ${Math.floor(percent)}%`);
  if (inTerminal || done <= shown) return;
  console.log(line);
  shown = done;
}

/** Asks for a crate until the name works. */
async function askCrate(
  library: string,
  suggested: string,
  signal: AbortSignal,
): Promise<CrateFolder> {
  for (;;) {
    const name = await ask('Name of the crate', signal, suggested);
    try {
      return await findCrate(library, name);
    } catch (error) {
      if (!(error instanceof Problem)) throw error;
      console.log(error.message);
    }
  }
}

/** Waits until every song of a crate is measured, and returns what there is to say about it. */
async function finishMeasuring(measurer: Measurer, crate: string): Promise<string> {
  const watch = setInterval(() => {
    const { done, total } = measurer.progress ?? {};
    if (total)
      showLine(
        `Listening: ${done} of ${total}. Ctrl-C is fine: the studio does the rest when it starts`,
      );
  }, 500);
  try {
    return describeUnmeasured(await measurer.measureUnknown([crate]));
  } catch (error) {
    return describeUnsaved(error as Error);
  } finally {
    clearInterval(watch);
    showLine();
  }
}

await runCommand(async (signal) => {
  await requireDownloadTools(signal);
  const [link, ...crateWords] = process.argv.slice(2);
  // A name typed without quotes arrives as several words.
  const namedCrate = crateWords.join(' ');
  if (!inTerminal && !(link && namedCrate))
    throw new Problem('Usage: npm run sync -- "<playlist link>" "<crate name>"');

  const release = await acquireLock(SYNC_LOCK);
  if (!release)
    throw new Problem(
      'Another sync is running on this Mac. Wait for it to finish, then try again.',
    );
  try {
    stayAwake();
    const url = checkPlaylistUrl(link ?? (await ask('Paste the playlist link', signal)));
    console.log('Looking at the playlist…');
    const playlist = await listPlaylist(url, signal);
    const library = await openLibrary();
    const crate = namedCrate
      ? await findCrate(library, namedCrate)
      : await askCrate(library, (await chooseCrate(library, url, playlist)).name, signal);
    const owned = await readOwned(library, url, crate.name, playlist);
    const plan = describePlan(playlist, await measureRoom(library), owned);
    console.log(`\n${plan.text}\n`);
    if (!namedCrate && plan.newTracks) {
      const answer = await ask('Start? Enter for yes, n for no', signal);
      if (/^n/i.test(answer)) return 0;
    }

    const measurer = new Measurer(library, signal);
    const report = await syncPlaylist({
      ...{ library, url, crate: crate.name, playlist, measurer, signal },
      onProgress: showProgress,
    });
    showLine();
    console.log(`\n${describeReport(report)}`);
    await release(); // the studio may download while the last songs are measured here
    const unmeasured = await finishMeasuring(measurer, report.crate);
    if (unmeasured) console.log(`\n${unmeasured}`);
    if (report.stopped || nothingWorked(report.tracks)) return 1;
    if (playlist.isMix) console.log(`\n${MORE_FROM_MIX}`);
    console.log('\nTo play it: npm run studio');
    return 0;
  } finally {
    await release();
  }
});
