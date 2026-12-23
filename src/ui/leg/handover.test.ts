import { describe, expect, it } from 'vitest';
import { Handover, RUN } from './handover.ts';

const LONG = 1000;
/** Cables that go over one after the other, each with a plug or without one. */
const cables = (count: number, plug = 20) =>
  Array.from({ length: count }, (_, i) => ({ order: i / (count - 1), long: LONG, plug }));

/** Goes through a mix, or only through a part of it, and looks after each step. */
function mix(
  handover: Handover,
  mixS: number,
  {
    look = () => {},
    perSecond = 60,
    until = 1,
  }: Partial<Record<'perSecond' | 'until', number>> & {
    look?: () => void;
  } = {},
): void {
  for (let i = 0; i <= until * mixS * perSecond; i++) {
    handover.step(Math.max(1e-6, i / (mixS * perSecond)), 1 / perSecond);
    look();
  }
}
const running = (handover: Handover) =>
  Array.from(handover.heads, (_, i) => i).filter((i) => handover.runs(i));
/** On which cables somebody sees a plug. At the very ends of a run it is not open yet, or no more. */
const seen = (handover: Handover) =>
  running(handover).filter((i) => handover.heads[i]! > 100 && handover.heads[i]! < LONG - 100);

describe('Handover', () => {
  it('always has a plug under way, so that a still picture shows the mix too, but never many', () => {
    const handover = new Handover(cables(10));
    const counts: number[] = [];
    mix(handover, 16, { look: () => counts.push(running(handover).length) });
    // All but the first and the last picture.
    expect(Math.min(...counts.slice(1, -1))).toBeGreaterThan(0);
    expect(Math.max(...counts)).toBe(2);
  });

  it('never breaks the first and the last cable at a time, which are the outline', () => {
    const handover = new Handover(cables(10));
    mix(handover, 8, { look: () => expect(handover.runs(0) && handover.runs(9)).toBe(false) });
  });

  it('is done with every cable when the mix is over, so that none has to jump to the next song', () => {
    for (const mixS of [2, 8, 30]) {
      const handover = new Handover(cables(6));
      mix(handover, mixS);
      for (let i = 0; i < 6; i++) {
        expect(handover.crossedAt(i, LONG)).toBe(1);
        expect(handover.widthAt(i, LONG)).toBe(1);
      }
    }
  });

  it('runs down the cable, and what is behind it belongs to the next song', () => {
    const handover = new Handover(cables(2));
    mix(handover, 20, { until: 0.5 * RUN });
    expect(seen(handover)).toEqual([0]);
    expect(handover.heads[0]).toBeGreaterThan(0.4 * LONG);
    expect(handover.heads[0]).toBeLessThan(0.65 * LONG);
    expect(handover.crossedAt(0, 0.1 * LONG)).toBe(1);
    expect(handover.crossedAt(0, 0.9 * LONG)).toBe(0);
  });

  it('makes the cables of the old song thin, and each new one has its full width again', () => {
    const handover = new Handover(cables(4));
    mix(handover, 10, { until: 0.5 });
    expect(handover.widthAt(0, 0.5 * LONG)).toBe(1);
    expect(handover.widthAt(3, 0.5 * LONG)).toBeCloseTo(0.5, 5);
  });

  it('jumps nowhere, neither in width nor in what a place belongs to', () => {
    const handover = new Handover([...cables(4), { order: 0.4, long: LONG, plug: 0 }]);
    const places = [0, 300, 700, LONG];
    const read = () =>
      handover.heads.reduce<number[]>(
        (all, _, i) => [...all, ...places.map((place) => handover.crossedAt(i, place))],
        [],
      );
    let before = read();
    const look = () => {
      const now = read();
      now.forEach((value, i) => expect(Math.abs(value - before[i]!)).toBeLessThan(0.25));
      before = now;
    };
    mix(handover, 8, { look });
  });

  it('is at the same place at every speed of the screen', () => {
    const [slow, fast] = [30, 120].map((perSecond) => {
      const handover = new Handover(cables(5));
      mix(handover, 6, { perSecond, until: 0.4 });
      return handover.heads;
    });
    slow!.forEach((head, i) => expect(head).toBeCloseTo(fast![i]!, 6));
  });

  it('stays where it is while the music rests', () => {
    const handover = new Handover(cables(5));
    mix(handover, 6, { until: 0.3 });
    handover.step(0.3, 1 / 60);
    const before = [...handover.heads];
    for (let i = 0; i < 60; i++) handover.step(0.3, 1 / 60);
    expect([...handover.heads]).toEqual(before);
    expect(handover.isStill).toBe(true);
  });

  it('waits when the mix turns out to be less far than it has shown, as after a pause', () => {
    const handover = new Handover(cables(5));
    mix(handover, 10, { until: 0.44 });
    const before = [...handover.heads];
    for (let mixed = 0.38; mixed < 0.44; mixed += 1 / 600) {
      handover.step(mixed, 1 / 60);
      expect([...handover.heads]).toEqual(before);
      expect(handover.isStill).toBe(true);
    }
    handover.step(0.45, 1 / 60);
    handover.heads.forEach((head, i) => expect(head).toBeGreaterThanOrEqual(before[i]!));
    expect([...handover.heads]).not.toEqual(before);
  });

  it('shows the rest quickly if a mix ends early, and is then ready for the next one', () => {
    const handover = new Handover(cables(5));
    mix(handover, 10, { until: 0.6 });
    handover.step(0, 1 / 60);
    expect(handover.isStill).toBe(false);
    const last = [];
    for (let i = 0; i < 60; i++) {
      last.push(handover.heads[4]!);
      handover.step(0, 1 / 60);
    }
    // The last cable has also gone over, with its plug.
    expect(last.some((head) => head > 0.3 * LONG && head < 0.7 * LONG)).toBe(true);
    expect(handover.isStill).toBe(true);
    for (let i = 0; i < 5; i++) {
      expect(handover.crossedAt(i, 0)).toBe(0);
      expect(handover.widthAt(i, 0)).toBe(1);
    }
  });

  it('says once of each plug that it has arrived, one after the other', () => {
    const handover = new Handover([...cables(4), { order: 0.5, long: LONG, plug: 0 }]);
    const landed: number[] = [];
    mix(handover, 8, {
      look: () => handover.landed.forEach((has, cable) => has && landed.push(cable)),
    });
    expect(landed).toEqual([0, 1, 2, 3]);
  });

  it('begins anew with the next mix, though the page was away in between', () => {
    const handover = new Handover(cables(5));
    handover.step(0.1, 1 / 60, 'saints');
    handover.step(0.87, 1 / 60, 'saints');
    handover.step(0.12, 1 / 60, 'toccata');
    expect(handover.isStill).toBe(true);
    expect(running(handover)).toEqual([0]);
    expect(handover.crossedAt(4, 0)).toBe(0);
  });

  it('lets no plug arrive that nobody has seen, as when the page is turned in the middle of a mix', () => {
    const handover = new Handover(cables(5));
    handover.step(0.7, 1 / 60);
    expect(handover.crossedAt(0, LONG)).toBe(1);
    expect([...handover.landed]).toEqual([0, 0, 0, 0, 0]);
  });
});
