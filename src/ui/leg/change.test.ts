import { describe, expect, it } from 'vitest';
import { Change } from './change.ts';

const PICTURE_MS = 1000 / 60;
/** What there is in every picture from one moment to another. */
function watch(change: Change<string>, fromMs: number, toMs: number) {
  const seen: { nowMs: number; shown: string; way: number }[] = [];
  for (let nowMs = fromMs; nowMs <= toMs; nowMs += PICTURE_MS) {
    const before = { shown: change.shown, way: change.way };
    change.step(nowMs);
    seen.push({ nowMs, shown: change.shown, way: change.way });
    // Whoever draws has to go on until all of the last one is there.
    expect(change.runs || change.way === 1).toBe(true);
    // The same figure never jumps, and another one only comes once this one has gone.
    if (before.shown === change.shown) expect(Math.abs(change.way - before.way)).toBeLessThan(0.1);
    else expect([before.way > 1.9, change.way]).toEqual([true, 0]);
  }
  return seen;
}
/** When all of a figure is there. */
const wholeMs = (seen: ReturnType<typeof watch>, name: string) =>
  seen.find(({ shown, way }) => shown === name && way === 1)?.nowMs;
const shownIn = (seen: ReturnType<typeof watch>) => [...new Set(seen.map(({ shown }) => shown))];

describe('a change of figures', () => {
  it('is over in time for the beat, on which the next one begins to come', () => {
    const change = new Change<string>('one', 0);
    change.send('two', 1000, 3000);
    expect(change.runs).toBe(true);
    const seen = watch(change, 1000, 5000);
    const first = seen.findIndex(({ shown }) => shown === 'two');
    // Until then the one goes, without a step back, and most of it at the end.
    const goes = seen.slice(0, first).map(({ way }) => way);
    expect(goes[0]).toBe(1);
    expect(goes[Math.round(first / 2)]).toBeLessThan(1.3);
    expect(goes.at(-1)).toBeGreaterThan(1.95);
    expect(goes).toEqual([...goes].sort((a, b) => a - b));
    // The next one is made while there is nothing to see, for which a phone may need three pictures.
    expect(3000 - seen[first]!.nowMs).toBeGreaterThan(3 * PICTURE_MS);
    for (const { nowMs, way } of seen.slice(first)) if (nowMs <= 3000) expect(way).toBe(0);
    const comes = seen.slice(first).map(({ way }) => way);
    expect(comes).toEqual([...comes].sort((a, b) => a - b));
    expect(wholeMs(seen, 'two')).toBeLessThan(3700);
    expect(change.runs).toBe(false);
    expect(change.thereS(5000)).toBeCloseTo(2);
  });

  it('does not begin when there is too little time left for the one that is there to go', () => {
    const change = new Change<string>('one', 0);
    change.send('two', 1000, 1500);
    expect(change.runs).toBe(false);
    change.send('two', 1000, 1550);
    expect(change.runs).toBe(true);
  });

  it('needs no beat after a tap, and takes less than a second and a half', () => {
    const change = new Change<string>('one', 0);
    change.choose('two', 5000);
    expect(wholeMs(watch(change, 5000, 7000), 'two')).toBeLessThan(6300);
  });

  it('does not keep a listener waiting for the beat of the DJ', () => {
    const change = new Change<string>('one', 0);
    change.send('two', 1000, 5000);
    watch(change, 1000, 2500);
    change.choose('two', 2500);
    expect(wholeMs(watch(change, 2500, 5000), 'two')).toBeLessThan(3800);
  });

  it('is taken back when a listener chooses the figure that was about to go', () => {
    const change = new Change<string>('one', 0);
    change.send('two', 1000, 3000);
    expect(watch(change, 1000, 2500).at(-1)!.way).toBeGreaterThan(1.5);
    change.choose('one', 2500);
    // The page may say so again, for example because its size changes.
    const seen = watch(change, 2500, 2800);
    change.choose('one', 2800);
    seen.push(...watch(change, 2800, 5000));
    expect(shownIn(seen)).toEqual(['one']);
    expect(wholeMs(seen, 'one')).toBeLessThan(3200);
    expect(change.thereS(5000)).toBe(5);
  });

  it('is called off by the DJ from wherever it is, but not if a listener wanted it', () => {
    const change = new Change<string>('one', 0);
    change.send('two', 1000, 3000);
    watch(change, 1000, 2600);
    change.callOff(2600);
    const seen = watch(change, 2600, 5000);
    expect(shownIn(seen)).toEqual(['one']);
    expect(wholeMs(seen, 'one')).toBeLessThan(3300);
    // So the next moment that fits will do.
    expect(change.thereS(5000)).toBe(5);

    change.choose('two', 5000);
    watch(change, 5000, 5200);
    change.callOff(5200);
    expect(watch(change, 5200, 7000).at(-1)).toMatchObject({ shown: 'two', way: 1 });
    change.callOff(7000);
    expect(change).toMatchObject({ shown: 'two', way: 1, runs: false });
  });

  it('brings the figure that a listener chose last, and nothing of the DJ in between', () => {
    const change = new Change<string>('one', 0);
    change.choose('two', 1000);
    const seen = watch(change, 1000, 1200);
    change.send('four', 1200, 3000);
    change.choose('three', 1200);
    seen.push(...watch(change, 1200, 4000));
    expect(shownIn(seen)).toEqual(['one', 'three']);
    expect(wholeMs(seen, 'three')).toBeLessThan(2300);
  });

  it('lets a figure that is only just coming in arrive before it goes', () => {
    const change = new Change<string>('one', 0);
    change.choose('two', 1000);
    const seen = watch(change, 1000, 1800);
    expect(change.shown).toBe('two');
    expect(change.way).toBeLessThan(0.9);
    change.choose('one', 1800);
    seen.push(...watch(change, 1800, 5000));
    const ways = seen.filter(({ shown }) => shown === 'two').map(({ way }) => way);
    expect(Math.min(...ways.map((way) => Math.abs(way - 1)))).toBeLessThan(0.01);
    expect(change).toMatchObject({ shown: 'one', way: 1 });
  });

  it('does nothing for the figure that is there', () => {
    const change = new Change<string>('one', 0);
    change.choose('one', 1000);
    change.send('one', 1000, 3000);
    expect(change.runs).toBe(false);
    expect(change.thereS(9000)).toBe(9);
  });

  it('is over when a page comes back that was away meanwhile', () => {
    const change = new Change<string>('one', 0);
    change.send('two', 1000, 3000);
    change.step(60_000);
    expect(change).toMatchObject({ shown: 'two', way: 1, runs: false });
  });

  it('happens at once for those who asked for less movement, also in the middle of one', () => {
    const change = new Change<string>('one', 0);
    change.send('two', 1000, 3000);
    watch(change, 1000, 2500);
    change.put('three', 2500);
    expect(change).toMatchObject({ shown: 'three', way: 1, runs: false });
    // It is there from now on, and stays so however often somebody says it.
    change.put('three', 2550);
    expect(change.thereS(3500)).toBe(1);
    change.step(2600);
    expect(change).toMatchObject({ shown: 'three', way: 1 });
  });
});
