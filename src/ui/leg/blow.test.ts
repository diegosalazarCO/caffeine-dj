// Ears may say what gives a limb a blow, apart from what its cables show (`Ears.blow`): in a film a note comes into the
// body after it has sounded in the score, and a kick still pushes the limb on the beat. Ears that say nothing of it,
// as those of the player, are asked as ever.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Figure } from './figure.ts';
import { ONE_LEG } from './one-leg.ts';
import { Spring } from './swing.ts';
import { MAC, play, Strikes } from './testing.ts';

/** One strike in a passage that is not full, so that it counts by less than it is. */
class Calm extends Strikes {
  override thrill(): number {
    return 0.5;
  }
}

/** Such a strike, of which the blow comes so long before it is seen at the top of the limb. */
class Early extends Calm {
  private readonly earlyS: number;

  constructor(earlyS: number) {
    super();
    this.earlyS = earlyS;
  }

  override level(voice: number, agoS: number): number {
    return super.level(voice, agoS + this.earlyS);
  }

  blow(voice: number, agoS: number): number {
    return super.level(voice, agoS);
  }
}

/** Such a strike that gives no blow at all. */
class Soft extends Calm {
  blow(): number {
    return 0;
  }
}

/** The figure as it stands after a second of these ears, and when and how hard its limb was pushed. */
function played(ears: Strikes) {
  const push = vi.spyOn(Spring.prototype, 'push');
  const figure = new Figure(MAC, ONE_LEG);
  const pushedS: number[] = [];
  let pushes = 0;
  play(figure, ears, 1, (nowS) => {
    const now = push.mock.calls.filter(([speed]) => speed > 0).length;
    if (now > pushes) pushedS.push(nowS);
    pushes = now;
  });
  const speeds = push.mock.calls.map(([speed]) => speed).filter((speed) => speed > 0);
  push.mockRestore();
  return {
    ...{ points: figure.scene.points.slice(), styles: figure.scene.styles.slice() },
    pushedS,
    speeds,
  };
}

afterEach(() => vi.restoreAllMocks());

describe('the blow of a kick', () => {
  it('is what the cables show, for ears that say nothing else: the limb of the player moves as ever', () => {
    const plain = played(new Calm());
    const same = played(new Early(0));
    expect(plain.pushedS.length).toBeGreaterThan(0);
    expect(same.pushedS).toEqual(plain.pushedS);
    expect(same.speeds).toEqual(plain.speeds);
    expect(same.points).toEqual(plain.points);
    expect(same.styles).toEqual(plain.styles);
  });

  it('pushes the limb when the ears say so, however late the note is seen', () => {
    const plain = played(new Calm());
    const early = played(new Early(0.4));
    expect(early.pushedS).toEqual(plain.pushedS);
    expect(Math.max(...early.pushedS)).toBeLessThan(0.1);
    // And as hard as the passage lets it count: less than a strike in a full one.
    expect(early.speeds).toEqual(plain.speeds);
    const sum = (speeds: readonly number[]) => speeds.reduce((a, b) => a + b, 0);
    expect(sum(early.speeds)).toBeLessThan(0.9 * sum(played(new Strikes()).speeds));
  });

  it('does not push it when the ears give none, though the note runs down the cables', () => {
    const soft = played(new Soft());
    expect(soft.pushedS).toEqual([]);
    expect(soft.styles).toEqual(played(new Calm()).styles);
  });
});
