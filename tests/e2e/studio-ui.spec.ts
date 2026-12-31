// The owner's own songs, on the Mac and on the phone, in a real browser. The Mac is played by
// src/ui/testing/fake-studio.ts.
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { StudioStatus, SyncRequest } from '../../src/core/bridge-api.ts';
import { STYLES } from '../../src/core/jam/loops.ts';
import { SECTION } from '../../src/core/wish.ts';
import {
  address,
  advance,
  button,
  calls,
  drawAnyway,
  fingers,
  LAYOUT_PROBLEMS,
  layoutProblems,
  middleOf,
  songs,
  start,
  until,
  useStage,
} from './stage.ts';

useStage();

const MAC = { width: 1440, height: 900 };
const RUNNING = {
  crate: 'Sunday Kitchen',
  state: 'running',
  done: 12,
  total: 48,
  message: 'Paper Boats',
} as const;
const LINK = 'https://music.youtube.com/playlist?list=PL123';
/** The section, which may get another name. */
const { label: LATINA, prefix } = SECTION;
/** What the ids of its songs begin with, as libraries.ts makes them. */
const FROM_LATINA = new RegExp(`^${prefix.toLowerCase().replaceAll(' ', '-')}`);

const open = async (page: Page, query: string) => {
  await page.goto(`${address}?studio=${query}`);
  await expect(page.getByRole('main')).not.toBeEmpty();
};
const say = (page: Page, change: Partial<StudioStatus>) =>
  page.evaluate(`stage.studio.say(${JSON.stringify(change)})`);
const asked = (page: Page) => page.evaluate('stage.studio.asked') as Promise<SyncRequest[]>;
const bring = (page: Page, name: string, count: number) =>
  page.evaluate(`stage.bring('${name}', ${count})`);
const moodsOf = (page: Page, which: 'live' | 'next') =>
  page.evaluate(`stage.moodsOf(stage.view().${which}.track.id)`) as Promise<string[]>;

const pads = (page: Page) => page.getByRole('group', { name: 'Moods' });
const pad = (page: Page, mood: string) => pads(page).getByRole('button', { name: mood });
const startSet = (page: Page) => button(page, 'Start Set');
const sheet = (page: Page) => page.getByRole('dialog');
const nextTitle = (page: Page) => songs(page).getByRole('heading').last();
const countOn = async (locator: Locator) =>
  Number(
    /([\d,]+) song/
      .exec((await locator.ariaSnapshot()).replaceAll('\n', ' '))![1]!
      .replace(',', ''),
  );

async function play(page: Page) {
  await startSet(page).click();
  await advance(page, 1);
  await expect(button(page, 'Pause')).toBeVisible();
  await expect(startSet(page)).toBeHidden();
}

async function openPage(page: Page, name: 'Playlists' | 'Settings') {
  await button(page, /^(Moods|Songs$)/).click();
  await sheet(page).getByText(name, { exact: true }).click();
}

test('one tap plays from all 5,012 songs', async ({ page }) => {
  await open(page, 'phone&library=huge');
  await expect(startSet(page)).toContainText('5,012 songs');
  await expect(pads(page).getByRole('button', { pressed: true })).toHaveCount(0);
  await play(page);
});

test('a finger picks moods, they add up, and the set is made of them', async ({ page }) => {
  await open(page, 'phone&library=huge');
  const finger = await fingers(page);
  const { x, y, width } = await middleOf(pad(page, 'Party'));
  await finger.press(1, x, y);
  // It gives way under the finger, before anything is chosen.
  await expect.poll(async () => (await middleOf(pad(page, 'Party'))).width).toBeLessThan(width);
  await finger.lift(1);
  await expect(pad(page, 'Party')).toHaveAttribute('aria-pressed', 'true');
  const party = await countOn(pad(page, 'Party'));
  await expect(startSet(page)).toContainText(`${party} songs`);

  await pad(page, 'Late Night').tap();
  expect(await countOn(startSet(page))).toBeGreaterThan(party);
  await pad(page, 'Party').tap();
  await expect(pad(page, 'Party')).toHaveAttribute('aria-pressed', 'false');
  expect(await countOn(startSet(page))).toBe(await countOn(pad(page, 'Late Night')));

  await play(page);
  expect(await moodsOf(page, 'live')).toContain('late');
  expect(await moodsOf(page, 'next')).toContain('late');
});

test('a mood without songs says so and why, and nothing moves when they arrive', async ({
  page,
}) => {
  await open(page, 'phone&library=fresh');
  await say(page, { measuring: { done: 5, total: 340 } });
  await expect(page.getByText('Still listening to your songs: 5 of 340.')).toBeVisible();
  const empty = pads(page).getByRole('button', { disabled: true });
  // Any of the other 335 may still fit, so this is too early for a "None".
  await expect(empty.first()).toHaveText('Hacker');
  await expect(empty.first()).toHaveAccessibleName('Hacker');
  await say(page, { measuring: null });
  await expect(empty.first()).toContainText('None');
  await expect(empty.first()).toHaveAccessibleName('Hacker, No songs');
  await empty.first().tap({ force: true });
  await expect(pads(page).getByRole('button', { pressed: true })).toHaveCount(0);
  await expect(startSet(page)).toBeEnabled();

  const places = () =>
    page
      .locator('main button')
      .evaluateAll((all) => all.map((one) => JSON.stringify(one.getBoundingClientRect())));
  const before = await places();
  await bring(page, 'Friday Night', 340);
  await expect(empty).toHaveCount(0);
  expect(await places()).toEqual(before);
});

test('a mood from the last time says that its songs are still to come', async ({ page }) => {
  await open(page, 'phone&library=fresh&mood=hacker');
  await say(page, { measuring: { done: 5, total: 340 } });
  await expect(page.getByText('No songs for this mood yet')).toBeVisible();
  await expect(page.getByText('Still listening to your songs: 5 of 340.')).toBeVisible();
  await expect(page.getByText('You can start already')).toBeHidden();
  await expect(startSet(page)).toBeDisabled();
  await pad(page, 'Hacker').tap();
  await expect(page.getByText('You can start already')).toBeVisible();
  await expect(startSet(page)).toBeEnabled();
});

test('on the phone another mood is two taps away, and the next song is from it', async ({
  page,
}) => {
  await start(page, '?studio=phone&library=huge');
  const live = await songs(page).getByRole('heading').first().textContent();
  await button(page, 'Moods').tap();
  await pad(page, 'Sunny').tap();
  await expect.poll(() => moodsOf(page, 'next')).toContain('sunny');
  // Seen without closing anything.
  await expect(nextTitle(page)).toBeInViewport();
  await expect(nextTitle(page)).toHaveText(
    (await page.evaluate('stage.view().next.track.title')) as string,
  );
  await expect(songs(page).getByRole('heading').first()).toHaveText(live!);
  await button(page, 'Close').tap();
  await expect(button(page, 'Moods, Sunny')).toBeVisible();

  await until(page, 'TRANSITIONING');
  await until(page, 'CRUISING');
  expect(await moodsOf(page, 'live')).toContain('sunny');
});

test('on the Mac the moods are always there, also from the keyboard', async ({ page }) => {
  await page.setViewportSize(MAC);
  await start(page, '?studio=mac&library=huge');
  await pad(page, 'Heavy').click();
  await expect.poll(() => moodsOf(page, 'next')).toContain('heavy');
  await button(page, /^Songs$/).click();
  await expect(pads(page)).toHaveCount(1);
  await expect(pad(page, 'Heavy')).toBeInViewport();
  await page.keyboard.press('Escape');

  await pad(page, 'Chill').press('Space');
  await expect(pad(page, 'Chill')).toHaveAttribute('aria-pressed', 'true');
  expect(await calls(page)).not.toContain('pause');
});

test('one tap plays only the Latina playlists, in every mood they have', async ({ page }) => {
  await open(page, 'phone&library=latina');
  const latina = pad(page, LATINA);
  await expect(latina).toHaveAccessibleName(`${LATINA}, 266 songs`);
  await expect(startSet(page)).toContainText('449 songs');
  // Nothing in there is heavy.
  await pad(page, 'Heavy').tap();
  await latina.tap();
  await expect(latina).toHaveAttribute('aria-pressed', 'true');
  await expect(pads(page).getByRole('button', { pressed: true })).toHaveCount(1);
  await expect(startSet(page)).toContainText('266 songs');
  await expect(pad(page, 'Heavy')).toContainText('None');

  await pad(page, 'Party').tap();
  const party = await countOn(pad(page, 'Party'));
  expect(party).toBeGreaterThan(20);
  expect(party).toBeLessThan(266 / 2);
  expect(await countOn(startSet(page))).toBe(party);
  await play(page);
  const crateOf = (which: 'live' | 'next') => page.evaluate(`stage.view().${which}.track.id`);
  for (const which of ['live', 'next'] as const) expect(await crateOf(which)).toMatch(FROM_LATINA);

  // On a phone the button wears what is chosen.
  await button(page, `Moods, ${LATINA}, Party`).tap();
  await expect(sheet(page)).toContainText(`Coming up from ${party} songs`);
  await latina.tap();
  await expect.poll(() => crateOf('next')).not.toMatch(FROM_LATINA);
  await button(page, 'Close').tap();
  await expect(button(page, 'Moods, Heavy')).toBeVisible();
});

test('on the Mac Latina stays beside the moods, and the playlists say that it is on', async ({
  page,
}) => {
  await page.setViewportSize(MAC);
  await start(page, '?studio=mac&library=latina');
  await pad(page, LATINA).press('Space');
  await expect(pad(page, LATINA)).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => page.evaluate('stage.view().next.track.id')).toMatch(FROM_LATINA);
  expect(await calls(page)).not.toContain('pause');
  await openPage(page, 'Playlists');
  await expect(sheet(page)).toContainText(`${LATINA} is on, and has switches of its own.`);
  const run = sheet(page).getByRole('switch', { name: 'Run' });
  await expect(run).toContainText(`Not in ${LATINA} 112 songs`);
  await expect(run).toBeDisabled();
  await expect(run).not.toBeChecked();
  // Without one of them.
  await sheet(page).getByRole('switch', { name: 'Fin de año' }).click();
  await expect(pad(page, LATINA)).toHaveAccessibleName(`${LATINA}, 163 songs`);
  await pad(page, LATINA).click();
  await expect(sheet(page)).toContainText('Your moods are mixed from these.');
  await expect(run).toBeChecked();
  await expect(sheet(page).getByRole('switch', { name: 'Fin de año' })).toBeChecked();
});

test('there is no Latina without its playlists, and it takes no room from the moods', async ({
  page,
}) => {
  await open(page, 'phone&library=small');
  await expect(startSet(page)).toContainText('183 songs');
  await expect(pads(page).getByRole('button')).toHaveCount(10);
  const places = () =>
    pads(page)
      .getByRole('button')
      .evaluateAll((all) =>
        all.slice(0, 10).map((one) => JSON.stringify(one.getBoundingClientRect())),
      );
  const before = await places();
  await bring(page, `${prefix}Domingo en la piscina`, 64);
  await expect(pad(page, LATINA)).toHaveAccessibleName(`${LATINA}, 64 songs`);
  expect(await places()).toEqual(before);
});

const mixes = (page: Page) => page.getByRole('group', { name: 'Mixes' });
const chooseDj = (page: Page, name: 'Selector' | 'Remixer') =>
  page.getByRole('group', { name: 'DJ' }).getByText(name, { exact: true }).click();
/** For the keyboard. */
const dj = (within: Page | Locator, name: 'Selector' | 'Remixer') =>
  within.getByRole('group', { name: 'DJ' }).getByRole('radio', { name });

test('the Remixer plays the parts of one remix in order, and the Selector the songs', async ({
  page,
}) => {
  await open(page, 'phone&library=remixes');
  await expect(startSet(page)).toContainText('286 songs');
  await pad(page, 'Party').tap();
  const party = await countOn(startSet(page));
  const plug = await startSet(page).boundingBox();
  await chooseDj(page, 'Remixer');
  await expect(page.getByText('Pick a mix, or just start.')).toBeVisible();
  await expect(pads(page)).toBeHidden();
  await expect(startSet(page)).toContainText('11 parts');
  expect(await startSet(page).boundingBox()).toEqual(plug);
  const metal = mixes(page).getByRole('button', { name: 'Rock into metalcore, 3 parts' });
  await metal.tap();
  await expect(metal).toHaveAttribute('aria-pressed', 'true');
  await expect(startSet(page)).toContainText('3 parts');

  await play(page);
  await expect(songs(page).getByRole('heading').first()).toHaveText('Rock into metalcore, part 1');
  await expect(nextTitle(page)).toHaveText('Rock into metalcore, part 2');
  await button(page, 'Moods, Remixer').tap();
  await expect(sheet(page)).toContainText('Coming up from 3 parts');
  // One more, and both play. Without any, all of them do.
  const carols = mixes(page).getByRole('button', { name: 'Navidad con reggaetón, 4 parts' });
  await carols.tap();
  await expect(sheet(page)).toContainText('Coming up from 7 parts');
  await expect(nextTitle(page)).toHaveText('Rock into metalcore, part 2');
  await carols.tap();
  await metal.tap();
  await expect(sheet(page)).toContainText('Coming up from 11 parts');
  await chooseDj(page, 'Selector');
  await expect(sheet(page)).toContainText(`Coming up from ${party} songs`);
  await expect(nextTitle(page)).not.toContainText(/metalcore|Navidad/);
  await sheet(page).getByText('Playlists', { exact: true }).click();
  await expect(sheet(page).getByRole('switch', { name: 'Run' })).toBeVisible();
  await expect(sheet(page).getByRole('switch', { name: 'Remix' })).toHaveCount(0);
});

test('without remixes there is nothing to choose', async ({ page }) => {
  await open(page, 'phone&library=latina');
  await expect(startSet(page)).toContainText('449 songs');
  await expect(page.getByText('Remixer')).toHaveCount(0);
});

/** The remixes whose names do not fit on their pads. */
const CUT_MIXES = `[...document.querySelectorAll('[aria-label="Mixes"] button')]
  .filter((pad) => pad.scrollWidth > pad.clientWidth || pad.scrollHeight > pad.clientHeight)
  .map((pad) => pad.textContent)`;

for (const [width, height, who] of [
  [390, 844, 'phone'],
  [390, 664, 'phone'],
  [320, 568, 'phone'],
  [844, 390, 'phone'],
  [667, 375, 'phone'],
  [820, 1180, 'phone'],
  [1100, 760, 'mac'],
  [1100, 808, 'mac'],
  [1440, 900, 'mac'],
] as const)
  test(`both DJs have their place at ${width}x${height}`, async ({ page }) => {
    const layout = () => expect.poll(() => page.evaluate(LAYOUT_PROBLEMS)).toEqual([]);
    await page.setViewportSize({ width, height });
    await open(page, `${who}&library=remixes`);
    for (const dj of ['Selector', 'Remixer'] as const) {
      await chooseDj(page, dj);
      await layout();
      await expect(startSet(page)).toBeInViewport({ ratio: 1 });
    }
    const [last, room] = await Promise.all([
      mixes(page).getByRole('button').last().boundingBox(),
      mixes(page).boundingBox(),
    ]);
    expect(last!.y + last!.height).toBeLessThanOrEqual(room!.y + room!.height + 1);
    await play(page);
    await layout();
    // On a Mac the choice stands on the main screen, and the pad still needs its room.
    if (who !== 'mac') return;
    expect((await page.getByRole('slider').boundingBox())!.height).toBeGreaterThan(130);
    await expect(mixes(page)).toBeVisible({ visible: height > 800 });
    // Two remixes can differ in the last letter of their names.
    expect(await page.evaluate(CUT_MIXES)).toEqual([]);
  });

test('a song is found among 5,012, and comes next', async ({ page }) => {
  await start(page, '?studio=phone&library=huge');
  await button(page, 'Moods').tap();
  await expect(sheet(page)).toContainText('Coming up from 5,012 songs');
  // A screen reader would read the number again for every song that is downloaded.
  await expect(sheet(page).getByRole('status')).toBeEmpty();
  expect(await sheet(page).getByRole('listitem').count()).toBeLessThanOrEqual(50);

  const field = sheet(page).getByRole('searchbox', { name: 'Find a song' });
  await field.tap();
  await field.pressSequentially('cartagena 40');
  await expect(sheet(page).getByRole('listitem').first()).toContainText(
    'Morning in Cartagena, part 40',
  );
  expect(await sheet(page).getByRole('listitem').count()).toBeLessThanOrEqual(50);
  // The keyboard of the phone will take the lower half.
  expect((await middleOf(field)).y).toBeLessThan(120);

  await sheet(page).getByRole('listitem').first().getByRole('button').tap();
  await expect(sheet(page).getByRole('listitem').first()).toContainText('Next');
  await button(page, 'Cancel').tap();
  await expect(field).toHaveValue('');
  await expect(pads(page)).toBeVisible();
  await expect(nextTitle(page)).toHaveText('Morning in Cartagena, part 40');

  await field.fill('no such thing');
  await expect(sheet(page).getByRole('status')).toHaveText('No song like that.');
  await page.keyboard.press('Escape');
  await expect(field).toHaveValue('');
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toBeHidden();
});

test('Escape closes the sheet, wherever the focus is', async ({ page }) => {
  await page.setViewportSize(MAC);
  await start(page, '?studio=mac&library=huge');
  await button(page, /^Songs$/).click();
  // The row moves up in the list, and the browser takes the focus away.
  await sheet(page).getByRole('listitem').nth(4).getByRole('button').press('Enter');
  await expect(sheet(page).getByRole('listitem').nth(1)).toContainText('Next');
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toBeHidden();

  await button(page, /^Songs$/).click();
  await pad(page, 'Chill').press('Escape');
  await expect(sheet(page)).toBeHidden();
});

test('a call during a search leaves nothing but the way back', async ({ page }) => {
  await start(page, '?studio=phone&library=huge');
  await button(page, 'Moods').tap();
  const field = sheet(page).getByRole('searchbox');
  await field.fill('paper');
  await page.evaluate('stage.interrupt()');
  const resume = button(page, 'Tap to resume');
  expect(await resume.boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 844 });
  await expect(field).not.toBeFocused();
  await resume.tap();
  await expect(resume).toBeHidden();
  await expect(field).toHaveValue('paper');
});

test('typing plays, mixes and builds nothing', async ({ page }) => {
  await page.setViewportSize(MAC);
  await start(page, '?studio=mac');
  await advance(page, 10);
  await button(page, /^Songs$/).click();
  await sheet(page).getByRole('searchbox').pressSequentially('nb 123 n');
  await sheet(page).getByText('Playlists', { exact: true }).click();
  await page.getByLabel('Paste a YouTube Music playlist link').pressSequentially('nb 123 n');
  await advance(page, 1);
  expect(await calls(page)).not.toContain('pause');
  expect(await page.evaluate('stage.view().phase')).toBe('CRUISING');
  expect(await page.evaluate('stage.view().preset')).toBe('auto');
  expect(await page.evaluate('stage.commands()')).not.toContain('startBuild');
});

test('a playlist can be left out, and taken in again', async ({ page }) => {
  await start(page, '?studio=phone&library=small');
  await openPage(page, 'Playlists');
  const run = sheet(page).getByRole('switch', { name: 'Run' });
  await expect(run).toBeChecked();
  await run.tap();
  await expect(run).not.toBeChecked();
  await expect(run).toContainText('Left out 112 songs');
  await expect.poll(() => page.evaluate('stage.view().songs')).toBe(71);
  await run.tap();
  await expect.poll(() => page.evaluate('stage.view().songs')).toBe(183);

  for (const name of ['Friday Night', 'Sunday Kitchen', 'Run'])
    await sheet(page).getByRole('switch', { name }).tap();
  await sheet(page).getByText('Moods', { exact: true }).tap();
  await expect(sheet(page)).toContainText('Coming up. Tap one to hear it next.');
});

test('with every playlist left out, the start page offers them all again', async ({ page }) => {
  await open(page, 'phone&library=one&leftout=friday-night');
  await expect(page.getByRole('status')).toHaveText('Every playlist is left out');
  await expect(startSet(page)).toBeDisabled();
  await button(page, 'Use all playlists').tap();
  await expect(startSet(page)).toBeEnabled();
});

test('the first playlist: paste, watch, play', async ({ page }) => {
  await page.setViewportSize(MAC);
  await open(page, 'mac&library=empty');
  await expect(page.getByText('Add your first playlist.')).toBeVisible();
  await expect(startSet(page)).toBeHidden();
  const field = page.getByLabel('Paste a YouTube Music playlist link');
  await button(page, 'Download').click();
  await expect(field).toBeFocused();
  expect(await asked(page)).toEqual([]);

  await field.fill(LINK);
  await field.press('Enter');
  expect(await asked(page)).toEqual([{ url: LINK }]);
  const news = page.getByRole('status').filter({ hasText: /playlist|Downloading|added/ });
  await expect(news).toHaveText('Opening the playlist…');
  // One at a time.
  await expect(button(page, 'Download')).toBeHidden();

  await say(page, { sync: RUNNING });
  await expect(news).toHaveText('Downloading Sunday Kitchen');
  await expect(page.getByText('12 of 48')).toBeVisible();
  await expect(page.getByText('Paper Boats')).toBeVisible();
  await say(page, { sync: { ...RUNNING, done: 13, message: 'Tin Roof Rain' } });
  await expect(page.getByText('13 of 48')).toBeVisible();
  // A screen reader does not hear every song.
  await expect(news).toHaveText('Downloading Sunday Kitchen');

  await bring(page, 'Sunday Kitchen', 13);
  await expect(startSet(page)).toContainText('13 songs');
  await play(page);
  await say(page, { sync: { ...RUNNING, state: 'finished', message: '45 added, 3 failed' } });
  await openPage(page, 'Playlists');
  await expect(sheet(page).getByRole('status')).toHaveText('Sunday Kitchen: 45 added, 3 failed');
});

test('a refused link stays in the field, with the reason beside it', async ({ page }) => {
  await page.setViewportSize(MAC);
  await open(page, 'mac&library=small');
  await button(page, 'Add a playlist').click();
  const field = page.getByLabel('Paste a YouTube Music playlist link');
  await expect(field).toBeFocused();
  await page.evaluate("stage.studio.refuse('This is not a playlist.')");
  await field.fill('https://example.org');
  await button(page, 'Download').click();
  await expect(page.getByText('This is not a playlist.')).toBeVisible();
  await expect(field).toHaveValue('https://example.org');

  await page.evaluate('stage.studio.refuse(null)');
  await field.fill(LINK);
  await button(page, 'Download').click();
  await expect(page.getByText('This is not a playlist.')).toBeHidden();
  expect((await asked(page)).at(-1)).toEqual({ url: LINK });
});

test('new songs for a playlist, one download at a time, and another try', async ({ page }) => {
  await page.setViewportSize(MAC);
  await start(page, '?studio=mac&library=many');
  await openPage(page, 'Playlists');
  // Nobody downloaded the last one, so nobody knows where it is from.
  await expect(button(page, 'Get new songs for')).toHaveCount(11);
  await button(page, 'Get new songs for Run').click();
  const wish = { url: 'https://music.youtube.com/playlist?list=run', crate: 'Run' };
  expect(await asked(page)).toEqual([wish]);
  const run = sheet(page).getByRole('switch', { name: 'Run' });
  await say(page, { sync: { ...RUNNING, crate: 'Run', done: 0, total: 0 } });
  await expect(run).toHaveText('Run 112 songs, downloading');
  await say(page, { sync: { ...RUNNING, crate: 'Run' } });
  await expect(run).toContainText('downloading 12 of 48');
  await expect(button(page, 'Get new songs for Friday Night')).toBeDisabled();

  await say(page, { sync: { ...RUNNING, crate: 'Run', state: 'failed', message: 'No answer.' } });
  await expect(sheet(page).getByRole('status')).toHaveText('Run: No answer.');
  await button(page, 'Try again').click();
  expect(await asked(page)).toEqual([wish, wish]);
});

test('a Mix is asked for more songs, because it has no new ones', async ({ page }) => {
  await page.setViewportSize(MAC);
  await start(page, '?studio=mac&library=many');
  await openPage(page, 'Playlists');
  await button(page, 'Get more songs for My Mix').click();
  expect(await asked(page)).toEqual([
    { url: 'https://music.youtube.com/playlist?list=my-mix', crate: 'My Mix' },
  ]);
});

test('typing a link after a failed download moves nothing', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 700 });
  await open(page, 'mac&library=small');
  const message = 'YouTube wants a pause. Wait an hour or two, then try again.';
  await say(page, { usedBytes: 39e9, sync: { ...RUNNING, state: 'failed', message } });
  const field = page.getByLabel('Paste a YouTube Music playlist link');
  const typeOne = async () => {
    await field.click();
    const { y } = await middleOf(field);
    await page.keyboard.press('h');
    await expect(field).toHaveValue('h');
    expect((await middleOf(field)).y).toBe(y);
    // Nothing has been sent, so nothing was refused.
    await expect(field).toHaveAttribute('aria-invalid', 'false');
  };
  await button(page, 'Add a playlist').click();
  const problems = (await page.evaluate(LAYOUT_PROBLEMS)) as string[];
  expect(problems.filter((problem) => problem.includes(' lies on '))).toEqual([]);
  await typeOne();
  await field.fill('');

  await play(page);
  await openPage(page, 'Playlists');
  await expect(button(page, 'Try again')).toBeVisible();
  await typeOne();
});

test('correcting a refused link moves nothing, and marks nothing as wrong', async ({ page }) => {
  await open(page, 'mac&library=small');
  await page.evaluate("stage.studio.refuse('This is not a playlist.')");
  await play(page);
  await openPage(page, 'Playlists');
  const field = page.getByLabel('Paste a YouTube Music playlist link');
  await field.fill('not a playlist');
  await field.press('Enter');
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  const { y } = await middleOf(field);
  for (const text of ['', 'h', 'https://']) {
    await field.fill(text);
    await expect(field).toHaveAttribute('aria-invalid', 'false');
    expect((await middleOf(field)).y).toBe(y);
  }
});

test('the phone shows what the Mac does, and starts nothing on it', async ({ page }) => {
  await open(page, 'phone&library=empty');
  await expect(page.getByText('Add a playlist on your Mac, and it shows up here.')).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await say(page, { sync: { ...RUNNING, done: 0 } });
  await expect(page.getByText('Your first playlist is on its way.')).toBeVisible();
  await bring(page, 'Sunday Kitchen', 12);
  await say(page, { sync: RUNNING });
  await play(page);
  await openPage(page, 'Playlists');
  await expect(sheet(page).getByText('12 of 48', { exact: true })).toBeVisible();
  await expect(button(page, /Get new songs|Add a playlist|Download/)).toHaveCount(0);
});

test('when the Mac does not answer it says what to do, and goes on by itself', async ({ page }) => {
  await open(page, 'phone&offline');
  await expect(page.getByText('Your Mac does not answer.')).toBeVisible();
  await expect(page.getByRole('status')).toContainText('Is the Mac awake');
  await page.evaluate('stage.goOnline()');
  await play(page);

  await page.evaluate('stage.goOffline()');
  await expect(songs(page)).toContainText('Lost the connection');
  await expect(page.getByText('Is the Mac awake')).toBeVisible();
  await expect(button(page, 'Pause')).toBeVisible();
  await page.evaluate('stage.goOnline()');
  await expect(page.getByText('Is the Mac awake')).toBeHidden();
});

for (const [width, height, who] of [
  [375, 553, 'phone'],
  [667, 375, 'phone'],
  [640, 360, 'mac'],
] as const)
  test(`what to do for a lost Mac lies on nothing at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page, who);
    await play(page);
    await page.evaluate('stage.goOffline()');
    await expect(page.getByText('The rest happens by itself')).toBeVisible();
    await expect.poll(() => page.evaluate(LAYOUT_PROBLEMS)).toEqual([]);
  });

test('songs that did not arrive at first come by themselves', async ({ page }) => {
  await page.clock.install();
  await open(page, 'phone&cut');
  await expect(page.getByText('Your Mac does not answer.')).toBeVisible();
  await page.clock.runFor(5000);
  await expect(startSet(page)).toContainText('183 songs');
});

test('it says when no song will play, on the smallest phone too', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const every = Array.from({ length: 48 }, (_, i) => `friday-night-${i}`);
  await open(page, `phone&library=one&broken=${every}`);
  await startSet(page).tap();
  await until(page, 'IDLE');
  await expect(page.getByRole('status')).toContainText('These songs will not play');
  await expect.poll(() => page.evaluate(LAYOUT_PROBLEMS)).toEqual([]);
});

test('a Mac that fails at first is asked again, and one answer settles the page', async ({
  page,
}) => {
  const status = { mode: 'studio', usedBytes: 0, limitBytes: 40e9, sync: null, measuring: null };
  let works = false;
  let answers = 0;
  await page.route('**/api/status.json', async (route) => {
    if (!works) return route.fulfill({ status: 502 });
    // Nothing comes after the first answer.
    if (!answers++) return route.fulfill({ json: { ...status, maySync: true } });
  });
  await page.route('**/api/crates', (route) => route.fulfill({ json: [] }));
  await page.goto('/caffeine-dj/');
  await expect(page.getByText('Looking for your Mac…')).toBeVisible();
  works = true;
  await expect(page.getByText('Add your first playlist.')).toBeVisible();
  await expect(page.getByText('Looking for your Mac…')).toBeHidden();
});

test('at its public address it is the demo, nobody asks for a Mac, and without its loops there is one DJ', async ({
  page,
  baseURL,
}) => {
  const PUBLIC = 'https://diegosalazarco.github.io';
  const asked: string[] = [];
  await page.route(`${PUBLIC}/**`, async (route) => {
    const url = route.request().url();
    asked.push(url);
    if (url.includes('/demo-pads/')) return route.fulfill({ status: 404 });
    await route.fulfill({ response: await route.fetch({ url: url.replace(PUBLIC, baseURL!) }) });
  });
  await page.goto(`${PUBLIC}/caffeine-dj/`);
  await expect(page.getByText(/^First up: /)).toBeVisible();
  expect(asked.filter((url) => url.includes('/api/'))).toEqual([]);
  expect(asked).toContain(`${PUBLIC}/caffeine-dj/demo-pads/pack.json`);
  await expect(startSet(page)).toBeEnabled();
  await expect(startSet(page)).toContainText('songs');
  await expect(page.getByText('Remixer')).toHaveCount(0);
  // The first song is still on its way, and would fail this test or the next one.
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('it warns before the Mac is full', async ({ page }) => {
  await page.setViewportSize(MAC);
  await open(page, 'mac');
  await say(page, { usedBytes: 35.9e9 });
  await expect(page.getByText('Nearly full')).toBeHidden();
  await say(page, { usedBytes: 36e9 });
  await expect(page.getByText('Nearly full 36 of 40 GB used')).toBeVisible();
});

test('how a song ends can be chosen', async ({ page }) => {
  await start(page, '?studio=phone');
  await openPage(page, 'Settings');
  await page.getByText('Leave when it cools down').tap();
  expect(await page.evaluate('stage.view().leaving')).toBe('cooldown');
});

test('the figure that was chosen the last time is there, and another or none can be chosen', async ({
  page,
}) => {
  // Without a graphics chip each picture of it takes a while.
  test.slow();
  await drawAnyway(page);
  await start(page, '?studio=phone&figure=crossed');
  await openPage(page, 'Settings');
  const choice = page.getByRole('group', { name: 'Figure' });
  await expect(choice.getByRole('radio', { name: 'Crossed legs' })).toBeChecked();
  for (const name of ['One leg', 'Hand', 'Auto']) {
    await choice.getByText(name).tap();
    await expect(choice.getByRole('radio', { name })).toBeChecked();
  }
});

/** The contrast between the letters and what is behind them, as WCAG defines it, for every pad. */
const contrastsOf = (
  selector: string,
) => `[...document.querySelectorAll('${selector}')].map((pad) => {
  const context = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
  const luminance = (colour) => {
    context.fillStyle = colour;
    context.fillRect(0, 0, 1, 1);
    const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data].map((byte) =>
      byte / 255 <= 0.04045 ? byte / 255 / 12.92 : ((byte / 255 + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const { color, backgroundColor } = getComputedStyle(pad);
  const [dark, light] = [color, backgroundColor].map(luminance).sort((a, b) => a - b);
  return (light + 0.05) / (dark + 0.05);
})`;
const CONTRASTS = contrastsOf('[aria-label="Moods"] button, [aria-label="Mixes"] button');
test('every pad can be read, chosen or not', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, 'phone&library=huge');
  const worst = async () => Math.min(...((await page.evaluate(CONTRASTS)) as number[]));
  await expect(pad(page, 'Party')).toBeEnabled();
  expect(await worst()).toBeGreaterThan(4.5);
  await pad(page, 'Party').tap();
  expect(await worst()).toBeGreaterThan(4.5);
  await open(page, 'phone&library=fresh');
  expect(await worst()).toBeGreaterThan(4.5);
  await open(page, 'phone&library=latina');
  for (const name of [LATINA, 'Party', LATINA]) {
    await pad(page, name).tap();
    expect(await worst()).toBeGreaterThan(4.5);
  }
  await open(page, 'phone&library=remixes');
  await chooseDj(page, 'Remixer');
  expect(await worst()).toBeGreaterThan(4.5);
  await mixes(page).getByRole('button').first().tap();
  expect(await worst()).toBeGreaterThan(4.5);
  await open(page, 'phone&library=latina');
  // A mood is chosen, and Latina is not.
  await pad(page, 'Party').tap();
  await expect(pad(page, LATINA)).toHaveAttribute('aria-pressed', 'false');
  expect(await worst()).toBeGreaterThan(4.5);
});

const isCut = `[...document.querySelectorAll('main button span')].filter(
  (name) => name.scrollWidth > name.parentElement.clientWidth).length`;

for (const [where, width, height, who] of [
  ['a small phone held sideways', 667, 375, 'phone'],
  ['a small Mac at 200 %', 640, 360, 'mac'],
] as const)
  for (const library of ['huge', 'latina'])
    test(`the moods can be read on ${where}, library ${library}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await open(page, `${who}&library=${library}`);
      await expect(startSet(page)).toBeInViewport({ ratio: 1 });
      await expect.poll(() => page.evaluate(LAYOUT_PROBLEMS)).toEqual([]);
      expect(await page.evaluate(isCut)).toBe(0);
    });

for (const [width, height, who] of [
  [390, 844, 'phone'],
  [390, 664, 'phone'],
  [320, 568, 'phone'],
  [844, 390, 'phone'],
  [820, 1180, 'phone'],
  [1100, 760, 'mac'],
  [1440, 900, 'mac'],
] as const)
  test(`Latina has its place among the moods at ${width}x${height}`, async ({ page }) => {
    const layout = () => expect.poll(() => page.evaluate(LAYOUT_PROBLEMS)).toEqual([]);
    await page.setViewportSize({ width, height });
    await open(page, `${who}&library=latina`);
    await pad(page, LATINA).click();
    await pad(page, 'Party').click();
    await layout();
    await expect(startSet(page)).toBeInViewport({ ratio: 1 });
    await play(page);
    await layout();
    if (width < 1100) await button(page, /^Moods/).click();
    // As far to the right as the pads go, and as low.
    const boxes = await pads(page)
      .getByRole('button')
      .evaluateAll((all) => all.map((one) => one.getBoundingClientRect().toJSON()));
    const latina = boxes.at(-1);
    for (const edge of ['right', 'bottom'])
      expect(latina[edge]).toBeCloseTo(Math.max(...boxes.map((box) => box[edge])), 0);
    expect(await page.evaluate(isCut)).toBe(0);
  });

for (const [width, height, who] of [
  [390, 844, 'phone'],
  [390, 664, 'phone'],
  [320, 568, 'phone'],
  [844, 390, 'phone'],
  [820, 1180, 'phone'],
  [1100, 760, 'mac'],
  [1440, 900, 'mac'],
] as const)
  test(`the moods have their place at ${width}x${height} on the ${who}`, async ({ page }) => {
    const layout = () => expect.poll(() => page.evaluate(LAYOUT_PROBLEMS)).toEqual([]);
    await page.setViewportSize({ width, height });
    await open(page, `${who}&library=huge`);
    await expect(startSet(page)).toBeInViewport({ ratio: 1 });
    await layout();
    await say(page, { measuring: { done: 1240, total: 5012 } });
    await pad(page, 'Underground').click();
    await layout();
    await expect(startSet(page)).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(isCut)).toBe(0);

    await play(page);
    await layout();
    expect((await page.getByRole('slider').boundingBox())!.height).toBeGreaterThan(130);
    await page.evaluate('stage.goOffline()');
    await layout();
  });

// The live Remixer, played by src/ui/testing/fake-booth.ts: it plays Rock twice and goes on to Metalcore, or wherever the
// genres that are locked in allow. The second variation of a genre has no lead, and the third one a guest.

const genres = (page: Page) => page.getByRole('group', { name: 'Genres' });
const genre = (page: Page, name: string) =>
  genres(page).getByRole('button', { name: new RegExp(`^${name}($|,)`) });
const parts = (page: Page) => page.getByRole('group', { name: 'What plays' });
const part = (page: Page, name: string) =>
  parts(page).getByRole('button', { name: new RegExp(`^${name}`) });
/** What comes next, and the song for one part of it. */
const card = (page: Page) => page.getByRole('group', { name: /^Next/ });
const cell = (page: Page, name: string) =>
  card(page).getByRole('button', { name: new RegExp(`^${name}, `) });
const songIn = (pad: Locator) => pad.locator('.name').first();
const openMore = (page: Page) => button(page, /^More/);
const loop = (page: Page) => button(page, /^Loop/);
/** Of the next variation. */
const barsLeft = async (page: Page) =>
  Number((await card(page).textContent())!.match(/Next, in (\d+) bars?/)![1]);
/** Every tap that reached the DJ. */
const taps = (page: Page) =>
  page.evaluate(`stage.calls.filter(([name]) =>
    ['toggle', 'lock', 'browse', 'swap', 'mixNext', 'guest', 'drop', 'again', 'put'].includes(name))
      .map((call) => call.join(' '))`) as Promise<string[]>;
/** The number that is counted down on a pad. */
const countIn = (pad: Locator) => pad.locator('b').first();

/** Pads whose words do not fit, or run into the number, the plug or the arrows beside them. Titles may end in dots. */
const CUT_PADS = `[...document.querySelectorAll('button:has(.face)')].flatMap((pad) => {
  if (!pad.checkVisibility()) return [];
  const face = pad.querySelector('.face');
  const box = pad.getBoundingClientRect();
  const [word, name] = ['small', '.name'].map((part) => face.querySelector(part));
  const line = pad.matches('.wraps') ? word : name;
  const range = document.createRange();
  range.selectNodeContents(line);
  const isGuest = pad.matches('.wraps') && word.textContent.includes(',');
  const end = isGuest ? word.getBoundingClientRect().right : range.getBoundingClientRect().right;
  const marks = ['b', '.swap', ...(pad.matches('.plugged:not(.counts)') ? ['.jack'] : [])];
  const isCovered = marks.some((mark) => {
    const { width, left } = face.querySelector(mark)?.getBoundingClientRect() ?? {};
    return width && left < end;
  });
  const isCut = end > box.right - 3 || [word, name].some((part) => {
    const { top, bottom } = part.getBoundingClientRect();
    return top < box.top || bottom > box.bottom;
  });
  const [upper, lower] = [word, name].map((part) => part.getBoundingClientRect()).sort((a, b) => a.top - b.top);
  const isOver = word.textContent && lower.top < upper.bottom - 2;
  return isCut || isCovered || isOver ? [pad.innerText] : [];
})`;
/** Genres whose name, or the word above it, runs into something, and those whose plug is not on their pad. */
const CUT_GENRES = `[...document.querySelectorAll('[role="group"][aria-label="Genres"] button')].flatMap((pad) => {
  const [word, name] = ['small', 'span'].map((part) => {
    const range = document.createRange();
    range.selectNodeContents(pad.querySelector(part));
    return range.getBoundingClientRect();
  });
  const box = pad.getBoundingClientRect();
  const plug = pad.getAttribute('aria-pressed') === 'true' ? pad.querySelector('svg').getBoundingClientRect() : null;
  const isCut = name.right > box.right - 2 || name.bottom > box.bottom || (word.width && word.bottom > name.top + 3);
  const isCovered = plug && (word.right > plug.left || (name.right > plug.left && name.top < plug.bottom - 3));
  const isOff = plug && (plug.top < box.top || plug.bottom > box.bottom || plug.left < box.left);
  return isCut || isCovered || isOff ? [pad.innerText] : [];
})`;
/** What the card says above its songs, where it runs into the buttons beside it. */
const CUT_CARD = `[...document.querySelectorAll('[aria-label^="Next"] .words > *')].filter((line) => {
  const range = document.createRange();
  range.selectNodeContents(line);
  const { right } = line.parentElement.getBoundingClientRect();
  return line.checkVisibility() && range.getBoundingClientRect().right > right;
}).map((line) => line.innerText)`;
/** Buttons without words too. */
const SMALL_BUTTONS = `[...document.querySelectorAll('[aria-label^="Next"] button')].filter((one) => {
  const { width, height } = one.getBoundingClientRect();
  return one.checkVisibility() && (width < 44 || height < 44);
}).map((one) => one.ariaLabel)`;
const FACES = contrastsOf(
  [
    'button:has(.face)',
    'button .lit:not([style*="--lit: 0;"])',
    '[role="group"][aria-label="Genres"] button',
    '[aria-label^="Next"]',
    '[aria-label^="Next"] button:enabled',
  ].join(),
);

/** All that is on the board can be read and pressed. */
async function expectBoardToFit(page: Page) {
  await expect.poll(() => page.evaluate(layoutProblems(44))).toEqual([]);
  for (const problems of [CUT_PADS, CUT_GENRES, CUT_CARD, SMALL_BUTTONS])
    expect(await page.evaluate(problems)).toEqual([]);
  expect(Math.min(...((await page.evaluate(FACES)) as number[]))).toBeGreaterThan(4.5);
}

/** Makes the page as large as each of these, `390x844 844x390`, and looks at it. */
async function atEach(
  page: Page,
  sizes: string,
  look: (size: { width: number; height: number }) => Promise<unknown>,
) {
  for (const size of sizes.split(' ')) {
    const [width, height] = size.split('x').map(Number) as [number, number];
    await page.setViewportSize({ width, height });
    await test.step(size, () => look({ width, height }));
  }
}

async function playLive(page: Page, query = '') {
  await open(page, `phone&library=live${query}`);
  await play(page);
}
const live = (page: Page) => songs(page).getByRole('heading').first();

test('the genres are where the moods are, with what opens, and nothing moves with the DJ', async ({
  page,
}) => {
  await open(page, 'phone&library=live&dj=selector');
  await expect(startSet(page)).toContainText('183 songs');
  const plug = await startSet(page).boundingBox();
  await chooseDj(page, 'Remixer');
  await expect(page.getByText('Pick a genre, or just start.')).toBeVisible();
  await expect(page.getByText('Plays live with parts of many songs.')).toBeVisible();
  await expect(startSet(page)).toContainText(`${STYLES.length} genres`);
  expect(await startSet(page).boundingBox()).toEqual(plug);
  await expect(genres(page).getByRole('button')).toHaveCount(STYLES.length);
  await expect(card(page)).toContainText('Starts with');
  await expect(card(page).getByRole('heading')).toHaveText('Rock');
  await expect(button(page, 'Mix now')).toHaveCount(0);

  await genre(page, 'Cumbia').tap();
  await expect(genre(page, 'Cumbia')).toHaveAttribute('aria-pressed', 'true');
  await expect(startSet(page)).toContainText('Only Cumbia');
  await expect(card(page).getByRole('heading')).toHaveText('Cumbia');
  await genre(page, 'Reggaeton').tap();
  await expect(startSet(page)).toContainText('2 genres');
  // The same taps as later, and what was chosen is what opens.
  await button(page, 'Another one').tap();
  await cell(page, 'Drums').tap();
  const chosen = (await songIn(cell(page, 'Drums')).textContent())!;
  expect(await startSet(page).boundingBox()).toEqual(plug);
  await play(page);
  await expect(live(page)).toHaveText('Cumbia');
  await advance(page, 12);
  await expect(part(page, 'Kick')).toContainText(chosen);
  expect(await taps(page)).toEqual(['lock cumbia', 'lock reggaeton', 'browse 1', 'swap drums']);
});

test('a genre without enough parts cannot be locked in, before or later', async ({ page }) => {
  await open(page, 'phone&library=live&missing=metal');
  await expect(genre(page, 'Metal')).toBeDisabled();
  await expect(startSet(page)).toContainText(`${STYLES.length - 1} genres`);
  await play(page);
  await expect(genre(page, 'Metal')).toBeDisabled();
  await expect(genre(page, 'Metal')).toContainText('None');
  await genre(page, 'Metal').tap({ force: true });
  await page.keyboard.press('2');
  expect(await taps(page)).toEqual([]);
  // Where a button stands for all of them, it does not wear the colour of this one either.
  await page.setViewportSize({ width: 390, height: 664 });
  await expect(button(page, 'Genres: Every genre').locator('i')).toHaveCount(STYLES.length - 1);
});

test('a tap on a genre changes what comes, and never what plays', async ({ page }) => {
  await playLive(page);
  await advance(page, 12);
  await expect(page.getByText('Every genre, or tap the ones you want')).toBeVisible();
  await expect(genre(page, 'Rock')).toContainText('playing');
  await expect(card(page).getByRole('heading')).toHaveText('Rock');
  await genre(page, 'House').tap();
  await expect(page.getByText('Only House')).toBeVisible();
  await expect(genre(page, 'House')).toContainText('next');
  await expect(card(page).getByRole('heading')).toHaveText('House');
  await expect(live(page)).toHaveText('Rock');
  await expect(part(page, 'Kick')).toHaveAttribute('aria-pressed', 'true');
  await genre(page, 'Rock').tap();
  await expect(page.getByText('Rock and House')).toBeVisible();
  await genre(page, 'House').tap();
  await genre(page, 'Rock').tap();
  await expect(page.getByText('Every genre, or tap the ones you want')).toBeVisible();
  await expect(genres(page).getByRole('button', { pressed: true })).toHaveCount(0);
  await expect(live(page)).toHaveText('Rock');
});

test('the card says which tempo comes, as long as it is another one', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await playLive(page, '&locked=rock');
  await advance(page, 12);
  await expect(page.locator('header')).toContainText('138.9 BPM');
  await expect(card(page)).toContainText(/Next, in \d+ bars/);
  await expect(card(page)).not.toContainText('BPM');
  // House is slower.
  await genre(page, 'House').tap();
  await genre(page, 'Rock').tap();
  expect(await card(page).ariaSnapshot()).toMatch(/Next, in \d+ bars, 125 BPM/);
  // The longest it can be: with so many more rounds, it is more than a hundred bars away.
  for (let round = 0; round < 4; round++) await loop(page).tap();
  await expect(card(page)).toContainText(/in \d{3} bars, 125 BPM/);
  const phones = '320x568 344x780 360x640 375x667 375x812 390x664 390x844 430x932';
  const sideways = '568x320 640x360 667x331 667x375 740x360 844x340 844x390 932x430';
  await atEach(page, `${phones} ${sideways} 820x1180 900x760 1440x900`, () =>
    expectBoardToFit(page),
  );
  // Dubstep has the tempo of what plays.
  await page.setViewportSize({ width: 390, height: 844 });
  await genre(page, 'Dubstep').tap();
  await genre(page, 'House').tap();
  await expect(card(page).getByRole('heading')).toHaveText('Dubstep');
  await expect(card(page)).not.toContainText('BPM');
});

test('the card shows what comes and when, and each song on it can be another one', async ({
  page,
}) => {
  await playLive(page);
  await advance(page, 12);
  await expect(card(page)).toHaveAccessibleName('Next');
  await expect(card(page)).toContainText(/Next, in \d+ bars/);
  await expect(card(page).locator('.parts').getByRole('button')).toHaveCount(6);
  const titles = () => card(page).locator('.face:not(.lit) .name').allTextContents();
  const first = await titles();
  // Not a song of its own, so there is none for this part.
  await expect(cell(page, 'Lead')).toHaveAccessibleName('Lead, none, add one');

  await cell(page, 'Bass & chords').tap();
  await expect(card(page)).toHaveAccessibleName('Next, your choice');
  const swapped = await titles();
  expect(swapped.map((title, i) => title === first[i])).toEqual([
    ...[true, true, true, false, true, true],
  ]);
  await cell(page, 'Lead').tap();
  await expect(cell(page, 'Lead')).toContainText(/\w+ \w+/);
  await expect(cell(page, 'Lead')).not.toContainText('Tap to add');

  await expect(button(page, 'Back to the one before')).toBeDisabled();
  const before = await titles();
  await button(page, 'Another one').tap();
  expect(await titles()).not.toEqual(before);
  await button(page, 'Back to the one before').tap();
  expect(await titles()).toEqual(before);

  await button(page, 'Mix now').tap();
  await expect(card(page)).toContainText(/Next, in \d bars/);
  await until(page, 'TRANSITIONING');
  await expect(songs(page)).toContainText('Coming in');
  // The one after it is on the card already, and nobody chose that.
  await expect(card(page)).toHaveAccessibleName('Next');
  await expect(button(page, 'Mix now')).toBeDisabled();
  await advance(page, 8);
  await expect(part(page, 'Bass')).toContainText(before[3]!);
  expect(await taps(page)).toEqual(['swap bed', 'swap riff', 'browse 1', 'browse -1', 'mixNext']);
});

test('a part with one song offers no other one', async ({ page }) => {
  await playLive(page, '&single=perc');
  await expect(cell(page, 'Perc')).toBeDisabled();
  await cell(page, 'Perc').tap({ force: true });
  expect(await taps(page)).toEqual([]);
});

test('what was changed is seen at once, also when its files are still on the way', async ({
  page,
}) => {
  await playLive(page, '&held=next');
  const drums = (await songIn(cell(page, 'Drums')).textContent())!;
  await cell(page, 'Drums').tap();
  await expect(songIn(cell(page, 'Drums'))).not.toHaveText(drums);
  await expect(card(page)).toContainText('Next, loading');
  await expect(button(page, 'Mix now')).toBeDisabled();
  await page.evaluate(`stage.deliver('next')`);
  await expect(card(page)).toContainText(/Next, in \d+ bars/);
  await expect(button(page, 'Mix now')).toBeEnabled();
});

test('while the first parts are loading, what comes next can be chosen already', async ({
  page,
}) => {
  await open(page, 'phone&library=live');
  await startSet(page).click();
  await expect(page.getByText('Loading…')).toBeVisible();
  await expect(startSet(page)).toBeHidden();
  await expect(parts(page).getByRole('button', { disabled: true })).toHaveCount(8);
  for (const name of ['Guest', 'Drop', 'Loop']) await expect(button(page, name)).toBeDisabled();
  await page.keyboard.press('l');
  expect(await taps(page)).toEqual([]);
  await expect(genres(page).getByRole('button', { disabled: true })).toHaveCount(0);
  await expect(cell(page, 'Drums')).toBeEnabled();
  await advance(page, 1);
  await expect(parts(page).getByRole('button', { disabled: true })).toHaveCount(0);
});

test('a pad answers when the finger comes down, and several at once', async ({ page }) => {
  await playLive(page);
  await expect(page.getByText('Tap a part to take it out or bring it in.')).toBeVisible();
  await advance(page, 12);
  await expect(part(page, 'Kick')).toHaveAttribute('aria-pressed', 'true');
  const [one, two] = [await middleOf(part(page, 'Kick')), await middleOf(part(page, 'Bass'))];
  const finger = await fingers(page);
  await finger.press(1, one.x, one.y);
  // Nothing was lifted yet.
  await expect(part(page, 'Kick')).toHaveAttribute('aria-pressed', 'false');
  await finger.press(2, two.x, two.y);
  await expect(part(page, 'Bass')).toHaveAttribute('aria-pressed', 'false');
  await finger.lift(1);
  await finger.lift(2);
  expect(await taps(page)).toEqual(['toggle kick', 'toggle bass']);
  await expect(page.getByText('Tap a part to take it out or bring it in.')).toBeHidden();
  await expect(page.getByText('Press and drag to change the sound.')).toBeVisible();

  await advance(page, 2);
  await expect(part(page, 'Kick')).toContainText('add');
  await expect(part(page, 'Kick')).toHaveAccessibleName('Kick, silent');
  // One tap is one press, also when the browser adds a click to it.
  await part(page, 'Kick').tap();
  await button(page, 'Guest').tap();
  await button(page, 'Drop').tap();
  await cell(page, 'Hats').tap();
  expect((await taps(page)).slice(2)).toEqual(['toggle kick', 'guest', 'drop', 'swap hats']);
});

test('while one finger holds Build, another one picks a genre, looks further, loops and mixes', async ({
  page,
}) => {
  await playLive(page);
  await advance(page, 12);
  const finger = await fingers(page);
  const build = await middleOf(button(page, 'Hold to Build'));
  await finger.press(1, build.x, build.y);
  const wanted = [
    [genre(page, 'Metal'), 'lock metal'],
    [button(page, 'Another one'), 'browse 1'],
    [button(page, 'Back to the one before'), 'browse -1'],
    [loop(page), 'again'],
    [button(page, 'Mix now'), 'mixNext'],
  ] as const;
  const heard: string[] = [];
  for (const [pad, tap] of wanted) {
    const { x, y } = await middleOf(pad);
    await finger.press(2, x, y);
    heard.push(tap);
    // It is not lifted yet, and lifting it is not another tap.
    expect(await taps(page)).toEqual(heard);
    await finger.lift(2);
    expect(await taps(page)).toEqual(heard);
  }
  await finger.lift(1);
});

test('a genre, an arrow and Mix now act once for a finger, a mouse, a key and a screen reader', async ({
  page,
}) => {
  await playLive(page);
  await advance(page, 12);
  const ways: readonly ((pad: Locator) => Promise<unknown>)[] = [
    (pad) => pad.tap(),
    (pad) => pad.click(),
    (pad) => pad.press('Enter'),
    // A click without a pointer before it.
    (pad) => pad.dispatchEvent('click'),
  ];
  for (const [i, way] of ways.entries()) {
    await way(genre(page, 'Metal'));
    await way(button(page, 'Another one'));
    expect((await taps(page)).slice(2 * i)).toEqual(['lock metal', 'browse 1']);
  }
  const mix = button(page, 'Mix now');
  for (const [i, way] of ways.entries()) {
    await open(page, 'phone&library=live');
    await play(page);
    await advance(page, 12);
    await way(mix);
    expect(await taps(page), `way ${i}`).toEqual(['mixNext']);
  }
});

test('a finger holds Build beside the pads, and a call lets go of it', async ({ page }) => {
  await playLive(page);
  const build = await middleOf(button(page, 'Hold to Build'));
  const finger = await fingers(page);
  const held = () =>
    page.evaluate(`stage.calls.filter(([name]) => name === 'holdBuild').map(([, on]) => on)`);
  await finger.press(1, build.x, build.y);
  expect(await held()).toEqual([true]);
  await finger.lift(1);
  expect(await held()).toEqual([true, false]);
  await finger.press(1, build.x, build.y);
  await finger.cancel();
  await expect.poll(held).toEqual([true, false, true, false]);
});

test('Loop adds a round with each tap, up to four, and then lets go', async ({ page }) => {
  await playLive(page);
  await advance(page, 12);
  await expect(loop(page)).toHaveAccessibleName('Loop, plays this mix once more');
  await expect(loop(page)).toContainText('once more');
  const planned = await barsLeft(page);
  const covers = () =>
    loop(page)
      .locator('.lit')
      .evaluate((lit) => lit.style.getPropertyValue('--lit'));
  for (const [i, rounds] of ['1 more round', '2 more rounds', '3 more rounds'].entries()) {
    await loop(page).tap();
    await expect(loop(page)).toHaveAccessibleName(`Loop, ${rounds}`);
    await expect(loop(page)).toContainText(`×${i + 1}`);
    expect(await covers()).toBe(String((i + 1) / 4));
    // The card says at once what it does.
    expect(await barsLeft(page)).toBe(planned + 32 * (i + 1));
  }
  await loop(page).tap();
  await expect(loop(page)).toHaveAccessibleName('Loop, 4 more rounds, a tap lets go');
  await loop(page).tap();
  await expect(loop(page)).toHaveAccessibleName('Loop, plays this mix once more');
  expect(await barsLeft(page)).toBe(planned);
  expect(await taps(page)).toEqual(Array(5).fill('again'));
});

test('the rounds of a loop count down by themselves, and go with a mix', async ({ page }) => {
  await playLive(page);
  await advance(page, 12);
  await loop(page).tap();
  await loop(page).tap();
  await expect(loop(page)).toContainText('×2');
  // Two bars and a half after the last round has begun.
  const bars = (await barsLeft(page)) - 32;
  await advance(page, ((bars + 2.5) * 4 * 60) / 138.9);
  await expect(loop(page)).toContainText('×1');
  await button(page, 'Mix now').tap();
  await expect(loop(page)).toContainText('once more');
});

test('a pad counts the last beats, and is full on the line', async ({ page }) => {
  await playLive(page);
  const kick = part(page, 'Kick');
  const counts: string[] = [];
  const covers: string[] = [];
  // It comes in after four bars of 1.7 s. The start took one second of it.
  await advance(page, 4);
  for (let i = 0; i < 24; i++) {
    const [count] = await countIn(kick).allTextContents();
    if (count && count !== counts.at(-1)) {
      counts.push(count);
      covers.push(
        await kick.locator('.lit').evaluate((lit) => lit.style.getPropertyValue('--lit')),
      );
    }
    await advance(page, 0.2);
  }
  expect(counts).toEqual(['4', '3', '2', '1']);
  expect(covers).toEqual(['0.25', '0.5', '0.75', '1']);
  await expect(countIn(kick)).toHaveCount(0);
  await expect(kick).toHaveAccessibleName(/^Kick, [^,]+, Rock$/);
});

test('a part that has to wait says for how long, so that nobody taps again and sends it away', async ({
  page,
}) => {
  await playLive(page);
  await advance(page, 14);
  const voice = part(page, 'Voice');
  await expect(voice).toContainText('add');
  await voice.tap();
  await expect(voice).toContainText('in 4 bars');
  await expect(voice).toHaveAttribute('aria-pressed', 'true');
  await voice.tap();
  await expect(voice).toContainText('add');
  await expect(voice).toHaveAttribute('aria-pressed', 'false');
  await voice.tap();
  await advance(page, 2);
  await expect(voice).toContainText('in 3 bars');
  await expect(countIn(voice)).toHaveCount(0);
  await advance(page, 2.4);
  await expect(countIn(voice)).toHaveText(/^[1-4]$/);
  await expect(voice).not.toContainText('bar');
  const title = (await voice.locator('small').first().textContent())!;
  await expect(voice).toHaveAccessibleName(`Voice, ${title}, Rock, coming in`);
});

test('Guest says when no song fits, and names the song where its genre plays already', async ({
  page,
}) => {
  const guest = button(page, 'Guest');
  await page.setViewportSize({ width: 320, height: 568 });
  await playLive(page, '&guest=none');
  await expect(guest).toContainText('none fits');
  await expect(guest).toBeDisabled();
  await expectBoardToFit(page);
  await guest.tap({ force: true });
  expect(await taps(page)).toEqual([]);

  // No genre that is near has its tempo.
  await playLive(page, '&locked=dembow&titles=long');
  await guest.tap();
  await expect(guest).toContainText('on the Slow Train');
  await expect(guest).toHaveAccessibleName(
    /^Guest, a voice or a lead of another song, .+ \(Live\), Dembow, coming in$/,
  );
  await expectBoardToFit(page);
});

test('without motion the numbers stay, and no colour runs through a pad', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await playLive(page);
  await advance(page, 5);
  await expect(countIn(part(page, 'Kick'))).toHaveText(/^[1-4]$/);
  const colour = part(page, 'Kick').locator('.lit');
  await expect(colour).toHaveCSS('clip-path', 'inset(0px 100% 0px 0px)');
  await expect(colour).toHaveCSS('transition-duration', '0s');
});

test('a part that is not there yet says so, and comes by itself', async ({ page }) => {
  await playLive(page, '&held=riff');
  await part(page, 'Lead').tap();
  await expect(part(page, 'Lead')).toContainText('loading');
  await page.evaluate(`stage.deliver('riff')`);
  await expect(part(page, 'Lead')).toHaveAttribute('aria-pressed', 'true');
  await expect(part(page, 'Lead')).not.toContainText('loading');
});

test('a phone that is too low has the genres behind a button that wears their colours', async ({
  page,
}) => {
  // Or too narrow for five names beside each other.
  await page.setViewportSize({ width: 320, height: 844 });
  await playLive(page);
  await expect(genres(page)).toHaveCount(0);
  await expectBoardToFit(page);
  await page.setViewportSize({ width: 390, height: 664 });
  await expect(genres(page)).toHaveCount(0);
  await expect(openMore(page)).toHaveCount(0);
  const opener = button(page, 'Genres: Every genre');
  await expect(opener.locator('i')).toHaveCount(STYLES.length);
  await opener.tap();
  await expect(genres(page).getByRole('button')).toHaveCount(STYLES.length);
  await genre(page, 'House').tap();
  await genre(page, 'Dembow').tap();
  await expect(sheet(page)).toContainText('House and Dembow');
  await button(page, 'Close').tap();
  await expect(button(page, 'Genres: House and Dembow').locator('i')).toHaveCount(2);
  await expect(card(page).getByRole('heading')).toHaveText('House');
});

test('the keys lock genres in and mix, and a pad with the focus acts once', async ({ page }) => {
  await page.setViewportSize(MAC);
  await open(page, 'mac&library=live');
  await play(page);
  const presets = page.getByRole('group', { name: 'How to mix' });
  await expect(presets).toHaveCount(0);
  await expect(button(page, 'Keep effect')).toHaveCount(0);
  await page.keyboard.press('7');
  await expect(genre(page, 'House')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('l');
  await expect(loop(page)).toContainText('×1');
  await page.keyboard.press('n');
  await part(page, 'Hats').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press(' ');
  await cell(page, 'Voice').focus();
  await page.keyboard.press('Enter');
  expect(await taps(page)).toEqual([
    ...['lock house', 'again', 'mixNext', 'toggle hats', 'toggle hats', 'swap voice'],
  ]);
  await expect(button(page, 'Pause')).toBeVisible();

  // Here the choice of the DJ has its place on the main screen.
  await chooseDj(page, 'Selector');
  await expect(genres(page)).toHaveCount(0);
  await expect(pads(page)).toBeVisible();
  await expect(presets).toBeVisible();
});

test('a key that is held presses once', async ({ page }) => {
  await page.setViewportSize(MAC);
  await open(page, 'mac&library=live');
  await play(page);
  const hold = async (key: string) => {
    for (let i = 0; i < 6; i++) await page.keyboard.down(key);
    await page.keyboard.up(key);
  };
  await part(page, 'Hats').focus();
  await hold('Enter');
  await hold(' ');
  await hold('l');
  expect(await taps(page)).toEqual(['toggle hats', 'toggle hats', 'again']);
  // Of two DJs, every arrow is the other one.
  await dj(page, 'Remixer').focus();
  await hold('ArrowLeft');
  await expect(dj(page, 'Selector')).toBeChecked();
});

test('the focus goes along with the choice of the DJ, to where the other one has it', async ({
  page,
}) => {
  const change = async (key: string, to: 'Selector' | 'Remixer') => {
    await page.keyboard.press(key);
    await expect(dj(page, to)).toBeChecked();
    await expect(dj(page, to)).toBeFocused();
  };
  await page.setViewportSize(MAC);
  await open(page, 'mac&library=live');
  await play(page);
  await dj(page, 'Remixer').focus();
  await change('ArrowLeft', 'Selector');
  await change('ArrowRight', 'Remixer');

  // From the sheet, where only the Remixer has it on such a screen.
  await openMore(page).press('Enter');
  await expect(sheet(page)).toBeFocused();
  await dj(sheet(page), 'Remixer').focus();
  await change('ArrowLeft', 'Selector');
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toBeHidden();
  await expect(dj(page, 'Selector')).toBeFocused();
  await change('ArrowRight', 'Remixer');

  // Too small for the moods, so the Selector has it behind a button.
  await page.setViewportSize({ width: 1000, height: 720 });
  await page.keyboard.press('ArrowLeft');
  await expect(button(page, /^Moods/)).toBeFocused();
});

test('the sheet keeps the focus, and gives it back to a button that is there', async ({ page }) => {
  await playLive(page);
  await openMore(page).press('Enter');
  await dj(sheet(page), 'Remixer').focus();
  await page.keyboard.press('ArrowLeft');
  await expect(dj(sheet(page), 'Selector')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toBeHidden();
  await expect(button(page, /^Moods/)).toBeFocused();

  await page.keyboard.press('Enter');
  await dj(sheet(page), 'Selector').focus();
  await page.keyboard.press('ArrowRight');
  await expect(dj(sheet(page), 'Remixer')).toBeFocused();
  await advance(page, 4);
  // This part goes with its genre.
  await sheet(page).getByRole('group', { name: 'Kick' }).getByRole('button').first().focus();
  await page.keyboard.press('3');
  await until(page, 'TRANSITIONING');
  await until(page, 'CRUISING');
  await expect(sheet(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toBeHidden();
  await expect(openMore(page)).toBeFocused();
});

test('two thumbs that slip apart do not zoom, and the sheet scrolls from its pads', async ({
  page,
}) => {
  // The sheet is there at once.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 320, height: 568 });
  await playLive(page);
  const finger = await fingers(page);
  const [one, two] = [await middleOf(part(page, 'Snare')), await middleOf(cell(page, 'Voice'))];
  await finger.press(1, one.x, one.y);
  await finger.press(2, two.x, two.y);
  for (let slip = 5; slip <= 30; slip += 5) {
    await finger.move(1, one.x - slip, one.y - slip);
    await finger.move(2, two.x + slip, two.y + slip);
  }
  await finger.lift(1);
  await finger.lift(2);
  expect(await page.evaluate('visualViewport.scale')).toBe(1);

  await button(page, /^Genres/).tap();
  const pad = await middleOf(genre(page, 'House'));
  await finger.press(1, pad.x, pad.y);
  for (let way = 20; way <= 120; way += 20) await finger.move(1, pad.x, pad.y - way);
  await finger.lift(1);
  await expect.poll(() => sheet(page).evaluate((node) => node.scrollTop)).toBeGreaterThan(50);
  expect((await taps(page)).filter((tap) => tap.startsWith('lock'))).toEqual([]);
});

test('More has every loop that can sound now, and what else can be set', async ({ page }) => {
  await playLive(page);
  await advance(page, 12);
  await openMore(page).tap();
  await expect(sheet(page).getByRole('searchbox')).toHaveCount(0);
  for (const name of ['Kick', 'Snare', 'Hats', 'Perc', 'Bass', 'Chords', 'Lead', 'Voice'])
    await expect(sheet(page).getByRole('group', { name })).toBeVisible();
  const kicks = sheet(page).getByRole('group', { name: 'Kick' }).getByRole('button');
  await expect(kicks).toHaveCount(6);
  await expect(kicks.first()).toHaveAttribute('aria-pressed', 'true');
  await expect(kicks.first()).toContainText('playing');
  await expect(kicks.last()).not.toContainText('playing');
  await kicks.last().tap();
  await expect(kicks.last()).toContainText('coming');
  await advance(page, 3);
  await expect(kicks.last()).toHaveAttribute('aria-pressed', 'true');
  await expect(kicks.first()).toHaveAttribute('aria-pressed', 'false');
  // What sounds goes out, as on the board.
  await kicks.last().tap();
  expect((await taps(page)).map((tap) => tap.split(' ')[0])).toEqual(['put', 'toggle']);

  await sheet(page).getByText('Settings', { exact: true }).tap();
  await expect(sheet(page)).toContainText('Late 0, longest wait 1.0 s, 84 MB');
  await expect(sheet(page).getByText('When a song ends')).toHaveCount(0);
  await sheet(page).getByText('Parts', { exact: true }).tap();
  await chooseDj(page, 'Selector');
  await expect(sheet(page).getByRole('searchbox')).toBeVisible();
  await expect(pads(page)).toBeVisible();
});

test('the rows of the grid are worked out only while the sheet shows them', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await playLive(page);
  const reads = () => page.evaluate('stage.handReads()') as Promise<number>;
  await part(page, 'Hats').tap();
  await advance(page, 4);
  expect(await reads()).toBe(0);
  await openMore(page).tap();
  await expect(sheet(page).getByRole('group', { name: 'Kick' })).toBeVisible();
  await advance(page, 1);
  expect(await reads()).toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toHaveCount(0);
  const closed = await reads();
  await advance(page, 4);
  expect(await reads()).toBe(closed);
});

test('an effect that was kept does not stay when the pads come', async ({ page }) => {
  await page.setViewportSize(MAC);
  await open(page, 'mac&library=live&dj=selector');
  await play(page);
  await button(page, 'Keep effect').click();
  const { x, y } = await middleOf(page.getByRole('slider'));
  await page.mouse.move(x + 60, y - 40);
  await page.mouse.down();
  await page.mouse.up();
  const effect = () => page.getByRole('slider').getAttribute('aria-valuetext');
  expect(await effect()).toContain('Echo');
  await chooseDj(page, 'Remixer');
  await advance(page, 1);
  expect(await effect()).not.toContain('Echo');
});

for (const [width, height, who] of [
  [390, 844, 'phone'],
  [390, 664, 'phone'],
  [320, 568, 'phone'],
  // An iPhone whose own bars take their part, and a narrow phone.
  [375, 780, 'phone'],
  [344, 780, 'phone'],
  [844, 390, 'phone'],
  // Two iPhones held sideways in Safari, whose bars are there as well.
  [844, 340, 'phone'],
  [667, 375, 'phone'],
  [667, 331, 'phone'],
  [820, 1180, 'phone'],
  [1100, 760, 'mac'],
  [1100, 808, 'mac'],
  [1440, 900, 'mac'],
] as const)
  test(`the whole board has its place at ${width}x${height}`, async ({ page }) => {
    // Colours that are on their way are neither one nor the other.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const layout = () => expectBoardToFit(page);
    const hasGenres = height >= 760;
    await page.setViewportSize({ width, height });
    await open(page, `${who}&library=live&dj=selector`);
    const plug = await startSet(page).boundingBox();
    await chooseDj(page, 'Remixer');
    await layout();
    expect(await startSet(page).boundingBox()).toEqual(plug);
    // The third one has a guest.
    await button(page, 'Another one').click();
    await button(page, 'Another one').click();
    await genre(page, 'Metalcore').click();
    await genre(page, 'Rock').click();
    await genre(page, 'Metalcore').click();
    await layout();

    // Long titles, the beginning, a part that goes out, a guest, a drop, and the way into another genre.
    await open(page, `${who}&library=live&titles=long`);
    await layout();
    await play(page);
    await advance(page, 4.6);
    await layout();
    await expect(parts(page).getByRole('button')).toHaveCount(8);
    await expect(card(page).locator('.parts').getByRole('button')).toHaveCount(6);
    await expect(genres(page).getByRole('button')).toHaveCount(hasGenres ? STYLES.length : 0);
    const effect = await page.getByRole('slider', { includeHidden: true }).boundingBox();
    if (effect) expect(effect.height).toBeGreaterThanOrEqual(100);
    await advance(page, 8);
    await part(page, 'Chords').click();
    await button(page, 'Another one').click();
    await expect(cell(page, 'Voice')).toContainText('Metalcore');
    await layout();
    await button(page, 'Guest').click();
    await advance(page, 4);
    await expect(button(page, 'Guest')).toContainText('Metalcore');
    await layout();
    await button(page, 'Drop').click();
    await expect(button(page, 'Drop')).toContainText(/in \d bars/);
    await layout();
    for (const rounds of [1, 2, 3, 4]) {
      await loop(page).click();
      await expect(loop(page)).toContainText(`×${rounds}`);
      await layout();
    }
    await loop(page).click();
    // The tenth is on the 0.
    for (const key of ['3', '7', '0']) await page.keyboard.press(key);
    await expect(page.getByText('Metalcore, House and Cumbia')).toBeVisible();
    await layout();
    await until(page, 'TRANSITIONING');
    await layout();
    await page.evaluate('stage.goOffline()');
    await layout();
    await button(page, hasGenres ? /^More/ : /^Genres/).click();
    await expect(sheet(page)).toBeVisible();
    expect(await page.evaluate(CUT_PADS)).toEqual([]);
    expect(await page.evaluate(CUT_GENRES)).toEqual([]);
    expect(Math.min(...((await page.evaluate(FACES)) as number[]))).toBeGreaterThan(4.5);
  });

test('on every start page each genre has a pad for a thumb, with a name that can be read', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // Upright, then sideways, both with and without the bars of the browser.
  const upright =
    '320x568 320x693 344x882 360x640 360x740 375x553 375x635 375x667 390x664 390x699 390x700 390x740 390x844 430x932 500x540 580x568';
  const sideways = '568x320 600x540 640x360 667x331 667x375 740x360 844x390 932x430 1024x600';
  // On the Mac something stands below, so there is less room.
  const windows =
    '460x568 500x540 500x640 520x568 560x568 580x568 600x500 600x540 600x568 620x568 640x600 690x640 1100x760 1280x720';
  for (const [who, sizes] of [
    ['phone', `${upright} ${sideways}`],
    ['mac', windows],
  ] as const) {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, `${who}&library=live&missing=salsa`);
    await genre(page, 'Reggaeton').tap();
    await atEach(page, sizes, () => expectBoardToFit(page));
  }
});

test('a few genres have larger pads and need no button for all, before and while the demo plays', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const phones =
    '320x568 340x640 360x640 375x553 375x812 390x664 390x844 430x932 568x320 667x331 667x375 812x375 844x340';
  const others = '500x540 600x540 820x1180 900x700 1024x600 1100x760 1280x720 1440x900';
  const sizes = `${phones} ${others}`;
  for (const few of [
    ['House', 'Cumbia'],
    ['House', 'Cumbia', 'Reggaeton'],
    ['Rock', 'Metal', 'Rave', 'Electronic'],
  ]) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${address}?titles=long&loops=${few.join().toLowerCase()}`);
    await expect(genres(page).locator('button > span')).toHaveText(few);
    // Beside the choice of the DJ, what is first up still has its place.
    await chooseDj(page, 'Selector');
    await atEach(page, sizes, () =>
      expect.poll(() => page.evaluate(layoutProblems(44))).toEqual([]),
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await chooseDj(page, 'Remixer');
    await genre(page, few.at(-1)!).tap();
    await atEach(page, sizes, async () => {
      await expectBoardToFit(page);
      const heights = await genres(page).evaluate((group) =>
        [...group.querySelectorAll('button')].map((pad) => pad.getBoundingClientRect().height),
      );
      expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);
    });
    await play(page);
    await advance(page, 4.6);
    await atEach(page, sizes, async ({ width }) => {
      await expectBoardToFit(page);
      await expect(genres(page).getByRole('button')).toHaveCount(width < 340 ? 0 : few.length);
    });
    // The keys count the pads that are there.
    await page.keyboard.press('1');
    await page.keyboard.press(String(few.length));
    expect((await taps(page)).at(-2)).toBe(`lock ${few[0]!.toLowerCase()}`);
    await expect(genre(page, few[0]!)).toHaveAttribute('aria-pressed', 'true');
  }
});

for (const query of ['studio=phone&library=live&missing=salsa', 'loops=rock,metal,rave,electronic'])
  test(`beside the notch and the bar of an iPhone all pads stay as high as a thumb, ${query}`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`${address}?${query}`);
    await genres(page)
      .getByRole('button', { name: /^Reggaeton|^Electronic/ })
      .last()
      .tap();
    const client = await page.context().newCDPSession(page);
    const keepFree = (insets: Record<'top' | 'right' | 'bottom' | 'left', number>) =>
      client.send('Emulation.setSafeAreaInsetsOverride', { insets });
    const eachIPhone = async () => {
      await keepFree({ top: 59, right: 0, bottom: 34, left: 0 });
      await atEach(page, '375x812 390x844 393x852 440x956', () => expectBoardToFit(page));
      // The app, and Safari with its own bars.
      await keepFree({ top: 0, right: 59, bottom: 21, left: 59 });
      await atEach(page, '812x375 844x390 852x393 874x402 932x430 812x325 844x340 852x343', () =>
        expectBoardToFit(page),
      );
    };
    await eachIPhone();
    await play(page);
    await advance(page, 4.6);
    await eachIPhone();
  });

test('in the sheet of a low window the plug of a genre stays on its pad', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 720 });
  await open(page, 'mac&library=live&locked=house,dembow');
  await play(page);
  await button(page, 'Genres: House and Dembow').click();
  await expect(sheet(page)).toBeVisible();
  for (const [width, height] of [
    [1280, 720],
    [1000, 720],
    [844, 390],
    [667, 331],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(genres(page).getByRole('button', { pressed: true })).toHaveCount(2);
    expect(await page.evaluate(CUT_GENRES), `${width}x${height}`).toEqual([]);
  }
});

test('in low windows the pads stay as high as a thumb, and nothing lies on them', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await playLive(page);
  await advance(page, 4.6);
  const hint = page.getByText('Tap a part to take it out or bring it in.');
  const phones = '844x340 812x325 667x331 568x320 693x300';
  const windows =
    '900x700 960x700 1000x700 1280x700 1440x705 900x720 960x750 900x760 900x799 900x800';
  await atEach(page, `${phones} ${windows}`, async ({ height }) => {
    await expectBoardToFit(page);
    // Only there is no line left for it.
    await expect(hint).toBeVisible({ visible: height > 300 });
  });
});

test('beside the genres a phone keeps the effect pad, and the first hint lies on none of its words', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await playLive(page);
  await advance(page, 4.6);
  const hint = page.getByText('Tap a part to take it out or bring it in.');
  const effect = page.getByRole('slider');
  const phones = '344x772 344x780 360x740 360x760 360x780 375x812 390x760 390x769 390x770 390x844';
  await atEach(page, phones, async ({ width }) => {
    await expectBoardToFit(page);
    await expect(hint).toBeVisible();
    await expect(effect).toBeVisible();
    expect((await effect.boundingBox())!.height).toBeGreaterThanOrEqual(100);
    // There is room for both, but not on the narrowest.
    await expect(effect.getByText('Thin')).toBeVisible({ visible: width >= 360 });
  });
  await part(page, 'Kick').tap();
  await expect(hint).toBeHidden();
  await atEach(page, phones, async () => {
    await expectBoardToFit(page);
    await expect(effect.getByText('Thin')).toBeVisible();
  });
});
