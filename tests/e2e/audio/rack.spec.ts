import { bandEdgeHz } from '../../../src/core/dsp/bands.ts';
import { gainToDb, powerToDb } from '../../../src/core/lib/decibels.ts';
import { expect, RATE, report, steady, test, track, type Lab } from './lab.ts';
import { attackIn, difference, largestJump, peakOf, rms } from './measure.ts';

test.describe.configure({ timeout: 120_000 });

const LIMITER_S = 0.005;
const BEAT_S = 60 / 124;
// Without hats, whose noise is one long row of jumps.
const MUSIC = track('124', steady(124, 4), { hats: false }).music;
const seconds = (samples: Float32Array, from: number, to: number) =>
  samples.subarray(Math.round(from * RATE), Math.round(to * RATE));

test('the isolator is flat when open, and closes the bass', async ({ page, lab: _ }, info) => {
  const gains: Record<number, { open: number; noBass: number }> = {};
  for (const toneHz of [30, 60, 250, 700, 2500, 8000]) {
    const levelDb = async (low: number) => {
      const [heard] = await page.evaluate(([s, b]) => globalThis.harness.isolator(s, b), [
        { toneHz, durationS: 1 },
        { low, mid: 1, high: 1 },
      ] as const);
      return gainToDb(rms(heard!.subarray(RATE / 2)) / (0.5 * Math.SQRT1_2));
    };
    gains[toneHz] = { open: await levelDb(1), noBass: await levelDb(0) };
  }
  report(info, gains);
  for (const { open } of Object.values(gains)) expect(Math.abs(open)).toBeLessThan(0.01);
  expect(gains[30]!.noBass).toBeLessThan(-70);
  expect(gains[60]!.noBass).toBeLessThan(-45);
  expect(Math.abs(gains[8000]!.noBass)).toBeLessThan(0.01);
});

test('holds a mix that is far too loud at -1 dBFS, and leaves a normal one alone', async ({
  lab,
}, info) => {
  const normal = await lab.rack({ source: MUSIC, durationS: 5 });
  const loud = await lab.rack({ source: MUSIC, gain: 3, durationS: 5 });
  const [source] = await lab.samplesOf(MUSIC);
  const loudPeakDb = gainToDb(peakOf(loud));
  // The two high-passes at rest shift the phase, so the peaks move a little and the level does not.
  const changeDb = gainToDb(rms(normal[0]!) / rms(source!.subarray(0, 5 * RATE)));
  report(info, { loudPeakDb, changeDb });
  expect(loudPeakDb).toBeLessThanOrEqual(-1);
  expect(loudPeakDb).toBeGreaterThan(-1.1);
  expect(Math.abs(changeDb)).toBeLessThan(0.1);
});

test.describe('the pad', () => {
  /** Holds the pad from 0.2 s on and says how loud a tone still is, in dB. */
  const levelDb = async (lab: Lab, toneHz: number, x: number, y: number) => {
    const [heard] = await lab.rack({
      source: { toneHz, durationS: 1 },
      durationS: 1,
      pad: { x, y, atS: 0.2, releaseAtS: 0.95, neutralAtS: 1 },
    });
    return gainToDb(rms(seconds(heard!, 0.5, 0.9)) / (0.5 * Math.SQRT1_2));
  };

  test('leaves the music alone in the middle', async ({ lab }, info) => {
    const levels: Record<number, number> = {};
    for (const toneHz of [30, 60, 1000, 15_000]) levels[toneHz] = await levelDb(lab, toneHz, 0, 0);
    report(info, levels);
    for (const level of Object.values(levels)) expect(Math.abs(level)).toBeLessThan(0.15);

    // The first 8 % around it are the middle too, to the last bit.
    const still = await lab.rack({ source: MUSIC, durationS: 5 });
    const resting = await lab.rack({
      source: MUSIC,
      durationS: 5,
      beats: [[BEAT_S, 0]],
      pad: { x: -0.07, y: 0.08, atS: 1, releaseAtS: 3, neutralAtS: 3.1 },
    });
    expect(peakOf([difference(resting[0]!, still[0]!)])).toBe(0);
  });

  test('muffles to the left and thins out to the right', async ({ lab }, info) => {
    const levels = {
      leftBass: await levelDb(lab, 60, -1, 0),
      leftHighs: await levelDb(lab, 4000, -1, 0),
      halfLeftHighs: await levelDb(lab, 4000, -0.5, 0),
      rightBass: await levelDb(lab, 60, 1, 0),
      rightHighs: await levelDb(lab, 8000, 1, 0),
    };
    report(info, levels);
    expect(Math.abs(levels.leftBass)).toBeLessThan(1);
    expect(levels.leftHighs).toBeLessThan(-40);
    expect(levels.halfLeftHighs).toBeGreaterThan(-15);
    expect(levels.rightBass).toBeLessThan(-50);
    expect(Math.abs(levels.rightHighs)).toBeLessThan(2);
  });

  test('echoes above, one beat at a time, and is quiet again when it should be', async ({
    lab,
  }, info) => {
    // One kick a bar leaves room to hear its repeats.
    const source = track('sparse', steady(124, 4), { onlyKickEvery: 4 }).music;
    const releaseAtS = 5.3;
    const neutralAtS = 5.42;
    const [heard] = await lab.rack({
      source,
      durationS: 7.8,
      // First the end of a mix that is given up before it comes.
      beats: [
        [0.3, 2],
        [BEAT_S, 0],
      ],
      pad: { x: 0, y: 1, atS: 0.5, releaseAtS, neutralAtS },
    });
    /** The strongest attack around a beat, and how late it is. */
    const attack = (beat: number) => {
      const dueS = 0.1 + LIMITER_S + beat * BEAT_S;
      const { peak, atS } = attackIn(heard!, dueS - 0.03, dueS + 0.03);
      return { peak, lateMs: (atS - dueS) * 1000 };
    };
    const kick = attack(4);
    const repeats = [5, 6, 7].map(attack);
    const alone = peakOf([seconds(heard!, neutralAtS + 0.05, neutralAtS + 0.4)]);
    report(info, { kick, repeats, alone });
    for (const [i, { peak, lateMs }] of repeats.entries()) {
      expect(gainToDb(peak / kick.peak)).toBeGreaterThan(-6 - 6 * (i + 1));
      expect(gainToDb(peak / kick.peak)).toBeLessThan(0);
      expect(Math.abs(lateMs - kick.lateMs)).toBeLessThan(1);
    }
    // The kick on beat 8 would go on repeating until 7 s.
    expect(alone).toBeLessThan(0.001);
  });

  test('swirls below', async ({ lab }, info) => {
    // The comb of the flanger moves, so the level of a steady note goes up and down.
    const [heard] = await lab.rack({
      source: { toneHz: 1000, durationS: 4 },
      durationS: 4,
      pad: { x: 0, y: -1, atS: 0.1, releaseAtS: 3.9, neutralAtS: 4 },
    });
    const levels = Array.from({ length: 60 }, (_, i) =>
      gainToDb(rms(seconds(heard!, 0.5 + i * 0.05, 0.55 + i * 0.05))),
    );
    const swing = Math.max(...levels) - Math.min(...levels);
    report(info, { swing });
    expect(swing).toBeGreaterThan(6);
  });

  for (const [name, x, y] of [
    ['left', -0.9, 0],
    ['right', 0.8, 0],
    ['below', 0, -1],
    ['above', 0, 1],
    ['into a corner', -0.7, 0.9],
  ] as const)
    test(`does not click when it is let go from ${name}`, async ({ lab }, info) => {
      const [untouched] = await lab.rack({ source: MUSIC, durationS: 5 });
      // How loud a click is depends on where in the beat it falls, so one moment proves nothing.
      for (const [releaseAtS, neutralAtS] of [
        [3.15, 3.25],
        [3.35, 3.48],
        [3.4, 3.62],
      ] as const) {
        const pad = { x, y, atS: 1, releaseAtS, neutralAtS };
        const [played] = await lab.rack({ source: MUSIC, durationS: 5, beats: [[BEAT_S, 0]], pad });
        const effect = difference(played!, untouched!);
        const jump = largestJump(seconds(effect, neutralAtS - 0.02, 5));
        const leftOver = peakOf([seconds(effect, neutralAtS + 0.1, 5)]);
        report(info, { releaseAtS, jump, musicJump: largestJump(untouched!), leftOver });
        expect(rms(seconds(effect, 2, 3))).toBeGreaterThan(0.01);
        expect(jump).toBeLessThan(0.01);
        expect(leftOver).toBeLessThan(0.02);
      }
    });
});

test('the interface hears each deck for itself, and the pad, Build and our band on both', async ({
  page,
  lab: _,
}, info) => {
  const hear = async (held: { x: number; y: number } | 'build' | 'band') => {
    const { A, B } = await page.evaluate(
      (what) => globalThis.harness.ears({ A: 60, B: 4000 }, what),
      held,
    );
    const loudest = (powers: number[]) => {
      const band = powers.indexOf(Math.max(...powers));
      return { hz: bandEdgeHz(band), db: powerToDb(powers[band]!) };
    };
    return { A: loudest(A), B: loudest(B) };
  };
  const [open, muffled] = [await hear({ x: 0, y: 0 }), await hear({ x: -1, y: 0 })];
  const repeated = await hear('build');
  const band = await hear('band');
  report(info, { open, muffled, repeated, band });
  // So deep down the bands are narrower than what the browser can tell apart.
  expect(open.A.hz).toBeGreaterThan(50);
  expect(open.A.hz).toBeLessThan(65);
  expect(open.B.hz).toBeGreaterThan(3300);
  expect(open.B.hz).toBeLessThan(4001);
  // Both tones play with a quarter of the highest amplitude.
  expect(open.B.db).toBeCloseTo(gainToDb(0.25), 1);
  expect(Math.abs(muffled.A.db - open.A.db)).toBeLessThan(1);
  expect(muffled.B.db - open.B.db).toBeLessThan(-20);
  // Both decks are silent, and what moves with either of them moves with the band.
  for (const heard of [band.A, band.B]) {
    expect(heard.hz).toBeGreaterThan(800);
    expect(heard.hz).toBeLessThan(1001);
    expect(heard.db).toBeCloseTo(gainToDb(0.25), 1);
  }
  // The decks are nearly silent at that moment, and what everybody hears is the roll.
  expect(Math.abs(repeated.B.db - open.B.db)).toBeLessThan(1);
});

test('the sounds of our own band are made without holding up a slow phone', async ({
  page,
  lab: _,
}, info) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const { longestMs, tookMs } = await page.evaluate(() =>
    globalThis.harness.prepareBand(['rock', 'house'], false),
  );
  report(info, { longestMs, tookMs });
  // At once they take well over a second at this speed.
  expect(longestMs).toBeLessThan(100);
  expect(tookMs).toBeLessThan(30_000);
});
