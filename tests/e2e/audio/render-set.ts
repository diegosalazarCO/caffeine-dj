// Renders the beginning of a set to a WAV file, exactly as the app would play it, faster than real time.
//
//   npm run render-set -- /tmp/demo.wav --minutes 6 --preset sweep
//   npm run render-set -- /tmp/demo.wav --band
//
// It plays public/demo-manifest.json. `--folder` names another folder with a demo-manifest.json.
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { listen } from '../../../scripts/listen.ts';
import { decodeWav } from '../../../shared/wav.ts';
import { DEMO_OPTIONS } from '../../../src/app/demo.ts';
import { gainToDb } from '../../../src/core/lib/decibels.ts';
import type { Preset } from '../../../src/core/transition.ts';
import { peakOf } from './measure.ts';

const PRESETS: readonly Preset[] = ['blend', 'sweep', 'glitch'];

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    minutes: { type: 'string', default: '6' },
    preset: { type: 'string', default: 'blend' },
    /** Our own band leads from one genre to another. */
    band: { type: 'boolean', default: false },
    folder: { type: 'string', default: 'public' },
    port: { type: 'string', default: '4180' },
  },
});
const [out] = positionals;
const preset = PRESETS.find((name) => name === values.preset);
if (!out || !preset)
  throw new Error(
    'Use: npm run render-set -- out.wav [--minutes 6] [--preset blend|sweep|glitch] [--band]',
  );

const address = `http://127.0.0.1:${values.port}/caffeine-dj`;
const server = spawn(
  process.execPath,
  ['tests/e2e/serve-subpath.ts', values.port, 'tests/e2e/dist', values.folder],
  { stdio: 'inherit' },
);
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  page.on('pageerror', (error) => console.error(error.message));
  await waitForServer(`${address}/harness.html`);
  await page.goto(`${address}/harness.html`);
  await page.waitForFunction(() => 'harness' in globalThis);
  const options = {
    ...DEMO_OPTIONS,
    preset,
    hasBand: values.band,
    minutes: Number(values.minutes),
  };
  const [arrival, report] = await Promise.all([
    page.waitForEvent('download', { timeout: 0 }),
    page.evaluate((o) => globalThis.harness.manifest('set.wav', 'demo-manifest.json', o), options),
  ]);
  await arrival.saveAs(out);

  for (const { startS, endS, style, from, to, rate } of report.mixes)
    console.log(
      `${clock(startS)} to ${clock(endS)}  ${style}  ${from} > ${to}  at ${rate.toFixed(3)}`,
    );
  for (const [id, why] of Object.entries(report.problems)) console.log(`Skipped ${id}: ${why}`);
  const samplePeakDb = gainToDb(peakOf(decodeWav(await readFile(out))));
  console.log(JSON.stringify({ samplePeakDb, renderS: report.renderS, ...listen(out) }, null, 2));
} finally {
  await browser.close();
  server.kill();
}

async function waitForServer(url: string): Promise<void> {
  for (let tries = 0; tries < 50; tries++) {
    if (
      await fetch(url)
        .then(({ ok }) => ok)
        .catch(() => false)
    )
      return;
    await wait(100);
  }
  throw new Error('The harness is not built. Run npm run build:harness first.');
}

function clock(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${(seconds - 60 * minutes).toFixed(1).padStart(4, '0')}`;
}
