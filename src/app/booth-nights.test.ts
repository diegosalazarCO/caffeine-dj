// Nights in which everything happens at once: files that come late, a Mac that goes away, pauses, taps, changes of DJ, and
// a clock that is looked at ten times a second or only once. Whatever happens, the music goes on.
import { describe, expect, it } from 'vitest';
import { PAD_LAYERS, PARTS, STYLES } from '../core/jam/loops.ts';
import { MOST_DECODED_BYTES } from '../core/jam/ports.ts';
import { seededRandom } from '../core/lib/random.ts';
import { fakeStudio, listenTo } from './fake-studio.ts';

const MINUTES = 12;
const MOST_FILE_BYTES = 48e6;

/** Something new happens every few seconds. */
async function night(seed: number, { changesDj }: { readonly changesDj: boolean }) {
  const random = seededRandom(seed);
  const pick = <T>(options: readonly T[]): T => options[Math.floor(random() * options.length)]!;
  const studio = await fakeStudio({ seed, isSlow: true });
  const { booth, loops, mixer } = studio;
  // Larger than the real ones, so that they do not all fit.
  loops.fileBytes = 200_000;
  loops.isSlow = false;
  loops.deliver();
  await studio.start();
  await studio.until(() => Object.keys(studio.heard().loops).length > 0);

  const { found, look } = listenTo(studio);
  let endS = MINUTES * 60;
  let isAwake = true;
  let remixes = true;
  const happenings: Readonly<Record<string, () => unknown>> = {
    toggle: () => booth.toggle(pick(PAD_LAYERS)),
    lock: () => booth.lock(pick(STYLES)),
    browse: async () => {
      for (; random() < 0.7; await studio.wait(0.2, look)) booth.browse(random() < 0.7 ? 1 : -1);
    },
    swap: () => booth.swap(pick(PARTS)),
    put: () => {
      const loops = studio.shown.view.jam?.hand.flatMap((row) => row.loops) ?? [];
      if (loops.length) booth.put(pick(loops).sound);
    },
    guest: () => booth.guest(),
    drop: () => booth.drop(),
    next: () => booth.mixNext(),
    build: () => booth.holdBuild(random() < 0.5),
    pad: () => booth.releasePad(),
    slow: () => {
      loops.isSlow = random() < 0.5;
      loops.deliver();
    },
    mac: async () => {
      studio.setAwake((isAwake = !isAwake));
      if (!isAwake) booth.lose();
      loops.deliver();
      // The loops can go on without it, but songs run out.
      if (!changesDj || isAwake) return;
      await studio.wait(random() * 30, look);
      studio.setAwake((isAwake = true));
      await booth.refresh();
    },
    refresh: () => void booth.refresh(),
    pause: async () => {
      await booth.setPaused(true);
      await studio.wait(random() * 3);
      await booth.setPaused(false);
    },
    ...(!changesDj && {
      // The band plays on, but nobody looks at the clock.
      sleep: () => {
        const sleptS = random() ** 2 * 3600;
        mixer.timeS += sleptS;
        endS += sleptS;
        mixer.alarms.ring();
      },
    }),
    ...(changesDj && {
      dj: () => studio.choose((remixes = !remixes)),
      djTwice: async () => {
        await studio.choose(!remixes);
        await studio.wait(random() * 1.5, look);
        await studio.choose(remixes);
      },
    }),
  };

  while (mixer.timeS < endS) {
    await happenings[pick(Object.keys(happenings))]!();
    await studio.wait(random() ** 2 * 20, look, 0.1 + Math.floor(random() * 10) * 0.1);
  }
  return found;
}

describe('a night in which everything happens', () => {
  it.each([1, 2, 3, 4, 5, 6])('is never silent with the live Remixer (%i)', async (seed) => {
    const found = await night(seed, { changesDj: false });
    expect(found.silences).toEqual([]);
    expect(found.bytes).toBeLessThanOrEqual(MOST_DECODED_BYTES);
    expect(found.fileBytes).toBeLessThanOrEqual(MOST_FILE_BYTES);
    expect(found.inMemory).toBe(1);
  });

  it.each([11, 12, 13, 14, 15, 16])('is never silent with both DJs (%i)', async (seed) => {
    const found = await night(seed, { changesDj: true });
    expect(found.silences).toEqual([]);
    expect(found.bytes).toBeLessThanOrEqual(MOST_DECODED_BYTES);
    expect(found.inMemory).toBeLessThanOrEqual(2);
    expect(found.takeovers).toBeGreaterThan(0);
    expect(found.fileBytes).toBeLessThanOrEqual(MOST_FILE_BYTES);
  });
});
