import { describe, expect, it } from 'vitest';
import { seededRandom } from '../lib/random.ts';
import { chapterAt, lineAt, phraseAt } from './course.ts';
import { anyTap, FakeEvening } from './fake-evening.ts';
import { fakePack } from './fake-pack.ts';
import type { JamState, Tap } from './jam.ts';
import type { Random } from './journey.ts';
import { PAD_LAYERS, SAMPLE_RATE, STYLE, STYLES, type PadLayer } from './loops.ts';
import { heardAt, heardIn, type Heard } from './measures.ts';
import { beatOf, type Beat } from './score.ts';
import { isComing, isIn, isTurning } from './taps.ts';

const pack = fakePack();
const NOTICE_FRAMES = 0.12 * SAMPLE_RATE;

/** An evening at any moment: in a break, between two tempos, in the middle of a change, right after other taps. */
interface Moment {
  readonly evening: FakeEvening;
  readonly now: Beat;
  /** The first beat that can still be changed, and the first bar line. */
  readonly beat: Beat;
  readonly bar: Beat;
}

function* moments(count: number, seed: number, random: Random): Generator<Moment> {
  let evening = new FakeEvening({ pack, seed, nights: [] });
  for (let i = 0; i < count; i++) {
    if (i % 40 === 0) {
      evening = new FakeEvening({ pack, seed: seed + i, nights: [] });
      evening.start();
      evening.goOn(1);
    }
    evening.goOn(30 * random());
    while (random() < 0.5) {
      evening.happens({ type: 'tap', tap: anyTap(evening.state, random) });
      evening.goOn(random(), 0.5);
    }
    const { tempo } = evening.state;
    const beat = Math.ceil(beatOf(tempo, evening.nowFrame + NOTICE_FRAMES));
    const bar = 4 * Math.ceil(beat / 4);
    yield { evening: evening.fork(), now: beatOf(tempo, evening.nowFrame), beat, bar };
  }
}

const tapped = (evening: FakeEvening, tap: Tap): FakeEvening => {
  evening.happens({ type: 'tap', tap });
  return evening;
};

/** The first beat from here on at which this is so, or infinity. */
function firstBeat(from: Beat, to: Beat, isSo: (beat: Beat) => boolean): Beat {
  for (let beat = from; beat < to; beat++) if (isSo(beat)) return beat;
  return Infinity;
}
const isHinge = (state: JamState, beat: Beat) => phraseAt(state, beat).kind === 'hinge';
const soundsAt = (heard: Heard, beat: Beat) =>
  Object.fromEntries(
    Object.entries(heardAt(heard, beat)).map(([layer, { sound }]) => [layer, sound]),
  );

describe('1,000 taps on a layer at any moment', () => {
  const outs: { layer: PadLayer; late: number; back: number }[] = [];
  const ins: {
    layer: PadLayer;
    wait: number;
    stays: number;
    isHinge: boolean;
    isMoved: boolean;
  }[] = [];
  const answers: { layer: PadLayer; isAnswered: boolean }[] = [];
  const random = seededRandom(1);
  for (const { evening, beat, bar } of moments(1000, 100, random)) {
    const layer = PAD_LAYERS[Math.floor(random() * 6)]!;
    const before = evening.state;
    const wasIn = isIn(before, layer, beat);
    tapped(evening, { type: 'layer', layer }).goOn(75);
    const heard = heardIn(evening.scores);
    const isHeard = (at: Beat) => heardAt(heard, at)[layer] !== undefined;
    if (wasIn) {
      const silentAt = firstBeat(beat, beat + 200, (at) => !isHeard(at));
      outs.push({
        layer,
        late: silentAt - beat,
        back: firstBeat(beat, beat + 200, isHeard) - beat,
      });
      continue;
    }
    const at = firstBeat(beat, beat + 24, isHeard);
    const hold = evening.state.holds.find((each) => each.layer === layer);
    const isAnswered = at !== Infinity;
    answers.push({ layer, isAnswered });
    if (!isAnswered) continue;
    const { sound } = heardAt(heard, at)[layer]!;
    const end = firstBeat(at, at + 300, (each) => heardAt(heard, each)[layer]?.sound !== sound);
    const isMoved =
      chapterAt(evening.state, end) !== chapterAt(evening.state, at) || isHinge(evening.state, end);
    void hold;
    ins.push({ layer, wait: at - bar, stays: end - at, isHinge: isHinge(before, bar), isMoved });
  }

  it('prints', () => {
    console.log(
      'outs',
      outs.length,
      'late',
      Math.max(...outs.map((o) => o.late)),
      'back<128',
      outs.filter((o) => o.back < 128).length,
      JSON.stringify(outs.filter((o) => o.back < 128).slice(0, 12)),
    );
    for (const layer of PAD_LAYERS) {
      const mine = ins.filter((x) => x.layer === layer);
      const all = answers.filter((x) => x.layer === layer);
      console.log(
        layer,
        'asked',
        all.length,
        'answered',
        mine.length,
        'wait',
        Math.max(...mine.filter((x) => !x.isHinge).map((x) => x.wait)),
        'in hinge',
        Math.max(...mine.filter((x) => x.isHinge).map((x) => x.wait)),
        'short',
        mine.filter((x) => x.stays < 64 && !x.isMoved).length,
        'moved',
        mine.filter((x) => x.stays < 64 && x.isMoved).length,
      );
    }
    void [lineAt, STYLE, STYLES, isComing, isTurning, soundsAt];
  });
});
