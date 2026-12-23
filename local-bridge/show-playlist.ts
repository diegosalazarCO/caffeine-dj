// npm run playlist                          asks for the link
// npm run playlist -- "<playlist link>"
// Shows what a playlist holds and whether it fits. Downloads nothing.
import { openLibrary } from './config.ts';
import { checkPlaylistUrl } from './playlist-url.ts';
import { Problem } from './problem.ts';
import { requireDownloadTools } from './programs.ts';
import { measureRoom } from './quota.ts';
import { readElsewhere } from './sync.ts';
import { ask, runCommand } from './terminal.ts';
import { describePlan } from './words.ts';
import { listPlaylist } from './yt-dlp.ts';

await runCommand(async (signal) => {
  await requireDownloadTools();
  const link = process.argv[2];
  if (!link && !process.stdin.isTTY)
    throw new Problem('Usage: npm run playlist -- "<playlist link>"');
  const url = checkPlaylistUrl(link ?? (await ask('Paste the playlist link', signal)));
  console.log('Looking at the playlist…');
  const playlist = await listPlaylist(url, signal);
  const library = await openLibrary();
  const elsewhere = await readElsewhere(library, url);
  const plan = describePlan(playlist, await measureRoom(library), { elsewhere });
  console.log(`\n${plan.text}\n\nNothing was downloaded. To download it: npm run sync`);
  return 0;
});
