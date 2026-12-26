// Taps at any moment: in a break, between two tempos, in the middle of a change and right after other taps. Each one is
// judged by the scores alone, so by what a listener would hear.
import { describe, expect, it } from 'vitest';
import { seededRandom } from '../lib/random.ts';
import { isSame } from '../lib/same.ts';
import { chapterAt, lineAt, phraseAt, phrasesOf, soundingAt } from './course.ts';
import { anyTap, FakeEvening } from './fake-evening.ts';
import {
  firstBeat,
  goUpTo,
  heardAfter,
  isBetween,
  isHinge,
  momentOf,
  moments,
  playing,
  SlowEvening,
  soundsAt,
} from './fake-moments.ts';
import { fakePack } from './fake-pack.ts';
import { bedOf, fitsOver, hostsOf, soundsOf } from './hand.ts';
import {
  canBringIn,
  canCallGuest,
  isGuest,
  loopsFor,
  nextVariation,
  wantsOf,
  type JamState,
} from './jam.ts';
import {
  isDrum,
  isInBed,
  isOneHome,
  PAD_LAYERS,
  STYLES,
  type PadLayer,
  type SoundId,
} from './loops.ts';
import { heardAt, heardIn, newKeysOverEcho, nightFrom } from './measures.ts';
import type { Beat } from './score.ts';
import { isKept } from './stacks.ts';
import { isIn } from './taps.ts';

const pack = fakePack();
const night = (seed: number) => ({ pack, seed, nights: [] });
const most = (values: readonly number[]) => values.reduce((a, b) => Math.max(a, b), 0);

describe('1,100 taps on layers at any moment', () => {
  const random = seededRandom(1);
  // Changes of tempo are rare, so a part of them is between genres that have none in common.
  const [any, far] = [night(100), { ...night(2000), locked: ['metal', 'cumbia'] as const }];
  const all = [...moments(any, 800, random), ...moments(far, 300, random)];
  const tries = all.map((moment) => {
    const { beat, bar } = moment;
    const layer = PAD_LAYERS[Math.floor(PAD_LAYERS.length * random())]!;
    const before = moment.evening.state;
    const wasIn = isIn(before, layer, beat);
    const heard = heardAfter(moment, { type: 'layer', layer }, 75);
    const after = moment.evening.state;
    const isHeard = (at: Beat) => heardAt(heard, at)[layer] !== undefined;
    // A layer that rests before a drop comes back with it, so the rest of a tapped layer is counted from its first beat.
    const from = firstBeat(beat, isHeard);
    const isAway = isBetween(before, bar);
    return { layer, wasIn, beat, bar, before, after, heard, isHeard, from, isAway };
  });
  const outs = tries.filter(({ wasIn }) => wasIn);
  const ins = tries.filter(({ wasIn }) => !wasIn);

  it('are taps of both kinds', () => {
    expect(outs.length).toBeGreaterThan(300);
    expect(ins.length).toBeGreaterThan(300);
  });

  it('silence a layer on the next beat, for 32 bars', () => {
    const early = outs.filter(({ beat, from }) => from < beat + 128);
    // The drums come back after 4 bars where nothing else is left, or when a voice that was left alone has to rest.
    for (const { layer, beat, from, heard } of early) {
      expect(['kick', 'snare', 'hats']).toContain(layer);
      if (Object.keys(soundsAt(heard, beat)).join() === 'voice') {
        expect(Object.keys(soundsAt(heard, from - 1))).toEqual(['voice']);
        expect(soundsAt(heard, from).voice).toBeUndefined();
        continue;
      }
      expect(from).toBeGreaterThan(beat + 12);
      expect(from).toBeLessThanOrEqual(beat + 16);
      expect(soundsAt(heard, beat)).toEqual({});
    }
    expect(early.length).toBeLessThan(0.05 * outs.length);
  });

  it('leave silence only where nothing else sounded, and for 4 bars at most', () => {
    const isRest = (after: JamState, at: Beat) => {
      const phrase = phraseAt(after, at);
      return phrase.ending === 'stop' && at >= phrase.from + phrase.beats - 2;
    };
    for (const { beat, before, layer, after, heard } of outs) {
      const { [layer]: _, ...others } = lineAt(before, beat).stack;
      const wasLast = Object.keys(others).length === 0;
      for (let at = beat; at < beat + 128; at++) {
        if (Object.keys(soundsAt(heard, at)).length > 0 || isRest(after, at)) continue;
        expect(wasLast).toBe(true);
        expect(at).toBeLessThan(beat + 16);
      }
    }
  });

  it('bring in drums, bass and band every time, and a riff or a voice where one fits', () => {
    const missing = ins.filter(({ from, bar }) => from > bar + 24);
    const others = missing.filter(({ layer }) => layer !== 'riff' && layer !== 'voice');
    expect(others.map(({ layer }) => layer)).toEqual([]);
    expect(missing.length).toBeLessThan(0.05 * ins.length);
  });

  it('bring in a layer at the next bar line, and a voice or a riff within 3 bars more', () => {
    const quick = ins.filter(({ isAway, from, bar }) => !isAway && from <= bar + 24);
    const waitsOf = (...layers: readonly string[]) =>
      quick.filter(({ layer }) => layers.includes(layer)).map(({ from, bar }) => from - bar);
    expect(most(waitsOf('kick', 'snare', 'hats', 'perc', 'bass', 'band'))).toBe(0);
    expect(most(waitsOf('voice'))).toBeLessThanOrEqual(12);
    // Only while an old bed still plays on for a moment and no riff fits both.
    const riffs = waitsOf('riff');
    expect(most(riffs)).toBeLessThanOrEqual(12);
    expect(riffs.filter((wait) => wait > 0).length).toBeLessThan(0.1 * riffs.length);
  });

  it('wait for the new tempo between two of them, and there for the end of the echo', () => {
    const between = ins.filter(({ isAway, from, bar }) => isAway && from <= bar + 24);
    expect(between.length).toBeGreaterThan(8);
    const starts: number[] = [];
    for (const { layer, from, bar, after } of between) {
      expect(from - bar).toBeLessThanOrEqual(isDrum(layer) ? 8 : layer === 'voice' ? 28 : 16);
      const tempo = after.tempo.findLast((each) => each.beat <= from)!;
      if (isDrum(layer) || tempo.beat === 0) continue;
      const wait = from - tempo.beat;
      starts.push(wait);
      if (phraseAt(after, tempo.beat - 1).ending === 'throw')
        expect(wait).toBeGreaterThanOrEqual(8);
    }
    expect(starts.length).toBeGreaterThan(4);
    // Without a throw at the end of the old tempo nothing rings on, and there is nothing to wait for.
    expect(Math.min(...starts)).toBe(0);
  });

  it('keep a layer in for 16 bars, unless the music moves on to where it does not fit', () => {
    let kept = 0;
    for (const { layer, from, heard, after, bar } of ins) {
      if (from > bar + 24) continue;
      const { sound } = heardAt(heard, from)[layer]!;
      // Bass and band change with the bed, but they stay.
      const to = firstBeat(from, (at) => {
        const now = heardAt(heard, at)[layer]?.sound;
        const isRest = phraseAt(after, at).ending !== 'none' && now === undefined;
        return isRest && at > from ? false : isInBed(layer) ? !now : now !== sound;
      });
      if (to - from >= 64) {
        kept++;
        continue;
      }
      const [chapter, last] = [chapterAt(after, from), chapterAt(after, to)];
      const isOldBed = !chapter.hand.beds.includes(lineAt(after, from).bed);
      expect(chapter !== last || isOldBed || isHinge(after, to)).toBe(true);
    }
    expect(kept).toBeGreaterThan(0.85 * ins.length);
  });
});

describe('a layer that was tapped in, and another tap before it is heard', () => {
  it('comes when it was due, for 1,200 pairs of taps', () => {
    const random = seededRandom(4);
    const late: string[] = [];
    let pairs = 0;
    for (const { evening, beat } of moments(night(70000), 1200, random)) {
      const [first, second] = [0, 1].map(
        () => PAD_LAYERS[Math.floor(PAD_LAYERS.length * random())]!,
      );
      const leads = ['riff', 'voice'];
      if (first === second || (leads.includes(first!) && leads.includes(second!))) continue;
      if (isIn(evening.state, first!, beat)) continue;
      evening.tap({ type: 'layer', layer: first! });
      const due = evening.state.asked.find(({ layer }) => layer === first)?.from;
      evening.goOn(0.3, 0.3);
      if (due === undefined || due <= momentOf(evening).beat) continue;
      evening.tap({ type: 'layer', layer: second! });
      pairs++;
      const hold = evening.state.holds.find(({ layer }) => layer === first)!;
      const from = firstBeat(due, (at) => isKept(hold, lineAt(evening.state, at).stack));
      // A voice only enters at some bars. One that had to be chosen anew can take up to 3 bars longer.
      if (from > due + (first === 'voice' ? 12 : 0)) late.push(`${first}: ${from - due} beats`);
    }
    expect(pairs).toBeGreaterThan(150);
    expect(late).toEqual([]);
  });
});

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

describe('a tap whose loops are not decoded', () => {
  /** The riff is out, and none is decoded. */
  function slowly(seed: number) {
    const evening = new SlowEvening(night(seed));
    evening.start();
    evening.goOn(30);
    while (lineAt(evening.state, momentOf(evening).beat).stack.riff) evening.goOn(5);
    const riffs = [...pack.loops.values()].filter(({ layer }) => layer === 'riff');
    evening.missing = new Set(riffs.map(({ id }) => id));
    return { evening, tap: { type: 'layer', layer: 'riff' } as const };
  }

  it('waits while the music plays on, and names what it needs', () => {
    const { evening, tap } = slowly(3);
    evening.tap(tap);
    const [wait] = evening.state.waiting;
    expect(wait).toMatchObject({ tap });
    expect(wait!.sounds.length).toBeGreaterThan(0);
    expect(wantsOf(evening.state, evening.nowFrame)).toEqual(
      expect.arrayContaining([...wait!.sounds]),
    );
    evening.goOn(3);
    expect(isIn(evening.state, 'riff', momentOf(evening).beat)).toBe(false);
  });

  it('counts on a bar line soon after they are there', () => {
    const { evening, tap } = slowly(3);
    evening.tap(tap);
    const { sounds } = evening.state.waiting[0]!;
    evening.goOn(3);
    evening.missing = new Set();
    const { bar } = momentOf(evening);
    evening.happens({ type: 'tick' });
    expect(evening.state.waiting).toEqual([]);
    const { from, sound } = evening.state.clips.find((clip) => clip.layer === 'riff')!;
    expect(from % 4).toBe(0);
    expect(from - bar).toBeLessThanOrEqual(12);
    expect(sounds).toContain(sound);
  });

  it('is taken back by a second tap on the same layer', () => {
    const { evening, tap } = slowly(3);
    evening.tap(tap);
    evening.tap(tap);
    expect(evening.state.waiting).toEqual([]);
  });

  it('goes on waiting while the next variation is changed', () => {
    const { evening, tap } = slowly(3);
    evening.tap(tap);
    evening.tap({ type: 'browse', step: 1 });
    evening.tap({ type: 'lock', styles: [playing(evening).style] });
    expect(evening.state.waiting).toMatchObject([{ tap }]);
  });
});

describe('200 taps on Drop at any moment', () => {
  const random = seededRandom(3);
  const tries = moments(night(20000), 200, random).flatMap((moment) => {
    const { beat, bar } = moment;
    const before = moment.evening.state;
    if (phraseAt(before, beat).kind === 'break') return [];
    // The first beat of a hinge is a bar line like any other: nothing of the new tempo is heard yet.
    const isAway = isHinge(before, Math.max(0, bar - 1));
    const heard = heardAfter(moment, { type: 'drop' }, 30);
    return [{ bar, heard, isAway, before, after: moment.evening.state }];
  });
  const usual = tries.filter(({ isAway }) => !isAway);

  it('leave the band with a riff or percussion from the next bar line on, for 4 to 7 bars', () => {
    expect(usual.length).toBeGreaterThan(100);
    for (const { bar, heard, after, before } of usual) {
      const drop = phraseAt(after, bar);
      expect(drop).toMatchObject({ kind: 'break', from: bar, ending: 'stop' });
      expect([16, 20, 24, 28]).toContain(drop.beats);
      for (let at = bar; at < bar + drop.beats - 2; at++) {
        const { band, hats, riff, perc, fx: _, ...others } = soundsAt(heard, at);
        expect(others).toEqual({});
        expect(band ?? hats ?? perc).toBeDefined();
        // The percussion is there where no riff fits.
        expect(riff && perc).toBeUndefined();
        if (lineAt(before, bar - 1).stack.band) expect(band).toBeDefined();
      }
    }
  });

  it('bring everything back at once after two beats of air, with a hit', () => {
    for (const { bar, heard, after } of usual) {
      const at = bar + phraseAt(after, bar).beats;
      expect(phraseAt(after, at)).toMatchObject({ kind: 'peak', from: at });
      const { fx: rise, ...rest } = soundsAt(heard, at - 1);
      expect(rest).toEqual({});
      expect(pack.effects.get(rise!)!.kind).toBe('rise');
      const { kick, hats, bass, band, fx } = soundsAt(heard, at);
      expect([kick, hats, bass, band]).not.toContain(undefined);
      expect(pack.effects.get(fx!)!.kind).toBe('hit');
    }
  });

  it('wait for the new tempo between two of them', () => {
    for (const { bar, after } of tries.filter(({ isAway }) => isAway))
      expect(
        phraseAt(after, bar + 8).kind === 'break' || phraseAt(after, bar).kind === 'break',
      ).toBe(true);
  });

  it('bring the next variation when that was to come meanwhile', () => {
    let count = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const evening = new FakeEvening(night(seed));
      evening.start();
      evening.goOn(20);
      const [first, second] = [evening.state.chapters[0]!, nextVariation(evening.state, 0)];
      const line = second.from;
      goUpTo(evening, line - 7);
      if (second.style !== first.style || phraseAt(evening.state, line - 7).kind === 'break')
        continue;
      evening.tap({ type: 'drop' });
      const drop = phraseAt(evening.state, line - 4);
      expect(drop).toMatchObject({ kind: 'break', from: line - 4 });
      expect(evening.state.chapters[1]).toMatchObject({
        ...{ hand: second.hand, way: 'drop', from: drop.from + drop.beats },
      });
      count++;
    }
    expect(count).toBeGreaterThan(5);
  });
});

describe('200 taps on Guest at any moment', () => {
  const random = seededRandom(4);
  const tries = moments(night(30000), 200, random).map((moment) => {
    const { bar, beat } = moment;
    const before = moment.evening.state;
    const isStranger = (state: JamState, at: Beat, id: string | undefined) =>
      id !== undefined && isGuest(state, id, at);
    const { voice, riff } = lineAt(before, beat).stack;
    const wasHere = isStranger(before, beat, voice) || isStranger(before, beat, riff);
    const heard = heardAfter(moment, { type: 'guest' }, 60);
    const after = moment.evening.state;
    const guestAt = (at: Beat) => {
      const { voice: singer, riff: player } = soundsAt(heard, at);
      return [singer, player].find((id) => isStranger(after, at, id));
    };
    return { bar, beat, wasHere, isAway: isBetween(before, bar), guestAt, after };
  });
  const calls = tries.filter(({ wasHere, isAway }) => !wasHere && !isAway);

  it('bring a voice or a riff of another song within 4 bars, for 8 bars at least', () => {
    expect(calls.length).toBeGreaterThan(60);
    let answered = 0;
    for (const { bar, guestAt, after } of calls) {
      const from = firstBeat(bar, (at) => guestAt(at) !== undefined);
      if (from > bar + 12) continue;
      answered++;
      const isGone = (at: Beat) => !guestAt(at) && phraseAt(after, at).ending === 'none';
      const to = firstBeat(from, isGone);
      const isMoved = chapterAt(after, to) !== chapterAt(after, from) || isHinge(after, to);
      if (!isMoved) expect(to - from).toBeGreaterThanOrEqual(30);
    }
    expect(answered).toBeGreaterThan(0.9 * calls.length);
  });

  it('bring one of another genre in the tempo that plays, but where no other one has that', () => {
    let count = 0;
    for (const { bar, guestAt, after } of calls) {
      const from = firstBeat(bar, (at) => guestAt(at) !== undefined);
      if (from > bar + 12) continue;
      const plays = chapterAt(after, from);
      const hosts = hostsOf(pack, plays);
      const guest = pack.loops.get(guestAt(from)!)!;
      expect(hosts.some((host) => isOneHome(host, guest))).toBe(true);
      if (guest.style !== plays.style || hosts.length === 1) count++;
    }
    expect(count).toBeGreaterThan(0.85 * calls.length);
  });

  it('send one away that is there already', () => {
    const goodbyes = tries.filter(({ wasHere }) => wasHere);
    expect(goodbyes.length).toBeGreaterThan(5);
    for (const { beat, guestAt } of goodbyes) expect(guestAt(beat)).toBeUndefined();
  });
});

/** Moments in evenings of one genre each and of all of them, and with the Mac there or away. */
const guestMoments = (count: number, isAway: boolean) =>
  Array.from({ length: count }, (_, i) => {
    const style = STYLES[i % (STYLES.length + 1)];
    const evening = new (isAway ? CutOffEvening : FakeEvening)({
      ...night(50_000 + i),
      locked: style ? [style] : [],
    });
    evening.start();
    evening.goOn(40 + ((i * 37) % 400));
    return { evening, state: evening.state, moment: momentOf(evening) };
  });
/** The Mac is away, and beside what plays only one loop in forty is left. */
class CutOffEvening extends FakeEvening {
  override get atHand(): ReadonlySet<SoundId> {
    const { pack: all, seed } = this.state;
    const left = [...all.loops.keys()].filter((_, i) => i % 40 === seed % 40);
    return new Set([...wantsOf(this.state, this.nowFrame), ...left]);
  }
}
const guestTap = { type: 'guest' } as const;

describe('Guest in one genre after the other', () => {
  it('only ever is of a style that is a host of the one that plays', () => {
    const strangers: string[] = [];
    let count = 0;
    for (const { evening } of guestMoments(300, false)) {
      evening.tap(guestTap);
      const { asked, holds } = evening.state;
      const call = asked.find(({ tap }) => tap.type === 'guest');
      const sound = holds.find(({ layer }) => layer === call?.layer)?.sound;
      if (!call || !sound) continue;
      count++;
      const plays = chapterAt(evening.state, call.from);
      const guest = pack.loops.get(sound)!;
      if (!hostsOf(pack, plays).some((host) => isOneHome(host, guest)))
        strangers.push(`${guest.style} in ${plays.style} ${plays.room}`);
    }
    expect(count).toBeGreaterThan(200);
    expect(strangers).toEqual([]);
  });

  it('leaves before its 8 bars are over only where no other one could stay either', () => {
    const missed: string[] = [];
    let count = 0;
    for (const { evening, state } of guestMoments(600, false)) {
      evening.tap(guestTap);
      const call = evening.state.asked.find(({ tap }) => tap.type === 'guest');
      const sound = evening.state.holds.find(({ layer }) => layer === call?.layer)?.sound;
      if (!call || !sound) continue;
      const { from } = call;
      const { bed } = lineAt(state, from);
      const soon = state.lines.filter((line) => line.from > from && line.from < from + 32);
      const isNew = (line: (typeof soon)[number]) =>
        line.bed !== bed && !chapterAt(state, line.from).hand.beds.includes(bed);
      const second = soon.find(isNew)?.bed;
      if (!second) continue;
      count++;
      const canStay = (id: SoundId) => fitsOver(pack, id, bed) && fitsOver(pack, id, second);
      if (canStay(sound)) continue;
      const hosts = hostsOf(pack, chapterAt(state, from));
      const better = [...pack.loops.values()].filter(
        (loop) =>
          (loop.layer === 'voice' || loop.layer === 'riff') &&
          hosts.some((host) => isOneHome(host, loop)) &&
          isGuest(state, loop.id, from) &&
          canStay(loop.id),
      );
      if (better.length)
        missed.push(`${sound} at ${from}: ${better.map(({ id }) => id).join(' ')}`);
    }
    expect(count).toBeGreaterThan(20);
    expect(missed).toEqual([]);
  });

  it.each([
    ['there', false],
    ['away', true],
  ] as const)('can be tapped exactly where it does something, with the Mac %s', (_, isAway) => {
    const count = { can: 0, cannot: 0 };
    for (const { evening, state, moment } of guestMoments(300, isAway)) {
      const can = canCallGuest(state, evening, moment);
      evening.tap(guestTap);
      const wishesOf = ({ holds, waiting }: JamState) => [holds, waiting];
      expect(can).toBe(!isSame(wishesOf(evening.state), wishesOf(state)));
      count[can ? 'can' : 'cannot']++;
    }
    expect(count.can).toBeGreaterThan(30);
    if (isAway) expect(count.cannot).toBeGreaterThan(30);
  });

  it('can be tapped while one is on its way, and while it waits for its loop', () => {
    for (const { evening, state, moment } of guestMoments(40, false)) {
      if (!canCallGuest(state, evening, moment)) continue;
      evening.tap(guestTap);
      // Not even a Mac that is gone by now changes that: it can still be sent away.
      const nothing = { ready: new Set<SoundId>(), atHand: new Set<SoundId>() };
      expect(canCallGuest(evening.state, nothing, momentOf(evening))).toBe(true);
      const waiting = [{ tap: guestTap, sounds: [] }];
      expect(canCallGuest({ ...state, holds: [], waiting }, nothing, moment)).toBe(true);
    }
  });

  it('cannot be tapped before the start', () => {
    const evening = new FakeEvening(night(1));
    expect(canCallGuest(evening.state, evening, momentOf(evening))).toBe(false);
  });
});

describe('Drop, tapped after a layer was taken out', () => {
  it.each(['band', 'riff', 'hats'] as const)('leaves the %s out until all comes back', (layer) => {
    const random = seededRandom(6);
    let count = 0;
    for (const { evening, beat } of moments(night(50000), 150, random)) {
      if (!isIn(evening.state, layer, beat)) continue;
      evening.tap({ type: 'layer', layer });
      evening.goOn(3);
      const moment = momentOf(evening);
      if (phraseAt(evening.state, moment.beat).kind === 'break') continue;
      const heard = heardAfter({ ...moment, evening }, { type: 'drop' }, 40);
      const drop = phrasesOf(evening.state).find(
        ({ kind, from }) => kind === 'break' && from >= moment.bar,
      )!;
      const back = drop.from + drop.beats;
      for (let at = drop.from; at < back; at++)
        expect(soundsAt(heard, at)[layer], `beat ${at} of ${drop.from}`).toBeUndefined();
      if (layer !== 'riff') expect(soundsAt(heard, back)[layer]).toBeDefined();
      count++;
    }
    expect(count).toBeGreaterThan(layer === 'riff' ? 5 : 40);
  });
});

describe('Drop, tapped between two tempos', () => {
  it('leaves everything as it is while the next variation is not decoded', () => {
    let count = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const evening = new SlowEvening({ ...night(seed), locked: ['rock', 'house', 'dembow'] });
      evening.start();
      while (evening.nowS < 1500) {
        const { state } = evening;
        const { beat, bar } = momentOf(evening);
        const hinge = phraseAt(state, beat);
        // On its first beat it is a line like any other.
        if (hinge.kind !== 'hinge' || bar === hinge.from) {
          evening.goOn(1, 1);
          continue;
        }
        const heard = new Set(soundsOf(pack, chapterAt(state, beat).hand));
        evening.missing = new Set([...pack.loops.keys()].filter((id) => !heard.has(id)));
        expect(evening.tap({ type: 'drop' })).toBeNull();
        expect(evening.state.lines).toEqual(state.lines);
        evening.missing = new Set();
        count++;
        evening.goOn(10);
      }
    }
    expect(count).toBeGreaterThan(20);
  });
});

describe('Guest, tapped twice', () => {
  it('sends away the one that was called, also when it comes only with the next variation', () => {
    const others: string[] = [];
    let count = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const evening = new FakeEvening(night(seed));
      evening.start();
      while (evening.nowS < 1500) {
        evening.goOn(3);
        const { beat } = momentOf(evening);
        const { from } = nextVariation(evening.state, beat);
        if (from - beat > 16) continue;
        const twice = evening.fork();
        const calledIn = ({ asked, holds }: JamState) =>
          asked.flatMap(({ tap, layer }) =>
            tap.type === 'guest' ? (holds.find((h) => h.layer === layer && h.sound) ?? []) : [],
          );
        twice.tap({ type: 'guest' });
        const [first] = calledIn(twice.state);
        if (!first) continue;
        count++;
        twice.tap({ type: 'guest' });
        const [second] = calledIn(twice.state);
        if (second) others.push(`${seed}, beat ${beat}: ${first.sound}, then ${second.sound}`);
      }
    }
    expect(count).toBeGreaterThan(300);
    expect(others).toEqual([]);
  });
});

describe('Guest, tapped while two variations are mixed', () => {
  it('leaves the voice or the riff of the one before alone, and brings another one', () => {
    const count = { voice: 0, riff: 0 };
    for (let seed = 1; seed <= 30; seed++) {
      const evening = new FakeEvening(night(seed));
      evening.start();
      while (evening.nowS < 1200) {
        evening.goOn(4);
        const { beat } = momentOf(evening);
        const { chapters, lines } = evening.state;
        const { turn, number } = chapterAt(evening.state, beat);
        if (number === 0 || beat < turn[0] || beat >= turn[1]) continue;
        const { hand } = chapters[number - 1]!;
        const { stack } = lineAt({ lines }, beat);
        const layer = (['voice', 'riff'] as const).find((each) =>
          hand[each].includes(stack[each]!),
        );
        if (!layer) continue;
        const other = evening.fork();
        other.tap({ type: 'guest' });
        expect(isGuest(evening.state, stack[layer]!, beat)).toBe(false);
        const { holds } = other.state;
        expect(holds.filter(({ sound }) => sound === null)).toEqual([]);
        count[layer]++;
      }
    }
    expect(Math.min(count.voice, count.riff)).toBeGreaterThan(3);
  });
});

describe('Guest, tapped in the bars before the next variation', () => {
  it('is of another song than the variation in which it comes in', () => {
    let count = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const evening = new FakeEvening(night(seed));
      evening.start();
      while (evening.nowS < 900) {
        evening.goOn(3);
        const { beat } = momentOf(evening);
        const { from } = nextVariation(evening.state, beat);
        if (from - beat > 14) continue;
        const other = evening.fork();
        other.tap({ type: 'guest' });
        const asked = other.state.asked.find(({ tap }) => tap.type === 'guest');
        if (!asked || asked.from < from) continue;
        const { sound } = other.state.holds.find(({ layer }) => layer === asked.layer)!;
        expect(isGuest(other.state, sound!, asked.from)).toBe(true);
        count++;
      }
    }
    expect(count).toBeGreaterThan(100);
  });
});

describe('Guest, tapped one bar before the tempo changes', () => {
  it('comes after the echo of the old key', () => {
    let [count, answered] = [0, 0];
    for (let seed = 1; seed <= 30; seed++) {
      const evening = new FakeEvening(night(seed));
      evening.start();
      while (evening.nowS < 1500) {
        const { bar: soonest } = momentOf(evening);
        const hinge = phrasesOf(evening.state).find(
          ({ kind, from }) => kind === 'hinge' && from - 4 > soonest,
        );
        if (!hinge) {
          evening.goOn(10);
          continue;
        }
        goUpTo(evening, hinge.from - 4);
        const { bar } = momentOf(evening);
        const other = evening.fork();
        other.tap({ type: 'guest' });
        count++;
        const from = other.state.asked.find(({ tap }) => tap.type === 'guest')?.from;
        if (from === undefined) continue;
        answered++;
        const echo = hinge.ending === 'throw' ? 8 : 0;
        const isAfterIt = from >= hinge.from + hinge.beats + echo;
        expect(from === bar || isAfterIt, `${bar}: ${from}`).toBe(true);
      }
    }
    expect(count).toBeGreaterThan(40);
    expect(answered).toBeGreaterThan(0.8 * count);
  });
});

describe('the grid with the loops of a layer', () => {
  const random = seededRandom(5);
  const rows = moments(night(40000), 300, random).flatMap((moment) => {
    const { bar, evening } = moment;
    if (isBetween(evening.state, bar)) return [];
    const layer = PAD_LAYERS[Math.floor(PAD_LAYERS.length * random())]!;
    return [{ moment, layer, row: loopsFor(evening.state, layer, moment, evening) }];
  });

  it('has the hand first, what sounds, and up to six more of the same style', () => {
    expect(rows.length).toBeGreaterThan(200);
    const others: number[] = [];
    for (const { moment, layer, row } of rows) {
      const { state } = moment.evening;
      const { hand, style } = chapterAt(state, moment.beat);
      const own = new Set(
        isInBed(layer) ? hand.beds.map((bed) => bedOf(pack, bed)[layer]) : hand[layer],
      );
      expect(new Set(row).size).toBe(row.length);
      expect(new Set(row.slice(0, own.size))).toEqual(own);
      const sound = lineAt(state, moment.beat).stack[layer];
      if (sound) expect(row).toContain(sound);
      const more = row.filter((id) => !own.has(id) && id !== sound);
      others.push(more.length);
      for (const id of more) {
        expect(pack.loops.get(id)).toMatchObject({ layer, style });
        expect(canBringIn(state, { type: 'loop', sound: id }, moment.evening, moment)).toBe(true);
      }
    }
    expect(most(others)).toBe(6);
  });

  it('brings in exactly the one that is tapped, and the bed that it fits', () => {
    let [count, answered] = [0, 0];
    for (const { moment, layer, row } of rows) {
      const { bar, beat, evening } = moment;
      const sound = row.at(-1);
      if (!sound || lineAt(evening.state, beat).stack[layer] === sound) continue;
      if (evening.state.asked.length) continue;
      count++;
      const heard = heardAfter(moment, { type: 'loop', sound }, 30);
      const from = firstBeat(bar, (at) => soundsAt(heard, at)[layer] === sound);
      if (from > bar + 12) continue;
      answered++;
      const { bed } = lineAt(evening.state, from);
      if (isInBed(layer)) expect(bedOf(pack, bed)[layer]).toBe(sound);
      else expect(fitsOver(pack, sound, bed)).toBe(true);
    }
    expect(count).toBeGreaterThan(120);
    expect(answered).toBeGreaterThan(0.95 * count);
  });

  it('keeps its order while nothing changes', () => {
    const evening = new FakeEvening(night(3));
    evening.start();
    evening.goOn(40);
    const moment = momentOf(evening);
    const row = () => loopsFor(evening.state, 'kick', momentOf(evening), evening);
    const before = row();
    evening.tap({ type: 'browse', step: 1 });
    expect(row()).toEqual(before);
    expect(moment.beat).toBeGreaterThan(0);
  });
});

describe('a bed that was tapped in', () => {
  const nights = Array.from({ length: 15 }, (_, i) => {
    const evening = new FakeEvening(night(90 + i));
    evening.start();
    return evening;
  });
  /** Half an hour in which the listener does this again as soon as it is over. */
  const listenedTo = (evening: FakeEvening, layers: readonly PadLayer[], isWished: boolean) => {
    while (evening.nowS < 1800) {
      const { beat } = momentOf(evening);
      // Taps in the echo itself are another matter: then something has to sound at once.
      const isNearChange = [0, 8, 16].some((ahead) => isBetween(evening.state, beat + ahead));
      for (const layer of layers) {
        const isHeld = evening.state.holds.some(
          (hold) => hold.layer === layer && hold.until > beat,
        );
        const isRight = isIn(evening.state, layer, beat) === isWished;
        if (isNearChange || (isHeld && isRight)) continue;
        evening.tap({ type: 'layer', layer });
        // Out and in again: only so the DJ knows that it is wanted.
        if (isRight) evening.tap({ type: 'layer', layer });
      }
      evening.goOn(5);
    }
    return nightFrom(evening, 29);
  };
  const changes = (night: ReturnType<typeof nightFrom>) => night.heard.tempo.length - 1;

  it.each([
    ['bass and band are held', ['bass', 'band'], true],
    ['all drums are out', ['kick', 'snare', 'hats', 'perc'], false],
  ] as const)('never plays over the echo of the old key while %s', (_, layers, isWished) => {
    const heard = nights.map((night) => listenedTo(night.fork(), layers, isWished));
    expect(heard.reduce((sum, night) => sum + changes(night), 0)).toBeGreaterThan(20);
    expect(heard.flatMap(newKeysOverEcho)).toEqual([]);
  });
});

describe('the same evening twice', () => {
  /** Ten minutes with the taps of one listener. */
  function listenedTo(seed: number) {
    const random = seededRandom(seed);
    const evening = new FakeEvening(night(seed));
    evening.start();
    while (evening.nowS < 600) {
      evening.goOn(20 * random());
      evening.tap(anyTap(evening.state, random));
    }
    return evening;
  }

  it('gives the same scores for the same seed and the same taps', () => {
    expect(listenedTo(6).scores).toEqual(listenedTo(6).scores);
    expect(listenedTo(7).scores).not.toEqual(listenedTo(6).scores);
  });

  it('changes nothing before the beat on which a tap counts, for 1,000 taps', () => {
    const random = seededRandom(6);
    for (const moment of moments(night(50000), 1000, random)) {
      const { evening, beat, bar } = moment;
      const tap = anyTap(evening.state, random);
      const before = heardIn(evening.scores);
      const after = heardAfter(moment, tap, 0);
      const line = tap.type === 'drop' ? bar : beat;
      for (let at = Math.max(0, beat - 40); at < line; at++)
        expect(soundsAt(after, at)).toEqual(soundsAt(before, at));
      for (const each of before.tempo)
        if (each.beat < line) expect(after.tempo).toContainEqual(each);
    }
  });
});
