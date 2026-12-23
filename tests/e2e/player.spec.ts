// The interface in a real browser, over the real session and a mixer without sound. The page moves its
// own clock, so a minute of music takes a moment. See src/ui/testing/stage.ts.
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
test.use(PHONE);

const cacheDir = mkdtempSync(join(tmpdir(), 'stage-'));
let server: ViteDevServer;
let address: string;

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
  await page.getByRole('button', { name: 'Start Set' }).waitFor();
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

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const advance = (page: Page, seconds: number) => page.evaluate(`stage.advance(${seconds})`);
const until = (page: Page, phase: string) => page.evaluate(`stage.until('${phase}')`);
/** Everything the interface asked of the mixer, by name. */
const calls = (page: Page) =>
  page.evaluate('stage.calls.map(([name]) => name)') as Promise<string[]>;
const commands = (page: Page) => page.evaluate('stage.commands()') as Promise<string[]>;
const songs = (page: Page) => page.getByRole('region', { name: 'Now and next' });

async function start(page: Page, query = '') {
  await page.goto(address + query);
  await button(page, 'Start Set').click();
  await advance(page, 1);
  await expect(button(page, 'Pause')).toBeVisible();
}

/** Real fingers. Playwright itself can only tap. */
async function fingers(page: Page) {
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

async function middleOf(locator: Locator) {
  const box = (await locator.boundingBox())!;
  return { ...box, x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test('one tap plays a song, and a minute later it mixes itself into the next', async ({ page }) => {
  await start(page);
  const [playing, next] = [
    songs(page).getByRole('heading').first(),
    songs(page).getByRole('heading').last(),
  ];
  await expect(playing).toHaveText('House of the Rising Sun');
  await expect(next).toHaveText('Toccata and Fugue in D minor');
  expect((await middleOf(playing)).x).toBeLessThan((await middleOf(next)).x);
  await expect(page.locator('header').first()).toContainText('118.0 BPM');

  await until(page, 'PHASE_LOCKING');
  await expect(songs(page).getByRole('status')).toHaveText('Mixing in 4 bars');
  await expect(page.locator('header').first()).toContainText('Beats locked');
  await until(page, 'TRANSITIONING');
  await expect(songs(page).getByRole('status')).toHaveText('Mixing');
  await until(page, 'CRUISING');
  await expect(playing).toHaveText('Toccata and Fugue in D minor');
  await expect(next).toHaveText('When the Saints Go Marching In');
});

test('the first tap may land anywhere on the screen', async ({ page }) => {
  await page.goto(address);
  await expect(button(page, 'Start Set')).toBeEnabled();
  await page.touchscreen.tap(200, 200);
  await advance(page, 1);
  await expect(button(page, 'Pause')).toBeVisible();
});

test('Mix Next answers at once', async ({ page }) => {
  await start(page);
  await advance(page, 10);
  await button(page, 'Mix Next').tap();
  await expect(songs(page).getByRole('status')).toHaveText(/^Mixing in \d bars?$/);
  await expect(button(page, 'Mix Next')).toBeDisabled();
});

test('the way to mix can be tapped too', async ({ page }) => {
  await start(page);
  await page.getByText('Sweep').tap();
  await expect(page.getByRole('radio', { name: 'Sweep' })).toBeChecked();
  expect(await page.evaluate('stage.view().preset')).toBe('sweep');
});

test('the pad follows a finger, and lets go with it', async ({ page }) => {
  await start(page);
  const pad = page.getByRole('slider');
  const { x, y, width, height } = await middleOf(pad);
  const finger = await fingers(page);

  await finger.press(1, x, y);
  await expect(pad).toHaveAttribute('aria-valuetext', 'No effect');
  for (let step = 1; step <= 10; step++) await finger.move(1, x - (width / 20) * step, y);
  await expect(pad).toHaveAttribute('aria-valuetext', 'Underwater 100%');
  // Off the pad, and still held.
  await finger.move(1, x + width / 4, 20);
  await expect(pad).toHaveAttribute('aria-valuetext', /^Thin \d\d%, Echo 100%$/);
  expect(await calls(page)).not.toContain('releasePad');
  const last = await page.evaluate('stage.calls.at(-1)');
  expect(last).toEqual(['movePad', expect.closeTo(0.5, 2), 1]);

  await finger.lift(1);
  await expect(pad).toHaveAttribute('aria-valuetext', 'No effect');
  expect((await calls(page)).filter((name) => name === 'releasePad')).toHaveLength(1);

  await finger.press(1, x, y + height / 4);
  await expect(pad).toHaveAttribute('aria-valuetext', /^Swirl/);
  await finger.cancel();
  await expect(pad).toHaveAttribute('aria-valuetext', 'No effect');
  expect((await calls(page)).filter((name) => name === 'releasePad')).toHaveLength(2);
});

test('an effect stays with Keep effect, until that is tapped off', async ({ page }) => {
  await start(page);
  const pad = page.getByRole('slider');
  const { x, y, height } = await middleOf(pad);
  await button(page, 'Keep effect').tap();
  await page.touchscreen.tap(x, y - height / 3);
  await expect(pad).toHaveAttribute('aria-valuetext', /^Echo/);
  await advance(page, 5);
  await expect(pad).toHaveAttribute('aria-valuetext', /^Echo/);
  expect(await calls(page)).not.toContain('releasePad');
  await button(page, 'Keep effect').tap();
  await expect(pad).toHaveAttribute('aria-valuetext', 'No effect');
  expect((await calls(page)).at(-1)).toBe('releasePad');
});

test('Hold to Build works with one thumb while the other is on the pad', async ({ page }) => {
  await start(page);
  const pad = await middleOf(page.getByRole('slider'));
  const build = await middleOf(button(page, 'Hold to Build'));
  const finger = await fingers(page);
  await finger.press(1, pad.x + 100, pad.y);
  await finger.press(2, build.x, build.y);
  await advance(page, 3);
  expect(await commands(page)).toContain('startBuild');
  expect(await commands(page)).not.toContain('endBuild');
  await finger.lift(2);
  await advance(page, 0.1);
  expect(await commands(page)).toContain('endBuild');
  await expect(page.getByRole('slider')).toHaveAttribute('aria-valuetext', /^Thin/);
});

test('nothing stays held when a call or another app takes the screen', async ({ page }) => {
  await start(page);
  const build = await middleOf(button(page, 'Hold to Build'));
  const finger = await fingers(page);
  const ends = async () => (await commands(page)).filter((name) => name === 'endBuild').length;
  await finger.press(1, build.x, build.y);
  await advance(page, 1);
  await finger.cancel();
  await advance(page, 4);
  expect(await ends()).toBe(1);

  await page.keyboard.down('b');
  await advance(page, 1);
  await page.evaluate("window.dispatchEvent(new Event('blur'))");
  await advance(page, 4);
  expect(await ends()).toBe(2);
});

test('the keyboard does everything that a thumb does', async ({ page }) => {
  await page.goto(address);
  await expect(button(page, 'Start Set')).toBeEnabled();
  await page.keyboard.press('Space');
  await advance(page, 1);
  await expect(button(page, 'Pause')).toBeFocused();

  // Once, although the focused button would hear it too.
  await page.keyboard.press('Space');
  await expect(button(page, 'Play')).toBeVisible();
  await page.keyboard.press('Space');
  expect((await calls(page)).filter((name) => name === 'pause')).toHaveLength(1);

  await page.keyboard.press('3');
  await expect(page.getByRole('radio', { name: 'Glitch' })).toBeChecked();

  const pad = page.getByRole('slider');
  await pad.focus();
  await page.keyboard.down('ArrowLeft');
  await expect(pad).toHaveAttribute('aria-valuetext', /^Underwater/);
  await page.keyboard.up('ArrowLeft');
  await expect(pad).toHaveAttribute('aria-valuetext', 'No effect');

  await button(page, 'Hold to Build').focus();
  await page.keyboard.down('Enter');
  await advance(page, 1);
  expect(await commands(page)).toContain('startBuild');
  await page.keyboard.up('Enter');

  await button(page, 'Songs').press('Enter');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(button(page, 'Songs')).toBeFocused();

  await advance(page, 5);
  await page.keyboard.press('n');
  await expect(songs(page).getByRole('status')).toHaveText(/^Mixing in/);
});

test('Space presses the button that has the focus', async ({ page }) => {
  await start(page);
  await button(page, 'Keep effect').press('Space');
  await expect(button(page, 'Keep effect')).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('radio', { name: 'Glitch' }).press('Space');
  await expect(page.getByRole('radio', { name: 'Glitch' })).toBeChecked();

  await button(page, 'Hold to Build').focus();
  await page.keyboard.down('Space');
  await advance(page, 1);
  expect(await commands(page)).toContain('startBuild');
  expect(await commands(page)).not.toContain('endBuild');
  await page.keyboard.up('Space');
  await advance(page, 0.1);
  expect(await commands(page)).toContain('endBuild');

  await button(page, 'Songs').press('Space');
  await button(page, /^Greensleeves/).press('Space');
  await expect(songs(page).getByRole('heading').last()).toHaveText('Greensleeves');
  await button(page, 'Close').press('Space');
  await expect(page.getByRole('dialog')).toBeHidden();
  expect(await calls(page)).not.toContain('pause');
});

test('Space pauses after a click, and once however long it is held', async ({ page }) => {
  await page.goto(address);
  await expect(button(page, 'Start Set')).toBeEnabled();
  await page.keyboard.down('Space');
  await expect(button(page, 'Pause')).toBeFocused();
  await page.keyboard.down('Space');
  await page.keyboard.up('Space');
  await advance(page, 1);
  expect(await calls(page)).not.toContain('pause');

  await page.getByText('Sweep').click();
  await expect(page.getByRole('radio', { name: 'Sweep' })).toBeChecked();
  await button(page, 'Songs').click();
  await button(page, 'Close').click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.keyboard.press('Space');
  expect(await calls(page)).toContain('pause');
});

test('a tapped song plays next, and every song shows its licence and source', async ({ page }) => {
  await start(page, '?broken=saints');
  await button(page, 'Songs').tap();
  const list = page.getByRole('dialog', { name: 'Songs' });
  for (const name of ['CC BY 4.0', 'Source of Greensleeves'])
    await expect(list.getByRole('link', { name }).first()).toHaveAttribute('href', /^https:/);
  await expect(list.getByRole('listitem')).toHaveCount(5);

  await button(page, /^Greensleeves/).tap();
  await expect(songs(page).getByRole('heading').last()).toHaveText('Greensleeves');
  await button(page, /Mountain King/).press('Enter');
  // Or Escape would no longer reach the list.
  await expect(button(page, /Mountain King/)).toBeFocused();
  await expect(button(page, /Mountain King/)).toContainText('Queued');

  await until(page, 'TRANSITIONING');
  await until(page, 'CRUISING');
  await expect(songs(page).getByRole('heading').last()).toHaveText(
    'In the Hall of the Mountain King',
  );
  await expect(button(page, /Mountain King/)).toContainText('Next');
});

test('a song that will not play says so in the list, and the set goes on', async ({ page }) => {
  await start(page, '?broken=toccata');
  await expect(songs(page).getByRole('heading').last()).toHaveText(
    'When the Saints Go Marching In',
  );
  await button(page, 'Songs').tap();
  const row = button(page, /^Toccata/);
  await expect(row).toContainText('This file will not play');

  // A tap is another try, so the old problem makes room for the new promise.
  await button(page, /^Greensleeves/).tap();
  await row.tap();
  await expect(row).toContainText('Queued Elena Marsh');
  await until(page, 'TRANSITIONING');
  await until(page, 'CRUISING');
  await advance(page, 1);
  await expect(row).toContainText('This file will not play');
  await expect(row).toBeEnabled();
});

test('an interruption asks for one tap, and the music goes on', async ({ page }) => {
  await start(page);
  await page.evaluate('stage.interrupt()');
  await expect(button(page, 'Play')).toBeAttached();
  const resume = button(page, 'Tap to resume');
  expect((await resume.boundingBox())!.width).toBe(390);
  await resume.tap();
  await expect(resume).toBeHidden();
  expect((await calls(page)).filter((name) => name === 'resume')).toHaveLength(2);
});

test('without a connection it offers another try', async ({ page }) => {
  await page.goto(`${address}?offline`);
  await expect(page.getByRole('status')).toContainText('The songs did not arrive');
  await page.evaluate('stage.goOnline()');
  await button(page, 'Try again').tap();
  await expect(button(page, 'Start Set')).toBeEnabled();
});

test('a slow song says that it is loading, and the pressed button is not forgotten', async ({
  page,
}) => {
  await start(page, '?held=toccata');
  await expect(songs(page)).toContainText('Next, loading');
  await button(page, 'Mix Next').tap();
  await expect(songs(page).getByRole('status')).toHaveText('Loading next…');
  await page.evaluate("stage.deliver('toccata')");
  await advance(page, 0.5);
  await expect(songs(page).getByRole('status')).toHaveText(/^Mixing in/);
});

test('nothing moves by itself for those who asked for less movement', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await start(page);
  const moving = () => page.evaluate('document.getAnimations().length');
  expect(await moving()).toBe(0);
  await button(page, 'Songs').tap();
  expect(await moving()).toBe(0);
  await button(page, 'Close').tap();
  await until(page, 'TRANSITIONING');
  await until(page, 'CRUISING');
  expect(await moving()).toBe(0);
});

/** Texts or buttons that lie on each other or leave the screen, targets too small for a thumb, scrolling. */
const LAYOUT_PROBLEMS = `(() => {
  const seen = [...document.querySelectorAll('main :is(h1, h2, p, span, button, label)')].filter(
    (node) => node.checkVisibility() && !node.closest('[aria-hidden]') && node.textContent.trim());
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
    if (a.matches('button, label') && (target.width < 44 || target.height < 48))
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

for (const [width, height] of [
  [390, 844],
  [375, 667],
  [320, 568],
  [844, 390],
  [820, 1180],
  [1440, 900],
] as const)
  for (const library of ['famous', 'long'])
    test(`everything has its place at ${width}x${height} with ${library} titles`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await start(page, `?library=${library}`);
      const pad = page.getByRole('slider');
      await expect.poll(() => page.evaluate(LAYOUT_PROBLEMS)).toEqual([]);
      const before = await pad.boundingBox();
      expect(before!.height).toBeGreaterThan(130);
      await until(page, 'PHASE_LOCKING');
      expect(await page.evaluate(LAYOUT_PROBLEMS)).toEqual([]);
      await until(page, 'TRANSITIONING');
      await advance(page, 1);
      expect(await page.evaluate(LAYOUT_PROBLEMS)).toEqual([]);
      // Nothing jumps when the songs change places.
      await until(page, 'CRUISING');
      expect(await pad.boundingBox()).toEqual(before);
    });
