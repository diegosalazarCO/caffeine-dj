// Taps that leave little or nothing to sound: in the rest before a line, one layer out after the other, and what comes
// back then. Judged by the scores alone, so by what a listener would hear. At any moment: `taps-layers.test.ts`.
import { describe, expect, it } from 'vitest';
import { seededRandom } from '../lib/random.ts';
import { chapterAt, lineAt, phrasesOf, soundingAt } from './course.ts';
import { FakeEvening } from './fake-evening.ts';
import { firstBeat, goUpTo, momentOf, soundsAt } from './fake-moments.ts';
import { fakePack } from './fake-pack.ts';
import { bedOf } from './hand.ts';
import { type JamState } from './jam.ts';
import { PAD_LAYERS } from './loops.ts';
import { heardIn } from './measures.ts';
import type { Beat } from './score.ts';
import { isIn } from './taps.ts';

const pack = fakePack();
const night = (seed: number) => ({ pack, seed, nights: [] });

describe('a tap in the rest before a line', () => {
  const evenings = (seed: number) =>
    Array.from({ length: 20 }, (_, i) => {
      const evening = new FakeEvening(night(seed + i));
      evening.start();
      return evening;
    });
  /** What the lines have before and after such a rest, at each of its beats. */
  const inRests = (ending: 'gap' | 'stop', seed: number) =>
    evenings(seed).flatMap((evening) => {
      const found = [];
      for (let end = 0; evening.nowS < 1500;) {
        const soonest = Math.max(end, momentOf(evening).beat + 2);
        const rest = phrasesOf(evening.state).find(
          (phrase) => phrase.ending === ending && phrase.from + phrase.beats > soonest,
        );
        if (!rest) {
          evening.goOn(10);
          continue;
        }
        end = rest.from + rest.beats;
        for (const at of [end - 2, end - 1]) {
          goUpTo(evening, at);
          const [before, after] = [at, end].map((beat) => lineAt(evening.state, beat).stack);
          found.push({ ...momentOf(evening), end, before: before!, after: after! });
        }
      }
      return found;
    });

  it('takes out a layer that would come back', () => {
    let count = 0;
    for (const { evening, beat, end, before, after } of inRests('gap', 500))
      for (const layer of ['kick', 'snare', 'hats', 'perc'] as const) {
        const other = evening.fork();
        if (!before[layer] || !after[layer] || layer in soundingAt(other.state, beat)) continue;
        other.tap({ type: 'layer', layer });
        expect(other.state.holds).toContainEqual(expect.objectContaining({ layer, sound: null }));
        expect(other.state.clips.some((clip) => clip.layer === layer && clip.from >= end)).toBe(
          false,
        );
        count++;
      }
    expect(count).toBeGreaterThan(20);
  });

  it('brings a riff in on the line and not into the silence before it', () => {
    let count = 0;
    for (const { evening, beat, end, before, after } of inRests('stop', 600)) {
      const sound = before.riff;
      if (!sound || after.riff) continue;
      evening.tap({ type: 'loop', sound });
      if (!evening.state.asked.some(({ layer }) => layer === 'riff')) continue;
      const riffs = evening.state.clips.filter(({ layer, to }) => layer === 'riff' && to! > beat);
      for (const { from } of riffs) expect(from).toBeGreaterThanOrEqual(end);
      count++;
    }
    expect(count).toBeGreaterThan(5);
  });
});

describe('taking out one layer after the other', () => {
  /** Until nothing is left that sounds. */
  function emptied(seed: number, afterS = 20 + 7 * seed, pauseS = () => 0.05) {
    const evening = new FakeEvening(night(seed));
    evening.start();
    evening.goOn(afterS);
    let last = momentOf(evening);
    for (let i = 0; i < 12; i++) {
      last = momentOf(evening);
      const { stack } = lineAt(evening.state, last.beat);
      const layer = PAD_LAYERS.findLast((each) => stack[each]);
      if (!layer) break;
      evening.tap({ type: 'layer', layer });
      evening.goOn(pauseS());
    }
    return { ...last, evening };
  }

  it.each([1, 2, 3, 4, 5, 6])(
    'ends in silence, and the drums are back 4 bars later, night %i',
    (seed) => {
      const { evening, beat } = emptied(seed);
      evening.goOn(20);
      const heard = heardIn(evening.scores);
      const layersAt = (at: Beat) =>
        Object.keys(soundsAt(heard, at)).filter((each) => each !== 'fx');
      const back = firstBeat(beat, (at) => layersAt(at).length > 0);
      expect(back % 4).toBe(0);
      expect(back - beat).toBeGreaterThan(8);
      expect(back - beat).toBeLessThanOrEqual(16);
      const { hats, kick, riff, bass, band } = soundsAt(heard, back);
      expect([kick, hats]).not.toContain(undefined);
      expect([riff, bass, band]).toEqual([undefined, undefined, undefined]);
    },
  );

  it('never ends the silence without drums', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const random = seededRandom(9000 + seed);
      const pauseS = () => (random() < 0.7 ? 0.05 : 2 * random());
      const { evening, beat } = emptied(seed, 20 + 400 * random(), pauseS);
      evening.goOn(20);
      const heard = heardIn(evening.scores);
      const layersAt = (at: Beat) =>
        Object.keys(soundsAt(heard, at)).filter((each) => each !== 'fx');
      const back = firstBeat(beat, (at) => layersAt(at).length > 0);
      const drumsAt = (at: Beat) =>
        layersAt(at).filter((each) => ['kick', 'snare', 'hats'].includes(each));
      expect(drumsAt(back), `night ${seed}`).not.toEqual([]);
      // A lead that comes next has them under it.
      for (let at = back; at < back + 16; at += 4)
        expect(drumsAt(at), `night ${seed}, beat ${at}`).not.toEqual([]);
    }
  });

  it('does not silence a riff that was left alone', () => {
    let count = 0;
    for (let seed = 1; count < 12 && seed <= 200; seed++) {
      const evening = new FakeEvening(night(seed));
      evening.start();
      evening.goOn(40 + 7 * seed);
      const { beat } = momentOf(evening);
      if (!lineAt(evening.state, beat).stack.riff) continue;
      for (const layer of PAD_LAYERS.filter((each) => each !== 'riff')) {
        if (lineAt(evening.state, momentOf(evening).beat).stack[layer])
          evening.tap({ type: 'layer', layer });
        evening.goOn(0.08);
      }
      const from = momentOf(evening).beat;
      evening.goOn(95);
      const heard = heardIn(evening.scores);
      const isSounding = (at: Beat) =>
        Object.keys(soundsAt(heard, at)).some((each) => each !== 'fx');
      let silent = 0;
      let longest = 0;
      for (let at = Math.ceil(from) + 4; at < momentOf(evening).beat; at++) {
        silent = isSounding(at) ? 0 : silent + 1;
        longest = Math.max(longest, silent);
      }
      expect(longest, `night ${seed}`).toBeLessThanOrEqual(4);
      count++;
    }
    expect(count).toBe(12);
  });
});

describe('drums that came back by themselves', () => {
  it('stay when the only other layer is taken out', () => {
    const evening = new FakeEvening(night(1));
    evening.start();
    evening.goOn(30);
    const { beat } = momentOf(evening);
    const { hand } = chapterAt(evening.state, beat);
    const [bed] = hand.beds;
    const kick = hand.kick[0]!;
    const { band } = bedOf(pack, bed);
    const lines = evening.state.lines.map((line) => ({ ...line, bed, stack: { kick, band } }));
    const outs = PAD_LAYERS.filter((layer) => layer !== 'band');
    const holds = outs.map((layer) => ({ layer, sound: null, until: beat + 60 }));
    evening.state = { ...evening.state, lines, holds };
    evening.tap({ type: 'layer', layer: 'band' });
    expect(lineAt(evening.state, beat).stack).toEqual({ kick });
  });
});

describe('taking out the bass while only a voice sounds with it, which soon has to rest', () => {
  const layersAt = (state: JamState, beat: Beat) =>
    Object.keys(lineAt(state, beat).stack).toSorted();

  /** Nothing in the nights that never come to this. */
  function almostEmptied(seed: number): readonly FakeEvening[] {
    const evening = new FakeEvening(night(seed));
    evening.start();
    while (evening.nowS < 300 && !lineAt(evening.state, momentOf(evening).beat).stack.voice)
      evening.goOn(1, 1);
    for (const layer of ['kick', 'snare', 'hats', 'perc', 'band'] as const)
      if (isIn(evening.state, layer, momentOf(evening).beat)) evening.tap({ type: 'layer', layer });
    // A riff that is silent cannot be tapped away while a voice sings, so it was tapped away before.
    const { beat: until } = momentOf(evening);
    const out = { layer: 'riff', sound: null, until: until + 128 } as const;
    evening.state = { ...evening.state, holds: [...evening.state.holds, out] };
    for (let i = 0; i < 80; i++) {
      const { beat } = momentOf(evening);
      const { lines } = evening.state;
      const following = lines.find(({ from }) => from > beat);
      const isIt = layersAt(evening.state, beat).join() === 'bass,voice';
      if (isIt && following && layersAt(evening.state, following.from).join() === 'bass')
        return [evening];
      evening.goOn(0.5, 0.5);
    }
    return [];
  }

  it('brings something else in when the voice ends', () => {
    const evenings = Array.from({ length: 60 }, (_, seed) => almostEmptied(seed)).flat();
    expect(evenings.length).toBeGreaterThan(3);
    for (const evening of evenings) {
      const { beat } = momentOf(evening);
      evening.tap({ type: 'layer', layer: 'bass' });
      const { state } = evening;
      for (let at = beat; at < state.writtenTo; at++) expect(layersAt(state, at)).not.toEqual([]);
    }
  });
});
