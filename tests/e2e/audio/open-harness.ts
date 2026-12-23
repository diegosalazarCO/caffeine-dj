// A browser with the audio harness in it, for the tools that render real files outside the tests.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer, type AddressInfo } from 'node:net';
import { setTimeout as wait } from 'node:timers/promises';
import { chromium, type Page } from '@playwright/test';
import { browserOptions } from '../browser.ts';

export interface OpenHarness {
  readonly page: Page;
  /** Runs something in a fresh page that ends in a download, and saves that. A used page holds on to its files. */
  save<T>(out: string, work: () => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

/** `folder` holds the files that the page may fetch. The harness has to be built already. */
export async function openHarness(folder: string): Promise<OpenHarness> {
  const port = await freePort();
  const address = `http://127.0.0.1:${port}/caffeine-dj/harness.html`;
  // First, because without a browser there is nothing to serve and nobody to stop the server.
  const browser = await chromium.launch(browserOptions);
  const server = spawn(
    process.execPath,
    ['tests/e2e/serve-subpath.ts', String(port), 'tests/e2e/dist', folder],
    { stdio: 'inherit' },
  );
  const close = async () => {
    await browser.close();
    server.kill();
  };
  try {
    await waitForServer(address);
    const page = await browser.newPage();
    page.on('pageerror', (error) => console.error(error.message));
    const save = async <T>(out: string, work: () => Promise<T>) => {
      await page.goto(address);
      await page.waitForFunction(() => 'harness' in globalThis);
      const [arrival, result] = await Promise.all([
        page.waitForEvent('download', { timeout: 0 }),
        work(),
      ]);
      await arrival.saveAs(out);
      return result;
    };
    return { page, save, close };
  } catch (error) {
    await close();
    throw error;
  }
}

/** With a fixed port, a second copy of the repository would hear the code and the songs of the first. */
async function freePort(): Promise<number> {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address() as AddressInfo;
  probe.close();
  return port;
}

async function waitForServer(url: string): Promise<void> {
  for (let tries = 0; tries < 50; tries++) {
    if (
      await fetch(url)
        .then(({ ok }) => ok)
        .catch(() => false)
    )
      return;
    await wait(100);
  }
  throw new Error('The harness is not built. Run npm run build:harness first.');
}
