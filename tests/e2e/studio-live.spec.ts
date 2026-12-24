// The live Remixer in one go: the real bridge with a pack in its library, the built site, the real DJ and real sound.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { FakeMac, type RunningCommand } from '../../local-bridge/testing/fake-mac.ts';
import { writePads } from '../../local-bridge/testing/fake-pads.ts';
import { ffmpeg } from '../../shared/ffmpeg.ts';
import { encodeWav } from '../../shared/wav.ts';
import { ANALYSIS_RATE } from '../../src/core/analysis.ts';
import { renderSong, steadyBeats, STYLES } from '../../src/core/analysis/fake-songs.ts';
import {
  beatsOf,
  ROOMS,
  SAMPLE_RATE,
  STYLE,
  type PackFile,
  type PadLayer,
} from '../../src/core/jam/loops.ts';
import { TAP_SOUND } from './stage.ts';

type Sound = PackFile['loops' | 'effects'][number];

// On a phone, where the choice of the DJ is in the sheet only.
test.use({ viewport: { width: 390, height: 844 } });

let mac: FakeMac;
let bridge: RunningCommand;
let studio: string;

/** In Hz. The others hum at 220. */
const HUMS: Partial<Record<PadLayer, number>> = {
  ...{ kick: 110, snare: 330, hats: 990, perc: 660, bass: 82 },
};

/** A hum that is as long as the sound has to be. Those of one kind and length share it. */
function humFor(sound: Sound): string {
  const [room, beats, hz] =
    'style' in sound
      ? [STYLE[sound.style].room, beatsOf(sound.layer), HUMS[sound.layer] ?? 220]
      : [sound.room, sound.beats, 660];
  const seconds =
    (sound.lead + beats * ROOMS[room].beatFrames + sound.tail) / SAMPLE_RATE + 1 / SAMPLE_RATE;
  const file = path.join(mac.root, `${room}-${beats}-${hz}-${sound.channels}.webm`);
  if (!made.has(file)) {
    const hum = `sine=f=${hz}:r=${SAMPLE_RATE}:d=${seconds},volume=0.6`;
    const opus = ['-ac', String(sound.channels), '-c:a', 'libopus', '-b:a', '64k'];
    ffmpeg(['-f', 'lavfi', '-i', hum, ...opus, '-y', file]);
    made.add(file);
  }
  return file;
}
const made = new Set<string>();

test.beforeAll(async () => {
  mac = new FakeMac();
  const dir = path.join(mac.library, 'Kitchen');
  mkdirSync(dir);
  for (const [i, title] of ['First Cup', 'Second Cup', 'Night Bus'].entries()) {
    const samples = renderSong({
      ...{ style: STYLES.house, beatsS: steadyBeats(123 + i, 48), tonic: 9, minor: true },
      sections: [{ bars: 48, drums: true, bass: true, chords: true }],
    });
    const wav = path.join(mac.root, `${i}.wav`);
    writeFileSync(wav, encodeWav([samples], ANALYSIS_RATE));
    const opus = ['-ac', '2', '-ar', '48000', '-c:a', 'libopus', '-b:a', '96k'];
    ffmpeg(['-i', wav, '-metadata', `title=${title}`, ...opus, '-y', path.join(dir, `${i}.webm`)]);
  }
  writePads(mac.library, { soundOf: humFor });
  studio = `http://localhost:${mac.port}`;
  bridge = mac.start('server.ts');
  await expect(async () => expect((await fetch(studio)).ok).toBe(true)).toPass({ timeout: 10_000 });
});
test.afterAll(async () => {
  bridge.kill('SIGTERM');
  await bridge.finished;
  mac.destroy();
});

const chooseDj = (page: Page, name: string) =>
  page.getByRole('group', { name: 'DJ' }).getByText(name, { exact: true }).click();
const genre = (page: Page, name: string) =>
  page
    .getByRole('group', { name: 'Genres' })
    .getByRole('button', { name: new RegExp(`^${name}($|,)`) });
const live = (page: Page) =>
  page.getByRole('region', { name: 'Now and next' }).getByRole('heading').first();

test('plays loops, goes where a tap says, and hands over to the songs and back', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
  await page.addInitScript(TAP_SOUND);
  const peak = () => page.evaluate('peak()') as Promise<number>;
  /** Listens until this is so. Each look hears the last 0.7 s. */
  const listenUntil = async (isSo: () => Promise<void>, timeout: number) => {
    const peaks: number[] = [];
    await expect(async () => {
      peaks.push(await peak());
      await isSo();
    }).toPass({ timeout, intervals: [250] });
    return Math.min(...peaks);
  };

  await page.goto(studio);
  await expect(page.getByText(/Still listening/)).toBeHidden({ timeout: 40_000 });
  await chooseDj(page, 'Remixer');
  await genre(page, 'Rock').click();
  await page.getByRole('button', { name: /Start Set/ }).click();
  await expect(live(page)).toHaveText('Rock');
  await expect.poll(peak).toBeGreaterThan(0.05);
  // The start page has genres as well, and fades out.
  await expect(page.getByRole('group', { name: 'Genres' })).toHaveCount(1);

  // Every tap on Loop moves what comes next by 32 bars, and the fifth one lets go.
  const card = page.getByRole('group', { name: /^Next/ });
  const loop = page.getByRole('button', { name: /^Loop/ });
  const barsLeft = async () => Number((await card.textContent())!.match(/in (\d+) bars?/)![1]);
  const planned = await barsLeft();
  for (const rounds of [1, 2, 3, 4]) {
    await loop.click();
    await expect(loop).toContainText(`×${rounds}`);
    // The music goes on meanwhile.
    expect(Math.abs((await barsLeft()) - planned - 32 * rounds)).toBeLessThan(5);
  }
  await loop.click();
  await expect(loop).toContainText('once more');
  expect(Math.abs((await barsLeft()) - planned)).toBeLessThan(5);

  // Of the other tempo, so it takes two bars more.
  await genre(page, 'Cumbia').click();
  await genre(page, 'Rock').click();
  await expect(page.getByText('Only Cumbia')).toBeVisible();
  await expect(card.getByRole('heading')).toHaveText('Cumbia');
  await card.getByRole('button', { name: 'Mix now' }).click();
  const isCumbia = () => expect(live(page)).toHaveText('Cumbia', { timeout: 100 });
  expect(await listenUntil(isCumbia, 40_000)).toBeGreaterThan(0.02);
  await expect(page.getByText('104.2 BPM')).toBeVisible();

  await page.getByRole('button', { name: /^More/ }).click();
  await chooseDj(page, 'Selector');
  const isSong = () => expect(live(page)).toHaveText(/Cup|Bus/, { timeout: 100 });
  expect(await listenUntil(isSong, 20_000)).toBeGreaterThan(0.02);
  // Not before it plays by itself and the memory of the loops is free.
  await page.waitForTimeout(4000);
  await chooseDj(page, 'Remixer');
  const isLoop = () => expect(live(page)).not.toHaveText(/Cup|Bus/, { timeout: 100 });
  await listenUntil(isLoop, 20_000);
  await expect.poll(peak).toBeGreaterThan(0.05);
  expect(problems).toEqual([]);

  // The next evening is another one, and the choice of the DJ and of the genres is still there.
  const nights = await page.evaluate(() => localStorage.getItem('caffeine-dj.nights'));
  expect(JSON.parse(nights!)[0].sounds.length).toBeGreaterThan(3);
  await page.reload();
  await expect(genre(page, 'Cumbia')).toHaveAttribute('aria-pressed', 'true');
});
