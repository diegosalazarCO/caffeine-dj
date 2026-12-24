import { describe, expect, it } from 'vitest';
import { NODES, Pendulum, Spring, type Pull } from './swing.ts';

const LONG = 200;
const HANGS: Pull = {
  ...{ x: 0, y: 0, outX: 0, outY: 1, awayX: 1, awayY: 0 },
  ...{ push: 0, gravity: 6000, damping: 1.7 },
};
const run = (pendulum: Pendulum, pull: Pull, seconds: number, look = () => {}) => {
  for (let i = 0; i < seconds * 120; i++) {
    pendulum.step(pull, 1 / 120);
    look();
  }
};

describe('Spring', () => {
  it('goes past its aim once and then stays there', () => {
    const spring = new Spring(2.6, 0.42);
    let furthest = 0;
    for (let i = 0; i < 240; i++) {
      spring.step(1, 1 / 120);
      furthest = Math.max(furthest, spring.at);
    }
    expect(furthest).toBeGreaterThan(1.1);
    expect(furthest).toBeLessThan(1.35);
    expect(spring.at).toBeCloseTo(1, 2);
  });
});

describe('Pendulum', () => {
  it('hangs down, and never reaches further than it is long', () => {
    const pendulum = new Pendulum(LONG);
    pendulum.drop(HANGS);
    const reach = () => Math.hypot(pendulum.x[NODES - 1]!, pendulum.y[NODES - 1]!);
    run(pendulum, { ...HANGS, damping: 10 }, 4);
    expect(pendulum.y[NODES - 1]).toBeGreaterThan(0.97 * LONG);
    // A push at the pace of its own swing throws it the furthest.
    const paceS = 2 * Math.PI * Math.sqrt(LONG / HANGS.gravity);
    for (let i = 0; i < 6; i++) {
      run(pendulum, { ...HANGS, push: 6000 }, 0.1, () => expect(reach()).toBeLessThan(1.05 * LONG));
      run(pendulum, HANGS, paceS - 0.1, () => expect(reach()).toBeLessThan(1.05 * LONG));
    }
  });

  it('hangs on the left of a leg as it does on the right', () => {
    const [right, left] = [new Pendulum(LONG), new Pendulum(LONG, -1)];
    for (const [pendulum, side] of [
      [right, 1],
      [left, -1],
    ] as const) {
      pendulum.drop(HANGS);
      run(pendulum, { ...HANGS, awayX: side, push: 6000 }, 0.3);
      run(pendulum, { ...HANGS, awayX: side }, 0.4);
    }
    right.x.forEach((x, n) => expect(left.x[n]).toBeCloseTo(-x, 6));
  });

  it('comes to rest within a second and a half once the music stops', () => {
    const pendulum = new Pendulum(LONG);
    pendulum.drop(HANGS);
    run(pendulum, { ...HANGS, push: 6000 }, 0.2);
    expect(pendulum.speed).toBeGreaterThan(50);
    run(pendulum, { ...HANGS, damping: 10 }, 1.5);
    expect(pendulum.speed).toBeLessThan(3);
  });
});
