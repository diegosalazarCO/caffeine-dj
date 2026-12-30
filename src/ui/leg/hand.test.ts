import { describe, expect, it } from 'vitest';
import type { Point } from '../lib/pad.ts';
import { STILL, type Movement } from './dance.ts';
import { Figure } from './figure.ts';
import { HAND } from './hand.ts';
import type { Cable } from './lay.ts';
import { SHEET } from './ribbon.ts';
import { PARTS, PIECE, STYLE } from './scene.ts';
import {
  SharedDance,
  extentOf,
  laidIn,
  MAC,
  marksOf,
  placeIn,
  play,
  posed,
  ROOMS,
  Strikes,
  type Mark,
} from './testing.ts';

const [ARM, , INDEX, MIDDLE, RING, PINKY, THUMB, CIGARETTE] = HAND.limbs.keys();
type Room = (typeof ROOMS)[number];
/** Where a place of the drawing is in a room, in pixels. */
const inRoom = (room: Room, { x, y }: Point) => {
  const { stand } = HAND.bodiesIn(room)[0]!;
  return { x: stand.x + (x / SHEET) * stand.scale, y: stand.y + (y / SHEET) * stand.scale };
};
const centimetreIn = (room: Room) => HAND.bodiesIn(room)[0]!.stand.scale;
const far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** What makes the posture, in pixels of the picture that the hand was drawn after, and the limb that has it. */
const LANDMARKS: Readonly<Record<string, Point & { readonly limb: number }>> = {
  'the knuckle of the index finger': { limb: INDEX!, x: 488, y: 612 },
  'the joint of the index finger': { limb: INDEX!, x: 685, y: 507 },
  'the tip of its nail': { limb: INDEX!, x: 910, y: 560 },
  'the ring': { limb: MIDDLE!, x: 672, y: 590 },
  'the joint of the middle finger': { limb: MIDDLE!, x: 755, y: 571 },
  'the tip of the nail on the middle finger': { limb: MIDDLE!, x: 986, y: 667 },
  'the joint of the ring finger': { limb: RING!, x: 780, y: 663 },
  'the tip of the nail on the ring finger': { limb: RING!, x: 879, y: 850 },
  'the tip of the nail on the little finger': { limb: PINKY!, x: 778, y: 895 },
  'the tip of the thumb': { limb: THUMB!, x: 821, y: 790 },
  'the inner side of the wrist': { limb: ARM!, x: 586, y: 1077 },
  'the outer side of the wrist': { limb: ARM!, x: 331, y: 1003 },
  'the end of the cigarette on the left': { limb: CIGARETTE!, x: 894, y: 337 },
  'the end of the cigarette on the right': { limb: CIGARETTE!, x: 933, y: 353 },
  'the top of the smoke': { limb: CIGARETTE!, x: 982, y: 147 },
  'the tip of the large jack': { limb: ARM!, x: 75, y: 1645 },
  'the tip of the uppermost jack': { limb: ARM!, x: 30, y: 1433 },
};
/** Everything that is drawn of a hand, for each of its limbs. */
function marksByLimb(figure: Figure): Mark[][] {
  const limbOf = new Map<number, number>();
  figure['limbs'].forEach(({ cables, plugs }, limb) => {
    for (const { id } of cables) limbOf.set(id, limb);
    plugs.parts.forEach((_, i) => limbOf.set(plugs.firstStyle + i, limb));
  });
  const marks: Mark[][] = HAND.limbs.map(() => []);
  for (const mark of marksOf(figure.scene)) marks[limbOf.get(mark.style)!]!.push(mark);
  return marks;
}

/** Where the tips of some limbs are, one after the other: of a nail or of a jack. */
const tipsOf = (figure: Figure, limbs: readonly (number | undefined)[]) =>
  limbs.flatMap((limb) =>
    figure['limbs'][limb!]!['body'].toes.map(({ x, y, alongX, alongY }) => ({
      x: x + alongX,
      y: y + alongY,
    })),
  );
/** The burning end of the cigarette: that of the cable that draws its edge. */
const burningIn = (figure: Figure) => {
  const [paper] = figure['limbs'][CIGARETTE!]!.outline;
  return placeIn(figure.scene, paper, paper.rows.length - 1);
};
const FINGERS = [INDEX, MIDDLE, RING, PINKY];

describe('the hand', () => {
  it.each(ROOMS)('has the proportions and the posture of the drawing on $on', (room) => {
    const marks = marksByLimb(new Figure(room, HAND));
    for (const [name, place] of Object.entries(LANDMARKS)) {
      const at = inRoom(room, place);
      const beside = extentOf(marks[place.limb]!.map((mark) => far(mark, at) - mark.half)).from;
      expect(beside / centimetreIn(room), name).toBeLessThan(0.7);
    }
  });

  it('burns below the names of the songs on an upright page, and else is as large as it can be', () => {
    for (const room of ROOMS) {
      const { y } = inRoom(room, LANDMARKS['the end of the cigarette on the left']!);
      // Where the lines end that name the songs, at the most.
      const names = 2 * room.handle - room.height - 68;
      if (room.height > room.width) expect(y, room.on).toBeGreaterThan(names - 0.01);
      else expect(y, room.on).toBeLessThan(0.16 * room.height);
    }
  });

  it('has a long nail on each finger that shows its end, and five jacks where the arm ends', () => {
    const { styles, pieces } = new Figure(MAC, HAND).scene;
    const kinds = Array.from(
      { length: pieces.length / PIECE },
      (_, i) => styles[pieces[i * PIECE + 1]! * STYLE],
    );
    expect(kinds.filter((kind) => kind === PARTS.nail)).toHaveLength(4);
    expect(kinds.filter((kind) => kind === PARTS.grip)).toHaveLength(5);
    expect(kinds.filter((kind) => kind === PARTS.knob)).toHaveLength(1);
    const sizes = HAND.bodiesIn(MAC)[ARM!]!.shape.tips.map(({ size }) => size);
    expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
  });

  /** The loudest music on a Mac. All tests that only look at it share this dance. */
  const loud = new SharedDance(new Figure(MAC, HAND), (figure, look) =>
    play(figure, new Strikes(0.5), 4, look),
  );

  {
    const { figure } = loud;
    const all = () => [...tipsOf(figure, [...FINGERS, ARM]), burningIn(figure)];
    const rest = all();
    const moved = loud.watch({ most: 0 }, (notes) => {
      notes.most = Math.max(notes.most, ...all().map((tip, i) => far(tip, rest[i]!)));
    });
    it('keeps its posture in the loudest music', () => {
      expect(moved().most / centimetreIn(MAC)).toBeLessThan(3);
    });
  }

  /** How far some places of the hand go in one movement, in centimetres. */
  const movedBy = (movement: Partial<Movement>, places: (figure: Figure) => readonly Point[]) => {
    const [rest, moved] = [{}, movement].map((each) => places(posed(MAC, each, HAND)));
    return moved!.map((place, i) => far(place, rest![i]!) / centimetreIn(MAC));
  };

  it('sways at the wrist, with its fingers and the cigarette, and leaves the arm where it is', () => {
    const above = movedBy({ roll: 1 }, (figure) => [...tipsOf(figure, FINGERS), burningIn(figure)]);
    expect(extentOf(above).from).toBeGreaterThan(0.3);
    expect(extentOf(movedBy({ roll: 1 }, (figure) => tipsOf(figure, [ARM]))).to).toBeLessThan(1e-9);
  });

  it('nods with the cigarette on the beat, and with no finger', () => {
    expect(movedBy({ nod: 1 }, (figure) => [burningIn(figure)])[0]).toBeGreaterThan(0.5);
    expect(extentOf(movedBy({ nod: 1 }, (figure) => tipsOf(figure, FINGERS))).to).toBeLessThan(
      1e-9,
    );
  });

  it('taps with all four fingers and throws up the cigarette when a sound strikes', () => {
    const figure = new Figure(MAC, HAND);
    const all = () => [...tipsOf(figure, FINGERS), burningIn(figure)];
    const rest = all();
    const most = rest.map(() => 0);
    // Nothing moves here but by the sound.
    play(
      figure,
      new Strikes(0.5),
      2,
      () => all().forEach((tip, i) => (most[i] = Math.max(most[i]!, far(tip, rest[i]!)))),
      { movementAt: () => ({ ...STILL, energy: 1 }) },
    );
    // The two that hold the cigarette only press a little.
    const [index, middle, ring, pinky, burning] = most.map((moved) => moved / centimetreIn(MAC));
    for (const holds of [index, middle]) expect(holds).toBeGreaterThan(0.1);
    for (const taps of [ring, pinky]) expect(taps).toBeGreaterThan(0.3);
    expect(burning).toBeGreaterThan(0.15);
  });

  {
    const { figure } = loud;
    const bent = loud.watch(
      HAND.limbs.map(() => ({ least: Infinity, most: -Infinity })),
      (notes) =>
        notes.forEach((limb, i) => {
          const { flex = 0 } = figure['limbs'][i]!['bend'];
          limb.least = Math.min(limb.least, flex);
          limb.most = Math.max(limb.most, flex);
        }),
    );
    it('bends no limb further than it says, as the canvas is made for that', () => {
      // A spring goes a little beyond.
      const beyond = 0.6;
      HAND.limbs.forEach(({ steps }, i) => {
        const { least, most } = bent()[i]!;
        const says = extentOf(steps.furthest.map((bend) => bend.flex ?? 0));
        expect(least, `limb ${i}`).toBeGreaterThan(says.from - beyond);
        expect(most, `limb ${i}`).toBeLessThan(says.to + beyond);
      });
    });
  }

  {
    const { figure } = loud;
    const edgeOf = (of: Figure, limb: number) => of['limbs'][limb]!.outline[0];
    const at = (of: Figure, limb: number, i: number) => placeIn(of.scene, edgeOf(of, limb), i);
    const [paper, finger] = [edgeOf(figure, CIGARETTE!), edgeOf(figure, MIDDLE!)];
    const pairs = [...paper.rows.keys()].flatMap((i) => [...finger.rows.keys()].map((k) => [i, k]));
    const apart = (of: Figure, [i, k]: readonly number[]) =>
      far(at(of, CIGARETTE!, i!), at(of, MIDDLE!, k!)) / centimetreIn(MAC);
    const held = pairs.reduce((a, b) => (apart(figure, b) < apart(figure, a) ? b : a));
    const atRest = apart(figure, held);
    const dancing = loud.watch({ furthest: 0 }, (notes) => {
      notes.furthest = Math.max(notes.furthest, apart(figure, held));
    });
    it('never lets go of the cigarette', () => {
      expect(atRest).toBeLessThan(0.2);
      expect(dancing().furthest).toBeLessThan(0.4);

      // It goes with the fingers and with the wrist, to the same place and not only near it.
      for (const movement of [{ slowNod: 1 }, { roll: 1 }]) {
        const [there, along] = movedBy(movement, (of) => [
          at(of, CIGARETTE!, held[0]!),
          at(of, MIDDLE!, held[1]!),
        ]);
        expect(along).toBeGreaterThan(0.1);
        expect(there! / along!).toBeCloseTo(1, 1);
      }
    });
  }

  it('lets a sound run up the cigarette and out of it as smoke', () => {
    const figure = new Figure(MAC, HAND);
    const cables = laidIn(figure)[CIGARETTE!]!.filter(
      ({ spec }) => spec.kind === 'middle' && spec.opens,
    );
    const [filter, smoke] = [
      cables.reduce((a, b) => (b.rows[0]! < a.rows[0]! ? b : a)),
      cables.find(({ spec }) => spec.loops)!,
    ];
    /** When a cable is widest in its middle, and how wide it is then against its width at rest. */
    const widest = new Map([filter, smoke].map((cable) => [cable, { atS: 0, wide: 0 }]));
    const wideOf = (cable: Cable) => placeIn(figure.scene, cable, cable.rows.length >> 1).half;
    const rest = new Map([filter, smoke].map((cable) => [cable, wideOf(cable)]));
    play(figure, new Strikes(), 1.2, (nowS) => {
      for (const [cable, most] of widest) {
        const wide = wideOf(cable) / rest.get(cable)!;
        if (wide > most.wide) Object.assign(most, { atS: nowS, wide });
      }
    });
    expect(widest.get(smoke)!.atS - widest.get(filter)!.atS).toBeGreaterThan(0.2);
    for (const { wide } of widest.values()) expect(wide).toBeGreaterThan(1.2);
  });

  {
    const { figure } = loud;
    const smoke = laidIn(figure)[CIGARETTE!]!.find(({ spec }) => spec.loops)!;
    /** How long the line is, which grows with its loops. */
    const long = () => {
      const points = [...smoke.rows.keys()].map((i) => placeIn(figure.scene, smoke, i));
      return points.slice(1).reduce((sum, point, i) => sum + far(point, points[i]!), 0);
    };
    const rest = long();
    // In its first two seconds.
    const longest = loud.watch({ most: 0 }, (notes, nowS) => {
      if (Math.round(nowS * 60) <= 120) notes.most = Math.max(notes.most, long());
    });
    it('opens the loops of the smoke when their voice sounds', () => {
      const { most } = longest();
      expect(most / rest).toBeGreaterThan(1.25);
      expect(most / rest).toBeLessThan(2);
    });
  }
});
