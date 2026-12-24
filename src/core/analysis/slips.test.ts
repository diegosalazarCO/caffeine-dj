import { expect, it } from 'vitest';
import { attackCurve, strokeCurve } from './attacks.ts';
import { renderSong, steadyBeats, STYLES } from './fake-songs.ts';
import { ANALYSIS_RATE } from './hearing.ts';
import { ontoStrokes } from './slips.ts';

const [BPM, BARS] = [124, 56];

/** What becomes of a steady grid that lies beside the beats of a song, when an edit in its middle took something out. */
function placed({ gridOffS = 0, cutS = 0 }) {
  const steadyS = steadyBeats(BPM, BARS);
  const beatsS = steadyS.map((atS, i) => (i < 2 * BARS ? atS : atS - cutS));
  const sections = [{ bars: BARS }];
  const mono = renderSong({ style: STYLES.house, beatsS, sections, tonic: 9, minor: true });
  const gridS = steadyS.map((atS) => atS + gridOffS);
  const pulse = { beatsS: gridS, fixed: { bpm: BPM, beatS: gridS[0]! } };
  const strokes = strokeCurve(mono, attackCurve(mono));
  const after = ontoStrokes(pulse, strokes, mono.length / ANALYSIS_RATE);
  const first = after.beatsS.find((atS) => atS > gridS[0]! - 0.1)!;
  return { after, movedS: first - gridS[0]!, isSame: after === pulse };
}

it('moves a grid that is 8 ms off, and leaves one that is 3 ms off', () => {
  expect(placed({ gridOffS: 0.008 }).movedS).toBeCloseTo(-0.008, 3);
  expect(placed({ gridOffS: 0.003 }).isSame).toBe(true);
});

it('needs no map for a slip that nobody hears', () => {
  expect(placed({ cutS: 0.006 }).after.slips).toBeUndefined();
});
