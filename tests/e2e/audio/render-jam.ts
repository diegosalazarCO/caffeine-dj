// Renders an evening of the live Remixer to a WAV file, exactly as the app would play it, faster than real time.
//
//   npm run render-jam -- ~/DJ-Crates/.pads-2 /tmp/evening.wav --minutes 10 --seed 1 --touches "60 lock house, 90 drop"
//
// Prints what was played, and measures each stretch of one tempo by itself. `--json` keeps the whole report. The WAV and
// the report hold music of the owner, so neither may lie inside the repository.
import { writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { listen } from '../../../scripts/listen.ts';
import { ROOMS, SAMPLE_RATE } from '../../../src/core/jam/loops.ts';
import { beatOf, frameOf } from '../../../src/core/jam/score.ts';
import type { JamTouch } from './jam.ts';
import { openHarness } from './open-harness.ts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    minutes: { type: 'string', default: '10' },
    /** Another one gives another evening. */
    seed: { type: 'string', default: '1' },
    /**
     * Seconds, what, and which: `0 lock house, 60 browse 1, 70 swap perc, 80 next, 90 layer hats, 120 guest, 150 drop,
     * 200 pad 0.5 -0.3`. The first one counts before the start.
     */
    touches: { type: 'string', default: '' },
    json: { type: 'string' },
  },
});
const [folder, out] = positionals;
if (!folder || !out)
  throw new Error(
    'Use: npm run render-jam -- <folder of the pack> out.wav [--minutes 10] [--seed 1]',
  );

const touches = values.touches.split(',').flatMap((words) => {
  const [atS, type, name, y] = words.trim().split(/\s+/);
  const which =
    type === 'pad'
      ? { x: Number(name), y: Number(y) }
      : { style: name, layer: name, part: name, step: Number(name) };
  return type ? [{ atS: Number(atS), type, ...which } as JamTouch] : [];
});
const { page, save, close } = await openHarness(folder);
try {
  const options = { durationS: Number(values.minutes) * 60, seed: Number(values.seed), touches };
  const report = await save(out, () =>
    page.evaluate((o) => globalThis.harness.jam('evening.wav', o), options),
  );
  if (values.json) await writeFile(values.json, JSON.stringify(report));

  const { tempo, clips, styles, player, mostBytes, messages, renderS } = report;
  const secondOf = (beat: number) => frameOf(tempo, beat) / SAMPLE_RATE;
  for (const { atS, style } of styles)
    console.log(`${clock(atS)}  ${style}  bar ${Math.floor(beatOf(tempo, atS * SAMPLE_RATE) / 4)}`);
  const beats = tempo.map(({ beat, room }, i) => {
    const from = secondOf(beat);
    const to = Math.min(tempo[i + 1] ? secondOf(tempo[i + 1]!.beat) : Infinity, options.durationS);
    const bpm = (60 * SAMPLE_RATE) / ROOMS[room].beatFrames;
    return { from: clock(from), room, ...listen(out, { from, to, bpm, firstBeat: from }).beats };
  });
  console.table(beats);
  const { durationS, ...measured } = listen(out);
  console.log(
    JSON.stringify({ ...measured, clips: clips.length, player, mostBytes, messages, renderS }),
  );
} finally {
  await close();
}

function clock(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${(seconds - 60 * minutes).toFixed(1).padStart(4, '0')}`;
}
