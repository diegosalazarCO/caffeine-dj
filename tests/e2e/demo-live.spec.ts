// The demo with the live Remixer in one go: the built site as GitHub Pages serves it, a small pack, the real DJ and real
// sound.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { writePads } from '../../local-bridge/testing/fake-pads.ts';
import type { PackFile } from '../../src/core/jam/loops.ts';
import { chooseDj, hums, listenUntil, live, peak } from './loops.ts';
import { TAP_SOUND } from './stage.ts';

// Safari on an iPhone, with its bars.
test.use({ viewport: { width: 390, height: 664 } });

const GENRES = ['House', 'Cumbia', 'Reggaeton'];

let folder: string;
let pack: PackFile;
test.beforeAll(() => {
  folder = mkdtempSync(path.join(tmpdir(), 'demo-pads-'));
  const { loops, ...rest } = writePads(folder, { folder: 'pads', soundOf: hums(folder) });
  const isIn = ({ style }: { style: string }) =>
    GENRES.some((name) => name.toLowerCase() === style);
  pack = { ...rest, loops: loops.filter(isIn) };
});
test.afterAll(() => rmSync(folder, { recursive: true }));

test('opens with the Remixer and its few genres, and hands over to the songs and back', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
  await page.addInitScript(TAP_SOUND);
  let arrive = () => {};
  const arrival = new Promise<void>((resolve) => (arrive = resolve));
  await page.route('**/demo-pads/*', async (route) => {
    const file = path.basename(new URL(route.request().url()).pathname);
    if (file === 'pack.json') {
      await arrival;
      return route.fulfill({ json: pack });
    }
    return route.fulfill({
      body: readFileSync(path.join(folder, 'pads', file)),
      contentType: 'video/webm',
    });
  });
  const songs: string[] = JSON.parse(readFileSync('public/demo-manifest.json', 'utf8')).tracks.map(
    ({ title }: { title: string }) => title,
  );

  await page.goto('/caffeine-dj/');
  await expect(page.getByRole('radio', { name: 'Remixer' })).toBeChecked();
  // Until the loops are there, nothing is said that they would change.
  await expect(page.getByText('Looking for the songs')).toBeVisible();
  await expect(page.getByRole('main')).not.toContainText(/First up|made of parts/);
  arrive();
  const genres = page.getByRole('group', { name: 'Genres' }).locator('button > span');
  await expect(genres).toHaveText(GENRES);
  await expect(page.getByRole('main')).not.toContainText(/\byour\b|\bMac\b/i);
  await page.getByRole('button', { name: /Start Set/ }).click();
  await expect(live(page)).toHaveText(new RegExp(GENRES.join('|')));
  await expect.poll(() => peak(page)).toBeGreaterThan(0.05);

  // The start page has the choice of the DJ as well, and fades out.
  await expect(page.getByRole('group', { name: 'DJ' })).toHaveCount(0);

  // Whose songs these are can be read while their parts play.
  await page.getByRole('button', { name: /^More/ }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('link', { name: /^Source of/ })).toHaveCount(songs.length);
  await expect(sheet).toContainText('remixes by nerviomix');
  await expect(sheet).not.toContainText(/\byour\b|\bMac\b/i);

  await chooseDj(page, 'Selector');
  const isSong = async () => expect(songs).toContain(await live(page).innerText({ timeout: 100 }));
  expect(await listenUntil(page, isSong, 20_000)).toBeGreaterThan(0.02);
  // Not before it plays by itself and the memory of the loops is free.
  await page.waitForTimeout(4000);
  await chooseDj(page, 'Remixer');
  const isLoop = () =>
    expect(live(page)).toHaveText(new RegExp(`^(${GENRES.join('|')})$`), { timeout: 100 });
  await listenUntil(page, isLoop, 20_000);
  await expect.poll(() => peak(page)).toBeGreaterThan(0.05);
  expect(problems).toEqual([]);
  // The next visitor on this device meets the same page.
  expect(await page.evaluate('localStorage.length')).toBe(0);
});
