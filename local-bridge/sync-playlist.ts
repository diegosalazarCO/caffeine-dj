// npm run sync                              asks for the link and the crate
// npm run sync -- "<playlist link>" <crate>
import { openLibrary } from './config.ts';
import { findCrate, normalizeCrateName, suggestCrateName } from './crate.ts';
import { acquireLock, SYNC_LOCK } from './lock.ts';
import { checkPlaylistUrl } from './playlist-url.ts';
import { Problem } from './problem.ts';
import { requireDownloadTools } from './programs.ts';
import { measureRoom } from './quota.ts';
import { readArchive, readElsewhere, syncPlaylist, type SyncProgress } from './sync.ts';
import { ask, runCommand, stayAwake } from './terminal.ts';
import { describePlan, describeReport, nothingWorked } from './words.ts';
import { listPlaylist } from './yt-dlp.ts';

const inTerminal = process.stdin.isTTY && process.stdout.isTTY;

let shown = 0;
function showProgress({ done, total, title, percent }: SyncProgress): void {
  const line = `${done} of ${total}  ${title}`;
  if (inTerminal) {
    const text = `${line}  ${Math.floor(percent)}%`.slice(0, process.stdout.columns - 1);
    process.stdout.write(`\r\x1b[K${text}`);
  } else if (done > shown) {
    console.log(line);
    shown = done;
  }
}

/** Asks for a crate name until one is allowed. */
async function askCrate(title: string, signal: AbortSignal): Promise<string> {
  for (;;) {
    const name = await ask('Name of the crate', signal, suggestCrateName(title));
    if (normalizeCrateName(name)) return name;
    console.log('Letters, numbers, spaces and simple punctuation only, please.');
  }
}

await runCommand(async (signal) => {
  await requireDownloadTools();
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
    const crate = await findCrate(library, namedCrate || (await askCrate(playlist.title, signal)));
    const plan = describePlan(playlist, await measureRoom(library), {
      have: await readArchive(crate.dir),
      elsewhere: await readElsewhere(library, url, crate.name),
    });
    console.log(`\n${plan.text}\n`);
    if (!namedCrate && plan.newTracks) {
      const answer = await ask('Start? Enter for yes, n for no', signal);
      if (/^n/i.test(answer)) return 0;
    }

    const report = await syncPlaylist({
      ...{ library, url, crate: crate.name, playlist, signal },
      onProgress: showProgress,
    });
    console.log(`${inTerminal ? '\r\x1b[K' : ''}\n${describeReport(report)}`);
    return report.stopped || nothingWorked(report.tracks) ? 1 : 0;
  } finally {
    await release();
  }
});
