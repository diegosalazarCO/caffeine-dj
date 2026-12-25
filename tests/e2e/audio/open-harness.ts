// A browser with the audio harness in it, for the tools that render real files outside the tests.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { chromium, type Page } from '@playwright/test';
import { browserOptions } from '../browser.ts';

export interface OpenHarness {
  readonly page: Page;
  /** Runs something in a fresh page that ends in a download, and saves that. A used page holds on to its files. */
  save<T>(out: string, work: () => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

/**
 * The page finds the files of these folders beside it, those of the first one first. Without `public` among them our own band
 * has no recordings. The harness has to be built already.
 */
export async function openHarness(...folders: string[]): Promise<OpenHarness> {
  // First, because without a browser there is nothing to serve and nobody to stop the server.
  const browser = await chromium.launch(browserOptions);
  // On a port of its own: with a fixed one, a second copy of the repository would hear the songs of the first.
  const server = spawn(
    process.execPath,
    ['tests/e2e/serve-subpath.ts', '0', 'tests/e2e/dist', ...folders],
    { stdio: ['ignore', 'pipe', 'inherit'] },
  );
  const close = async () => {
    await browser.close();
    server.kill();
  };
  try {
    const [port] = await once(server.stdout, 'data');
    const address = `http://127.0.0.1:${Number(port)}/caffeine-dj/harness.html`;
    if (!(await fetch(address)).ok)
      throw new Error('The harness is not built. Run npm run build:harness first.');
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
