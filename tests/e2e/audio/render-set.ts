// Renders the beginning of a set to a WAV file, exactly as the app would play it, faster than real time.
//
//   npm run render-set -- /tmp/demo.wav --minutes 6 --preset sweep
//
// It plays public/demo-manifest.json. `--folder` names another folder with a demo-manifest.json.
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { listen } from '../../../scripts/listen.ts';
import { decodeWav } from '../../../shared/wav.ts';
import { DEMO_OPTIONS } from '../../../src/app/demo.ts';
import { gainToDb } from '../../../src/core/lib/decibels.ts';
import type { Preset } from '../../../src/core/style.ts';
import { peakOf } from './measure.ts';
import { openHarness } from './open-harness.ts';

const PRESETS: readonly Preset[] = ['auto', 'blend', 'relay', 'echo', 'sweep', 'glitch'];

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    minutes: { type: 'string', default: '6' },
    preset: { type: 'string', default: 'auto' },
    /** Another one gives another set on `auto`. */
    seed: { type: 'string', default: String(DEMO_OPTIONS.seed) },
    folder: { type: 'string', default: 'public' },
  },
});
const [out] = positionals;
const preset = PRESETS.find((name) => name === values.preset);
if (!out || !preset)
  throw new Error(
    `Use: npm run render-set -- out.wav [--minutes 6] [--seed 1] [--preset ${PRESETS.join('|')}]`,
  );

const { page, save, close } = await openHarness(values.folder, 'public');
try {
  const options = {
    ...{ ...DEMO_OPTIONS, preset, seed: Number(values.seed) },
    minutes: Number(values.minutes),
  };
  const report = await save(out, () =>
    page.evaluate((o) => globalThis.harness.manifest('set.wav', 'demo-manifest.json', o), options),
  );

  for (const { startS, endS, style, from, to, rate } of report.mixes)
    console.log(
      `${clock(startS)} to ${clock(endS)}  ${style}  ${from} > ${to}  at ${rate.toFixed(3)}`,
    );
  console.log(`Recordings of the band: ${report.kits.join(', ') || 'none'}`);
  for (const [id, why] of Object.entries(report.problems)) console.log(`Skipped ${id}: ${why}`);
  const samplePeakDb = gainToDb(peakOf(decodeWav(await readFile(out))));
  console.log(JSON.stringify({ samplePeakDb, renderS: report.renderS, ...listen(out) }, null, 2));
} finally {
  await close();
}

function clock(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${(seconds - 60 * minutes).toFixed(1).padStart(4, '0')}`;
}
