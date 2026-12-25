// The studio on the owner's Mac. start-studio.sh starts it.
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { createBridge } from './bridge.ts';
import { BROADCAST_PORT, openLibrary, PORT } from './config.ts';
import { measureAndReport, Measurer } from './measure.ts';
import { Problem } from './problem.ts';
import { StudioSync } from './studio-sync.ts';
import { runCommand } from './terminal.ts';
import { plural } from './words.ts';

const site = path.join(import.meta.dirname, '..', 'dist');

await runCommand(async (signal) => {
  if (!existsSync(path.join(site, 'index.html')))
    throw new Problem('The app has not been built yet. Paste: npm run build');
  const library = await openLibrary();
  const measurer = new Measurer(library, signal);
  const sync = new StudioSync(library, measurer);
  const server = createBridge({
    library,
    site,
    port: PORT,
    tailscaleHost: process.env.TS_HOST,
    broadcastPort: BROADCAST_PORT,
    sync,
    measurer,
  });
  server.listen(PORT, '127.0.0.1'); // Tailscale is the way in from the phone
  await once(server, 'listening').catch((error: NodeJS.ErrnoException) => {
    throw error.code === 'EADDRINUSE'
      ? new Problem('The studio is already running on this Mac, or another program uses its port.')
      : error;
  });

  let songs = 0;
  const listening = measureAndReport(measurer, undefined, (found) => {
    songs = found;
    if (songs) console.log(`Listening to ${plural(songs, 'song')}. You can play meanwhile.`);
  });
  void listening.then(() => {
    if (songs && !signal.aborted) console.log('Done listening.');
  });

  if (!signal.aborted) await once(signal, 'abort');
  server.close();
  server.closeAllConnections();
  await sync.stop();
  return 0;
});
