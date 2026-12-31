// Loops for tests with real sound: each is a hum that is as long as the player wants it.
import path from 'node:path';
import { ffmpeg } from '../../shared/ffmpeg.ts';
import {
  beatsOf,
  ROOMS,
  SAMPLE_RATE,
  type PackFile,
  type PadLayer,
} from '../../src/core/jam/loops.ts';
import { expect, type Page } from '@playwright/test';

type Sound = PackFile['loops' | 'effects'][number];

/** In Hz. The others hum at 220. */
const HUMS: Partial<Record<PadLayer, number>> = {
  ...{ kick: 110, snare: 330, hats: 990, perc: 660, bass: 82 },
};

/** Makes the files in this folder. Sounds of one kind and length share theirs. */
export function hums(folder: string): (sound: Sound) => string {
  const made = new Set<string>();
  return (sound) => {
    const [room, beats, hz] =
      'style' in sound
        ? [sound.room, beatsOf(sound.layer), HUMS[sound.layer] ?? 220]
        : [sound.room, sound.beats, 660];
    const seconds =
      (sound.lead + beats * ROOMS[room].beatFrames + sound.tail) / SAMPLE_RATE + 1 / SAMPLE_RATE;
    const file = path.join(folder, `${room}-${beats}-${hz}-${sound.channels}.webm`);
    if (!made.has(file)) {
      const hum = `sine=f=${hz}:r=${SAMPLE_RATE}:d=${seconds},volume=0.6`;
      const opus = ['-ac', String(sound.channels), '-c:a', 'libopus', '-b:a', '64k'];
      ffmpeg(['-f', 'lavfi', '-i', hum, ...opus, '-y', file]);
      made.add(file);
    }
    return file;
  };
}

/** On a page with `TAP_SOUND`. */
export const peak = (page: Page) => page.evaluate('peak()') as Promise<number>;

/** Listens until this is so, and says how loud the quietest moment was. Each look hears the last 0.7 s. */
export async function listenUntil(page: Page, isSo: () => Promise<void>, timeout: number) {
  const peaks: number[] = [];
  await expect(async () => {
    peaks.push(await peak(page));
    await isSo();
  }).toPass({ timeout, intervals: [250] });
  return Math.min(...peaks);
}

export const chooseDj = (page: Page, name: 'Selector' | 'Remixer') =>
  page.getByRole('group', { name: 'DJ' }).getByText(name, { exact: true }).click();
export const live = (page: Page) =>
  page.getByRole('region', { name: 'Now and next' }).getByRole('heading').first();
