// Hours in which everything goes wrong that can: loops that come late, a Mac that is gone, a phone that sleeps, and a
// listener who taps whatever there is at any moment. The player refuses every score that it could not play.
import { describe, expect, it } from 'vitest';
import { seededRandom } from '../lib/random.ts';
import { lineAt } from './course.ts';
import { anyTap, anyWish, FakeEvening, PlayedEvening } from './fake-evening.ts';
import { fakePack } from './fake-pack.ts';
import { momentAt, type JamState, type Tap } from './jam.ts';
import type { Random } from './journey.ts';
import { LAYERS } from './loops.ts';
import { brokenChords, brokenRules, misfits, newKeysOverEcho, nightFrom } from './measures.ts';
import { beatOf } from './score.ts';

const pack = fakePack();
const HOUR_S = 3600;

const isStop = ({ chapters }: JamState, beat: number) =>
  chapters
    .flatMap(({ phrases }) => phrases)
    .some(({ from, beats, ending }) => {
      const toEnd = from + beats - beat;
      return ending === 'stop' && toEnd > 0 && toEnd <= 2;
    });

const layersAt = (state: JamState, beat: number) => Object.keys(lineAt(state, beat).stack);

/**
 * Whoever takes out the last layer, where nothing else is decoded that could take its place, wants silence and gets it.
 * But the drums come back after 4 bars.
 */
function quietUntil(before: JamState, after: JamState, nowFrame: number): number {
  const { beat } = momentAt(before, nowFrame);
  const isEmptied = layersAt(before, beat).length <= 1 && !layersAt(after, beat).length;
  const drums = after.holds.find(({ layer, sound }) => layer === 'kick' && sound === null);
  return isEmptied && drums ? Math.min(drums.until, beat + 16) : 0;
}

async function playHour(seed: number) {
  const random = seededRandom(1000 + seed);
  const evening = new PlayedEvening({ pack, seed, nights: [] });
  const startedAt = () => evening.scores.length > 0;
  const silent: number[] = [];
  let [taps, quietTo, tapS] = [0, 0, 0];
  while (evening.nowS < HOUR_S) {
    const isAsleep = random() < 0.001;
    const passedS = isAsleep ? 5 + 55 * random() : 0.1 + 0.9 * random();
    // Between two ticks somebody listens, too, also while the phone sleeps.
    const nextS = evening.nowS + passedS;
    for (; startedAt() && evening.nowS < nextS; evening.nowS += 0.05) {
      const beat = beatOf(evening.state.tempo, evening.nowFrame);
      const heard = evening.player.heardAt(evening.nowFrame);
      if (beat < 0 || LAYERS.some((layer) => heard[layer])) continue;
      if (beat >= quietTo && !isStop(evening.state, beat)) silent.push(beat);
    }
    evening.nowS = nextS;
    if (random() < 0.01) evening.loadS = 0.1 + 8 * random() ** 3;
    if (random() < 0.002) evening.mac = evening.mac ? null : new Set();
    await evening.fetch();
    // A few seconds go by before anybody presses play, and the pads can be tapped already.
    if (startedAt()) evening.happens({ type: 'tick' });
    else if (evening.nowS > 5) evening.start();
    // Sometimes nobody taps for minutes, and sometimes somebody taps three times in a second.
    if (evening.nowS < tapS) continue;
    tapS = evening.nowS + (random() < 0.4 ? 0.3 * random() : random() < 0.95 ? 10 * random() : 100);
    taps++;
    const before = evening.state;
    evening.happens({ type: 'tap', tap: anyTap(before, random) });
    if (before.chapters.length)
      quietTo = Math.max(quietTo, quietUntil(before, evening.state, evening.nowFrame));
  }
  const night = nightFrom(evening, HOUR_S / 60 - 1);
  return { evening, taps, silent, clashes: brokenChords(pack, night) };
}

describe('an hour in which everything goes wrong', () => {
  it.each([1, 2, 3, 4, 5, 6])('never falls silent and never clashes, hour %i', async (seed) => {
    const { taps, silent, clashes } = await playHour(seed);
    expect(taps).toBeGreaterThan(300);
    expect(silent).toEqual([]);
    expect(clashes).toEqual([]);
  });
});

/** 20 minutes with every loop decoded, and somebody who taps every few seconds, before the start too. */
function playTapped(seed: number, any: (state: JamState, random: Random) => Tap) {
  const random = seededRandom(2000 + seed);
  const evening = new FakeEvening({ pack, seed, nights: [] });
  const tap = () => evening.tap(any(evening.state, random));
  for (let i = 0; i < seed % 6; i++) tap();
  evening.start();
  while (evening.nowS < 1200) {
    evening.goOn(random() < 0.3 ? 0.3 * random() : 12 * random());
    tap();
  }
  return nightFrom(evening, 20);
}
const seeds = Array.from({ length: 16 }, (_, i) => 1 + i);

describe('a listener who taps all the time', () => {
  it('breaks no rule of the music by changing what comes next, 16 times 20 minutes', () => {
    const broken = seeds.flatMap((seed) => brokenRules(pack, playTapped(seed, anyWish)));
    // When the next one has to come at once and a break is heard already, a drop is all that can follow it.
    expect(broken.filter((what) => !what.startsWith('drop twice'))).toEqual([]);
  });

  it('hears nothing that does not go together, whatever they tap, 16 times 20 minutes', () => {
    for (const seed of seeds) {
      const night = playTapped(seed, anyTap);
      expect(brokenChords(pack, night)).toEqual([]);
      expect(newKeysOverEcho(night)).toEqual([]);
      expect(night.chapters.flatMap((chapter) => misfits(pack, chapter))).toEqual([]);
    }
  });
});
