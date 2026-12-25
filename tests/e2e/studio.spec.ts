// The whole studio in one go: the real bridge and real files, the built site and real sound.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { FakeMac, type RunningCommand } from '../../local-bridge/testing/fake-mac.ts';
import { decodeMono, ffmpeg } from '../../shared/ffmpeg.ts';
import { encodeWav } from '../../shared/wav.ts';
import { ANALYSIS_RATE } from '../../src/core/analysis.ts';
import { renderSong, steadyBeats, STYLES } from '../../src/core/analysis/fake-songs.ts';
import { SECTION } from '../../src/core/wish.ts';
import { drawAnyway, TAP_SOUND } from './stage.ts';

/** Title, artist, style and tempo. All of them can be mixed with each other. */
const SONGS = [
  ['First Cup', 'The Kettles', 'house', 124],
  ['Second Cup', 'Marta Quill', 'techno', 125],
  ['Night Bus', 'Kelvin Row', 'house', 123],
  ['Copper Moon', 'The Night Porters', 'techno', 124],
] as const;

let mac: FakeMac;
let bridge: RunningCommand;
let studio: string;

function putSong(crate: string, [title, artist, style, bpm]: (typeof SONGS)[number], id: string) {
  const bars = 48;
  const samples = renderSong({
    style: STYLES[style],
    beatsS: steadyBeats(bpm, bars),
    sections: [{ bars, drums: true, bass: true, chords: true }],
    ...{ tonic: 9, minor: true },
  });
  const dir = path.join(mac.library, crate);
  mkdirSync(dir, { recursive: true });
  const wav = path.join(mac.root, `${id}.wav`);
  writeFileSync(wav, encodeWav([samples], ANALYSIS_RATE));
  const tags = ['-metadata', `title=${title}`, '-metadata', `artist=${artist}`];
  const opus = ['-ac', '2', '-ar', '48000', '-c:a', 'libopus', '-b:a', '96k'];
  ffmpeg(['-i', wav, ...tags, ...opus, '-y', path.join(dir, `${title} [${id}].webm`)]);
}

test.beforeAll(async () => {
  mac = new FakeMac();
  SONGS.forEach((song, i) =>
    putSong(i < 2 ? 'Kitchen' : `${SECTION.prefix}Bus`, song, `song-${i}`),
  );
  studio = `http://localhost:${mac.port}`;
  bridge = mac.start('server.ts');
  await expect(async () => expect((await fetch(studio)).ok).toBe(true)).toPass({ timeout: 10_000 });
});
test.afterAll(async () => {
  bridge.kill('SIGTERM');
  await bridge.finished;
  mac.destroy();
});

test("plays the owner's songs, and mixes them without a gap", async ({ page }) => {
  test.setTimeout(120_000);
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
  await page.addInitScript(TAP_SOUND);
  const peak = () => page.evaluate('peak()') as Promise<number>;

  await page.goto(studio);
  await expect(page.getByRole('group', { name: 'Moods' })).toBeVisible();
  // The Mac listens through the songs while the page is open, and the page hears about it.
  await expect(page.getByText(/Still listening/)).toBeHidden({ timeout: 40_000 });

  const tiles = page.getByRole('group', { name: 'Moods' }).getByRole('button');
  await expect(tiles.filter({ hasText: /\d/ })).not.toHaveCount(0);

  const start = page.getByRole('button', { name: /Start Set/ });
  await expect(start).toContainText('4 songs');
  await start.click();
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await expect.poll(peak).toBeGreaterThan(0.1);

  const [live, next] = [0, 1].map((i) =>
    page.getByRole('region', { name: 'Now and next' }).getByRole('heading').nth(i),
  );
  const [first, second] = [await live!.innerText(), await next!.innerText()];
  expect(first).not.toBe(second);
  await page.getByRole('button', { name: 'Mix Next' }).click();
  // Each look hears the last 0.7 s, so none may be silent on the way over. The beat is tested in audio/.
  const peaks: number[] = [];
  await expect(async () => {
    peaks.push(await peak());
    expect(await live!.innerText()).toBe(second);
  }).toPass({ timeout: 70_000, intervals: [250] });
  expect(Math.min(...peaks)).toBeGreaterThan(0.05);
  expect(problems).toEqual([]);
});

test('lets another device hear what this page plays', async ({ page }) => {
  await page.goto(studio);
  await page.getByRole('button', { name: /Start Set/ }).click();
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await page.getByRole('button', { name: /^(Moods|Songs)$/ }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByText('Settings', { exact: true }).click();
  await sheet.getByRole('button', { name: 'Broadcast' }).click();
  const link = await sheet.getByText(/^http:/).innerText();

  const live = (await fetch(`${link}.mp3`)).body!.getReader();
  const heard: Uint8Array[] = [];
  // Six seconds, at 24 KB each.
  for (let bytes = 0; bytes < 144_000; bytes += heard.at(-1)!.length)
    heard.push((await live.read()).value!);
  const file = test.info().outputPath('heard.mp3');
  writeFileSync(file, Buffer.concat(heard));
  const samples = decodeMono(file, 8000);
  const loudest = (fromS: number) =>
    samples.slice(fromS * 8000, (fromS + 1) * 8000).reduce((a, b) => Math.max(a, Math.abs(b)), 0);
  for (const second of [2, 3, 4]) expect(loudest(second)).toBeGreaterThan(0.1);

  await sheet.getByRole('button', { name: 'Stop' }).click();
  await expect(sheet.getByRole('button', { name: 'Broadcast' })).toBeVisible();
  await expect(fetch(link)).rejects.toThrow();
});

test('remembers the figure behind the player when the page is opened again', async ({ page }) => {
  await drawAnyway(page);
  const chooseFrom = async () => {
    await page.goto(studio);
    await page.getByRole('button', { name: /Start Set/ }).click();
    await page.getByRole('button', { name: /^(Moods|Songs)$/ }).click();
    await page.getByRole('dialog').getByText('Settings', { exact: true }).click();
    return page.getByRole('group', { name: 'Figure' });
  };
  const first = await chooseFrom();
  await expect(first.getByRole('radio', { name: 'Auto' })).toBeChecked();
  await first.getByText('Crossed legs').click();
  await expect((await chooseFrom()).getByRole('radio', { name: 'Crossed legs' })).toBeChecked();
});

test('plays only the section after one tap, also when the page is opened again', async ({
  page,
}) => {
  const latina = page.getByRole('button', { name: SECTION.label });
  const places = () =>
    page
      .getByRole('group', { name: 'Moods' })
      .getByRole('button')
      .evaluateAll((all) => all.map((one) => JSON.stringify(one.getBoundingClientRect())));
  const start = page.getByRole('button', { name: /Start Set/ });
  await page.goto(studio);
  await expect(start).toContainText('4 songs');
  await latina.click();
  await expect(start).toContainText('2 songs');

  // The songs take a while, and until then no tile moves under the finger.
  let send = () => {};
  const sent = new Promise<void>((resolve) => (send = resolve));
  await page.route('**/api/crates', (route) => sent.then(() => route.continue()));
  await page.reload();
  await expect(start).toContainText('Looking for your songs');
  await expect(latina).toHaveAttribute('aria-pressed', 'true');
  const before = await places();
  send();
  await expect(start).toContainText('2 songs');
  expect(await places()).toEqual(before);
  await expect(latina).toHaveAttribute('aria-pressed', 'true');
  await start.click();
  const names = page.getByRole('region', { name: 'Now and next' }).getByRole('heading');
  await expect(names).toHaveText([/Night Bus|Copper Moon/, /Night Bus|Copper Moon/]);

  await page.reload();
  await latina.click();
  await expect(start).toContainText('4 songs');
});
