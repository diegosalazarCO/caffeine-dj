// The studio on the owner's Mac. start-studio.sh starts it.
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { createBridge } from './bridge.ts';
import { openLibrary, PORT } from './config.ts';
import { measureUnknown } from './measure.ts';
import { Problem, printable } from './problem.ts';
import { StudioSync } from './studio-sync.ts';
import { runCommand } from './terminal.ts';

const site = path.join(import.meta.dirname, '..', 'dist');

await runCommand(async (signal) => {
  if (!existsSync(path.join(site, 'index.html')))
    throw new Problem('The app has not been built yet. Paste: npm run build');
  const library = await openLibrary();
  const sync = new StudioSync(library);
  const server = createBridge({
    library,
    site,
    port: PORT,
    tailscaleHost: process.env.TS_HOST,
    sync,
  });
  server.listen(PORT, '127.0.0.1'); // Tailscale is the way in from the phone
  await once(server, 'listening').catch((error: NodeJS.ErrnoException) => {
    throw error.code === 'EADDRINUSE'
      ? new Problem('The studio is already running on this Mac.')
      : error;
  });

  const unreadable = measureUnknown(library, signal);
  unreadable.then(
    (files) => files.forEach((file) => console.error(`Could not measure ${printable(file)}`)),
    (error) => console.error(`Could not store what was measured: ${error.message}`),
  );

  if (!signal.aborted) await once(signal, 'abort');
  server.close();
  server.closeAllConnections();
  await sync.stop();
  return 0;
});
