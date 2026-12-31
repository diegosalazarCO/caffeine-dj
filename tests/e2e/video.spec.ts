// The page that a script turns into a music video, in a real browser: `src/ui/video/`. Only the dev server has it.
import { expect, test, type Page } from '@playwright/test';
import { startDevServer, type DevServer } from './dev-server.ts';

/** Small, as a browser for tests draws with its processor. */
test.use({ viewport: { width: 640, height: 360 } });

const everyS = (stepS: number, lengthS: number) =>
  Array.from({ length: Math.floor(lengthS / stepS) }, (_, i) => i * stepS);
/** Eight seconds: a kick on each beat, a bass that holds, and a tune of four notes. */
const SHEET = {
  ...{ title: 'A song of ours', bpm: 120, beatsPerBar: 4, firstBeatS: 0, lengthS: 8 },
  parts: [
    {
      ...{ name: 'kick', role: 'kick' },
      notes: everyS(0.5, 8).map((atS) => ({ atS, lengthS: 0.1, midi: null, strength: 0.9 })),
    },
    { name: 'sub', role: 'bass', notes: [{ atS: 0, lengthS: 6, midi: 33, strength: 0.8 }] },
    {
      ...{ name: 'figure', role: 'tune' },
      notes: everyS(0.25, 8).map((atS, i) => ({
        ...{ atS, lengthS: 0.2, strength: 0.8 },
        midi: [57, 60, 64, 67][i % 4]!,
      })),
    },
  ],
  fullness: [[0, 1]],
  tension: [],
  chords: [],
};
const WORDS = { title: 'A song of ours', credit: 'A remix of somebody' };

let server: DevServer;
test.beforeAll(async ({ browser }) => {
  server = await startDevServer();
  // The first visit makes Vite prepare the packages.
  const page = await browser.newPage();
  await open(page);
  await page.close();
});
test.afterAll(() => server.close());

/** The faces of films are not in the repository, so the one of the app stands in for them. */
const FACE = 'public/fonts/familjen-grotesk-latin.woff2';

async function open(page: Page, query = '') {
  await page.route('**/film-faces/**', (route) => route.fulfill({ path: FACE }));
  await page.goto(server.at('src/ui/video/video.html') + query);
  await page.waitForFunction('"video" in globalThis');
}
const load = (page: Page, sheet: unknown = SHEET) =>
  page.evaluate(`video.load(${JSON.stringify(sheet)}, ${JSON.stringify(WORDS)})`);
/** The picture of one moment of the song. */
async function pictureAt(page: Page, timeS: number): Promise<Buffer> {
  await page.evaluate(`video.frame(${timeS})`);
  return page.screenshot();
}

test('paints the same picture for the same moment, and another one for another', async ({
  page,
  context,
}) => {
  await open(page);
  await load(page);
  const atRest = await page.screenshot();
  const early = await pictureAt(page, 2);
  const later = await pictureAt(page, 2.25);
  expect(early.equals(atRest)).toBe(false);
  expect(later.equals(early)).toBe(false);

  // A film that is made a second time has to be the same film.
  const again = await context.newPage();
  await open(again);
  await load(again);
  expect((await pictureAt(again, 2)).equals(early)).toBe(true);
});

test('names the song and whose it is', async ({ page }) => {
  await open(page, '?figure=hand');
  await load(page);
  await expect(page.getByText(WORDS.title)).toBeVisible();
  await expect(page.getByText(WORDS.credit)).toBeVisible();
});

test('refuses to begin without the faces of its words', async ({ page }) => {
  await open(page);
  await page.route('**/film-faces/**', (route) => route.abort());
  await expect(load(page)).rejects.toThrow(/network error/i);
});

test('refuses a sheet that is wrong, and takes a good one after it', async ({ page }) => {
  await open(page);
  await expect(load(page, { ...SHEET, bpm: 0 })).rejects.toThrow(/bpm/);
  await load(page);
  await pictureAt(page, 1);
});

test('refuses a figure that there is not', async ({ page }) => {
  await open(page, '?figure=elbow');
  await expect(load(page)).rejects.toThrow(/No figure is called "elbow"/);
});

test('draws the score alone, and other pictures than with the body', async ({ page }) => {
  await open(page);
  await load(page);
  const withBody = await pictureAt(page, 2);
  await open(page, '?layout=score');
  await load(page);
  const alone = await pictureAt(page, 2);
  expect(alone.equals(withBody)).toBe(false);
  // The score moves with the song.
  expect((await pictureAt(page, 2.25)).equals(alone)).toBe(false);
  await open(page, '?layout=figure');
  await load(page);
  const figure = await pictureAt(page, 2);
  expect(figure.equals(withBody) || figure.equals(alone)).toBe(false);
});

test('draws an upright picture for a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await open(page);
  await load(page);
  const early = await pictureAt(page, 2);
  expect((await pictureAt(page, 2.25)).equals(early)).toBe(false);
  await expect(page.getByText(WORDS.title)).toBeVisible();
});

test('refuses a layout that there is not', async ({ page }) => {
  await open(page, '?layout=sideways');
  await expect(load(page)).rejects.toThrow(/No layout is called "sideways"/);
});
