// The same mixer in real time, started by a real click.
import type { Page } from '@playwright/test';
import { listen } from '../../../scripts/listen.ts';
import { gainToDb } from '../../../src/core/lib/decibels.ts';
import type { LiveOptions } from './live.ts';
import { expect, keep, RATE, report, steady, test, track } from './lab.ts';
import { kickErrorsMs, kicksOf, meanAndWorst, peakOf, treblePeaks, turnsOf } from './measure.ts';
import { perform } from './tracks.ts';

test.describe.configure({ timeout: 120_000 });

/** The limiter looks 5 ms ahead, and the filters of a strip hold a kick back by 3 ms. */
const CHAIN_S = 0.0081;
const TRACKS = [
  track('124', steady(124), { hats: false }),
  track('128', steady(128), { hats: false }),
];
const DRONE = [track('124', steady(124), { droneHz: 220 }), TRACKS[1]!];

async function play(page: Page, options: LiveOptions) {
  const set = page.evaluate((o) => globalThis.harness.live(o), options);
  await expect(page.locator('body')).toHaveAttribute('data-ready', '');
  await page.locator('body').click();
  return set;
}

test('starts with a click and mixes in real time', async ({ page, lab: _ }, info) => {
  const { channels, commands, startedMs, zeroS } = await play(page, {
    ...{ tracks: TRACKS, maxSoloBars: 32, preset: 'sweep', mixNextAtS: 3, durationS: 28 },
  });
  const file = await keep(info, 'live', channels);
  const heard = listen(file, { from: 0.6 });
  const samplePeakDb = gainToDb(peakOf(channels));

  // Until the mix starts, only the first track plays, and after it only the second.
  const analyses = TRACKS.map(({ analysis }) => analysis!);
  const mix = commands.flatMap((command) => (command.type === 'mix' ? [command.mix] : []))[0]!;
  const errors = turnsOf(commands, analyses, zeroS + 28).map((turn, i) => {
    const [fromS, toS] = i === 0 ? [0, mix.startS] : [mix.endS, Infinity];
    const kicks = kicksOf(turn, fromS, toS).map((kick) => ({
      ...kick,
      heardS: kick.heardS - zeroS + CHAIN_S,
    }));
    return meanAndWorst(kickErrorsMs(channels[0]!, perform(TRACKS[i]!.music, RATE)[0]!, kicks));
  });
  report(info, { startedMs, samplePeakDb, heard, errors, mixS: mix.startS - zeroS });
  expect(startedMs).toBeLessThan(5000);
  expect(samplePeakDb).toBeLessThanOrEqual(-1);
  expect(heard.silences).toEqual([]);
  for (const { mean, worst } of errors) {
    expect(Math.abs(worst)).toBeLessThan(5);
    expect(Math.abs(mean)).toBeLessThan(1);
  }
});

test('pauses and goes on without a click', async ({ page, lab: _ }, info) => {
  const { channels } = await play(page, {
    ...{ tracks: DRONE, maxSoloBars: 32, pauseAtS: 3, durationS: 6 },
  });
  await keep(info, 'pause', channels);
  const around = channels[0]!.subarray(2 * RATE, 6 * RATE);
  const click = Math.max(...treblePeaks(around));
  const levels = Array.from({ length: 800 }, (_, i) =>
    peakOf([around.subarray(i * 240, (i + 1) * 240)]),
  );
  const quietest = Math.min(...levels);
  const quietS = levels.filter((level) => level < 0.3).length * 0.005;
  report(info, { click, quietest, quietS });
  expect(quietest).toBeLessThan(0.01);
  expect(quietS).toBeLessThan(0.3);
  expect(click).toBeLessThan(3e-4);
});

test('replaces a deck that breaks, and goes on at the right place', async ({
  page,
  lab: _,
}, info) => {
  const { channels, commands, zeroS } = await play(page, {
    ...{ tracks: TRACKS, maxSoloBars: 32, breakAtS: 3, durationS: 9 },
  });
  const file = await keep(info, 'broken', channels);
  const { silences } = listen(file, { from: 0.6 });
  const [turn] = turnsOf(commands, [TRACKS[0]!.analysis!], zeroS + 9);
  const kicks = kicksOf(turn!, zeroS + 6).map((kick) => ({
    ...kick,
    heardS: kick.heardS - zeroS + CHAIN_S,
  }));
  const errors = meanAndWorst(
    kickErrorsMs(channels[0]!, perform(TRACKS[0]!.music, RATE)[0]!, kicks),
  );
  report(info, { silences, errors, kicks: kicks.length });
  // About 0.3 s here. Decoding a whole song again on a phone takes longer.
  expect(silences.length).toBe(1);
  expect(silences[0]!.endS - silences[0]!.startS).toBeLessThan(2);
  expect(Math.abs(errors.worst)).toBeLessThan(5);
});

test('waits for a phone that refuses to start, without giving up on the songs', async ({
  page,
  lab: _,
}, info) => {
  const { channels, startedMs } = await play(page, {
    // Longer than a deck may take to be built.
    ...{ tracks: TRACKS, maxSoloBars: 32, refusedForS: 11, durationS: 2 },
  });
  const samplePeakDb = gainToDb(peakOf(channels));
  report(info, { startedMs, samplePeakDb });
  expect(startedMs).toBeGreaterThan(11_000);
  expect(startedMs).toBeLessThan(16_000);
  expect(samplePeakDb).toBeGreaterThan(-12);
});
