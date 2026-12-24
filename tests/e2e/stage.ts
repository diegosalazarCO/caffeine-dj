// The interface in a real browser, over the real session and a mixer without sound. The page moves its
// own clock, so a minute of music takes a moment. See src/ui/testing/stage.ts.
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';

/** Where the page is. Known as soon as the tests run. */
export let address: string;

/** Serves the page for the tests of one file, on a phone, and lets no error in it pass. */
export function useStage() {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  const cacheDir = mkdtempSync(join(tmpdir(), 'stage-'));
  let server: ViteDevServer;
  test.beforeAll(async ({ browser }) => {
    server = await createServer({
      cacheDir,
      logLevel: 'error',
      server: { host: '127.0.0.1', port: 0, hmr: false },
    });
    await server.listen();
    const { port } = server.httpServer!.address() as AddressInfo;
    address = `http://127.0.0.1:${port}/src/ui/testing/stage.html`;
    // The first visit makes Vite prepare the packages.
    const page = await browser.newPage();
    await page.goto(address);
    await button(page, 'Start Set').waitFor();
    await page.close();
  });
  test.afterAll(async () => {
    await server.close();
    rmSync(cacheDir, { recursive: true });
  });

  const problems: string[] = [];
  test.beforeEach(({ page }) => {
    problems.length = 0;
    page.on('pageerror', (error) => problems.push(error.message));
  });
  test.afterEach(() => expect(problems).toEqual([]));
}

export const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
export const advance = (page: Page, seconds: number) => page.evaluate(`stage.advance(${seconds})`);
export const until = (page: Page, phase: string) => page.evaluate(`stage.until('${phase}')`);
/** Everything the interface asked of the mixer, by name. */
export const calls = (page: Page) =>
  page.evaluate('stage.calls.map(([name]) => name)') as Promise<string[]>;
export const songs = (page: Page) => page.getByRole('region', { name: 'Now and next' });

export async function start(page: Page, query = '') {
  await page.goto(address + query);
  await button(page, 'Start Set').click();
  await advance(page, 1);
  await expect(button(page, 'Pause')).toBeVisible();
  // It fades out, which takes long where the processor draws the leg and other tests want it too.
  await expect(button(page, 'Start Set')).toBeHidden({ timeout: 20_000 });
}

/** The page leaves the leg out where no graphics chip draws it, as in most browsers for tests. Here nobody says so. */
export const drawAnyway = (page: Page) =>
  page.addInitScript(`const open = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, wishes) {
      return open.call(this, kind, { ...wishes, failIfMajorPerformanceCaveat: false });
    };
    const ask = WebGL2RenderingContext.prototype.getExtension;
    WebGL2RenderingContext.prototype.getExtension = function (name) {
      return name === 'WEBGL_debug_renderer_info' ? null : ask.call(this, name);
    };`);

/** Real fingers. Playwright itself can only tap. */
export async function fingers(page: Page) {
  const client = await page.context().newCDPSession(page);
  type Finger = { id: number; x: number; y: number };
  const down = new Map<number, Finger>();
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', fingers: Finger[]) =>
    client.send('Input.dispatchTouchEvent', { type, touchPoints: fingers });
  return {
    press(id: number, x: number, y: number) {
      down.set(id, { id, x, y });
      return send('touchStart', [...down.values()]);
    },
    move(id: number, x: number, y: number) {
      down.set(id, { id, x, y });
      return send('touchMove', [...down.values()]);
    },
    lift(id: number) {
      const finger = down.get(id)!;
      down.delete(id);
      return send('touchEnd', [finger]);
    },
    /** What the browser reports when a call or a system gesture takes the screen. */
    cancel() {
      down.clear();
      return send('touchCancel', []);
    },
  };
}

export async function middleOf(locator: Locator) {
  const box = (await locator.boundingBox())!;
  return { ...box, x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Texts or buttons that lie on each other or leave the screen, targets lower than a thumb needs, scrolling. */
export const layoutProblems = (lowest: number) => `(() => {
  const seen = [...document.querySelectorAll('main :is(h1, h2, p, span, button, label)')].filter(
    (node) => node.checkVisibility({ visibilityProperty: true }) && !node.closest('[aria-hidden]') && node.textContent.trim());
  const name = (node) => node.textContent.trim().slice(0, 30);
  const problems = [];
  const boxOf = (node) => {
    const own = node.getBoundingClientRect();
    if (node.matches('button, label')) return own;
    const range = document.createRange();
    range.selectNodeContents(node);
    const text = range.getBoundingClientRect();
    // What sticks out of a text box is cut off.
    return {
      left: Math.max(own.left, text.left),
      right: Math.min(own.right, text.right),
      top: Math.max(own.top, text.top),
      bottom: Math.min(own.bottom, text.bottom),
    };
  };
  for (const [i, a] of seen.entries()) {
    const box = boxOf(a);
    const target = (a.querySelector('input') ?? a).getBoundingClientRect();
    if (a.matches('button, label') && (target.width < 44 || target.height < ${lowest}))
      problems.push(name(a) + ' is too small');
    if (box.left < -1 || box.right > innerWidth + 1 || box.bottom > innerHeight + 1)
      problems.push(name(a) + ' leaves the screen');
    for (const b of seen.slice(i + 1)) {
      if (a.contains(b) || b.contains(a)) continue;
      const other = boxOf(b);
      const wide = Math.min(box.right, other.right) - Math.max(box.left, other.left);
      const high = Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top);
      if (wide > 1 && high > 4) problems.push(name(a) + ' lies on ' + name(b));
    }
  }
  const { scrollHeight, scrollWidth } = document.documentElement;
  if (scrollHeight > innerHeight || scrollWidth > innerWidth) problems.push('the page scrolls');
  return problems;
})()`;
export const LAYOUT_PROBLEMS = layoutProblems(48);

/** Listens to what leaves the page: afterwards `peak()` is the loudest sample of the last 0.7 s. */
export const TAP_SOUND = `
  const connect = AudioNode.prototype.connect;
  const meters = [];
  AudioNode.prototype.connect = function (...args) {
    if (args[0] instanceof AudioDestinationNode && this.context instanceof AudioContext) {
      const meter = new AnalyserNode(this.context, { fftSize: 32768 });
      connect.call(this, meter);
      meters.push(meter);
    }
    return connect.apply(this, args);
  };
  const samples = new Float32Array(32768);
  window.peak = () => {
    let most = 0;
    for (const meter of meters) {
      meter.getFloatTimeDomainData(samples);
      for (const sample of samples) most = Math.max(most, Math.abs(sample));
    }
    return most;
  };`;
