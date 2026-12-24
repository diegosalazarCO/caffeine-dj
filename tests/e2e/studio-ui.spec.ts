// The owner's own songs, on the Mac and on the phone, in a real browser. The Mac is played by
// src/ui/testing/fake-studio.ts.
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { StudioStatus, SyncRequest } from '../../src/core/bridge-api.ts';
import { SECTION } from '../../src/core/wish.ts';
import {
  address,
  advance,
  button,
  calls,
  drawAnyway,
  fingers,
  LAYOUT_PROBLEMS,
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

test('at its public address it is the demo, and nobody asks for a Mac', async ({
  page,
  baseURL,
}) => {
  const PUBLIC = 'https://diegosalazarco.github.io';
  const asked: string[] = [];
  await page.route(`${PUBLIC}/**`, async (route) => {
    const url = route.request().url();
    asked.push(url);
    await route.fulfill({ response: await route.fetch({ url: url.replace(PUBLIC, baseURL!) }) });
  });
  await page.goto(`${PUBLIC}/caffeine-dj/`);
  await expect(page.getByText(/^First up: /)).toBeVisible();
  expect(asked.filter((url) => url.includes('/api/'))).toEqual([]);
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
  for (const name of ['One leg', 'Auto']) {
    await choice.getByText(name).tap();
    await expect(choice.getByRole('radio', { name })).toBeChecked();
  }
});

/** The contrast between the letters and what is behind them, as WCAG defines it, for every pad. */
const CONTRASTS = `[...document.querySelectorAll('[aria-label="Moods"] button, [aria-label="Mixes"] button')].map((pad) => {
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
