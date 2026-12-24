// The drawing, composed by hand. Each cable has a way over the side of the leg that the eye sees, written as
// "down/across" in percent: down from 0 at the thigh over the knee (40) and the ankle (83) to the toes (100), and
// across from 0 at the front edge with the shin to 100 at the back edge with the calf.
import type { PARTS } from './scene.ts';

export type Kind = 'strong' | 'middle' | 'hair' | 'rope' | 'braid' | 'thrown';
type Plug = keyof typeof PARTS;

export interface Spec {
  readonly kind: Kind;
  readonly way: string;
  /** In pixels, on a leg of the size it has on a Mac. */
  readonly width: number;
  /** What it listens to, from 0 (kick) to 11 (cymbals). */
  readonly voice: number;
  /** Higher ones cross over lower ones. */
  readonly layer: number;
  /** Its place in the order in which a mix pulls cables out and plugs new ones in, from 0. The others go over in between. */
  readonly turn?: number;
  /** How much wider the strongest sound makes it, if not as much as others of its kind. */
  readonly opens?: number;
  /** The toe it goes into. The big one is 0. On a hand that is a plug at the end of the arm, or a nail. */
  readonly toe?: number;
  /** Where it goes into the grip of that toe, from -1 to 1. */
  readonly into?: number;
  /** What sits at its beginning and at its end, and how much larger that is than others of its kind. */
  readonly top?: Plug;
  readonly end?: Plug;
  readonly size?: number;
  /** The cable that covers its beginning or its end, so that nobody sees a wire that stops in the open. */
  readonly startsUnder?: Spec;
  readonly endsUnder?: Spec;
  /** A bead of ferrite, so far down the leg, or in a cable that hangs from it, so far down that. In percent. */
  readonly bead?: number;
  /** Begins as a fine point, as the line of a pen does. */
  readonly tapers?: boolean;
  /** Leaves the leg at its end and hangs so long, in centimetres. */
  readonly hangs?: number;
  /** How far the middle of such a cable stands off the line from its one end to the other, as a share of its length. */
  readonly curve?: number;
  readonly coiled?: boolean;
  /** Runs across the limb, from one edge to the other, and may go down and up again on the way. */
  readonly crosses?: boolean;
  /** Runs in loops like a spring, from here to there down the cable, as shares of it. How many, and how wide, in centimetres. */
  readonly loops?: {
    readonly from: number;
    readonly to: number;
    readonly turns: number;
    readonly wide: number;
  };
  /** Wires of one group swing together. `nth` is how far through its group a wire is, from 0 to 1. */
  readonly group?: number;
  readonly nth?: number;
  /** Lies under the outline. Only a wave or a sound brings it out. */
  readonly hidden?: boolean;
  /** For a line that a sound throws off the outline: the first is 1. */
  readonly thrown?: number;
  /** Only on a leg that is at least so large, in pixels for a centimetre. An upright phone has 7, a Mac 9. */
  readonly least?: number;
}

type More = Omit<Spec, 'kind' | 'way' | 'width' | 'voice' | 'layer'>;
export const cable =
  (kind: Kind) =>
  (width: number, voice: number, layer: number, way: string, more: More = {}): Spec => ({
    ...{ kind, way, width, voice, layer },
    ...more,
  });
export const strong = cable('strong');
export const middle = cable('middle');
export const rope = cable('rope');
export const braid = cable('braid');

/** The two that draw the whole outline, in front and behind. Nothing lies on them, so that the leg always has its edge. */
export const OUTLINE = [
  strong(5.6, 0, 80, '2.6/0 93/0', { toe: 4, turn: 0 }),
  strong(6, 0, 81, '2/100 93/100', { toe: 0, into: -0.5, turn: 9 }),
] as const;

const STRONG: readonly Spec[] = [
  // From the front of the thigh to the front of the knee, and away from it again on the shin.
  strong(4.8, 1, 52, '3/13 12/10 24/6 40/3 50/5 60/12 70/20 83/27 93/36', {
    ...{ toe: 3, turn: 4 },
  }),
  // From the back of the thigh through the hollow of the knee, and side by side with the outline round the calf.
  strong(4.8, 1, 50, '5/87 20/93 36/98 44/95 53/84 63/78 73/77 83/81 88/83 93/80', {
    ...{ toe: 0, into: 0.5, turn: 2, opens: 1.5 },
  }),
  // A long diagonal of the thigh to the front of the knee, and back over the calf.
  strong(4.3, 2, 46, '1.2/58 10/51 20/37 30/20 40/12 50/18 60/39 70/55 83/57 88/61 93/62', {
    ...{ toe: 1, into: -0.4, bead: 55.5, turn: 6 },
  }),
  // Two that run the other way, one on each side of the small rope. Both turn back below the knee.
  strong(4, 2, 44, '0/42 10/45 20/51 30/60 40/79 50/91 59/84 68/64 77/48 83/40 93/50', {
    ...{ toe: 2, turn: 8 },
  }),
  strong(3.1, 2, 43, '4.5/23 12/24 22/31 32/41 39/46 47/37 60/19 70/10 83/13 93/20', {
    ...{ toe: 4, into: 0.45, turn: 3 },
  }),
];

/** A sleeve of fine wires, which come out of it below the knee. */
export const SLEEVE = braid(8.4, 4, 66, '6/64 12/59 20/49 30/38 39/40 47.5/47', {
  ...{ top: 'ring', end: 'ring', turn: 7 },
});
/** From the back of the thigh over the knee and round the calf to the heel. */
const GREAT_ROPE = rope(
  ...([7.6, 5, 70] as const),
  '12.5/82 20/72 30/50 40/27 48/25 57/46 66/66 74/64 83/50 87/47 93/74',
  { toe: 1, into: 0.3, top: 'ring', turn: 5, opens: 0.35 },
);
const ROPES: readonly Spec[] = [
  GREAT_ROPE,
  rope(6.4, 6, 64, '6.5/33 16/37 27/47 36/63 42/71', { top: 'ring', end: 'usb', turn: 1 }),
  SLEEVE,
];

const MIDDLES: readonly Spec[] = [
  middle(2.2, 3, 40, '1.4/52 10/42 20/26 30/16 40/10 50/14 60/28 70/62 79/100', { top: 'jack' }),
  // From the back of the thigh to the front of the knee.
  middle(2.2, 4, 39, '9/88 14/78 24/58 34/28 42/6 45/0', { startsUnder: STRONG[1]! }),
  // Two that run side by side round the calf. One of them ends under the great rope.
  middle(1.9, 6, 37, '29/100 37/88 44/75 52/56 60/32 70/0'),
  middle(1.6, 7, 36, '36/100 44/84 52/57 56/43', { endsUnder: GREAT_ROPE }),
];

/** Short wires with a plug, in the open places. */
const TWIGS: readonly Spec[] = [
  middle(1.4, 8, 48, '2.4/27 11/21 19/9 26/0', { top: 'pins' }),
  middle(1.7, 7, 48, '2.8/71 11/74 19/73', { top: 'usb', endsUnder: GREAT_ROPE }),
  middle(1.5, 8, 48, '31/80 35/83 39/93 43/100', { least: 7, top: 'jack' }),
  middle(1.6, 7, 48, '50/0 56/9 62/17 68/24', { least: 7, end: 'jack' }),
];

/**
 * They branch off inside the leg, go under the outline behind it, and hang where there is room. The figure leaves out
 * those that have none.
 */
const LOOSE: readonly Spec[] = [
  middle(1.8, 3, 31, '24/62 26/93', {
    ...{ startsUnder: GREAT_ROPE, end: 'usb', bead: 50, hangs: 21, curve: 0.13 },
  }),
  middle(1.3, 1, 30, '46.5/70 48.8/94', {
    ...{ startsUnder: MIDDLES[2]!, end: 'jack', hangs: 16, curve: 0.08, coiled: true },
  }),
  middle(1.5, 5, 32, '66/66 68.3/94', {
    ...{ startsUnder: GREAT_ROPE, end: 'jack', hangs: 12, curve: 0.11 },
  }),
];

/** Fine wires that run side by side between two ways, close together here and far apart there, as in an engraving. */
export function group(
  id: number,
  count: number,
  voice: number,
  one: string,
  other: string,
  { stagger = 4, width = 0.75, ...more }: More & { stagger?: number; width?: number } = {},
): Spec[] {
  const [from, to] = [keysOf(one), keysOf(other)];
  return Array.from({ length: count }, (_, i) => {
    const share = i / (count - 1);
    // The golden ratio spreads the ends evenly without a pattern.
    const uneven = stagger * ((i * 0.618034) % 1);
    const way = from.map(([down, across], k) => {
      const [toDown, toAcross] = to[k]!;
      const later =
        k === 0 ? uneven : k === from.length - 1 && more.toe === undefined ? -uneven : 0;
      return `${down + (toDown - down) * share + later}/${across + (toAcross - across) * share}`;
    });
    return {
      ...{ kind: 'hair', way: way.join(' '), width: i % 3 ? width : width + 0.25, voice },
      // On a phone there is only room for two of three.
      ...{ layer: 20, group: id, nth: share, into: 1.6 * share - 0.8 },
      ...{ least: i % 3 === 1 ? 8 : 0, ...more },
    };
  });
}

const HAIRS: readonly Spec[] = [
  // Along the back of the thigh they lie close, as a shade.
  ...group(1, 7, 10, '5/97 20/96 40/95 54/97 66/95', '3/78 20/82 40/86 54/86 66/86'),
  // From the top they fall together, and end under the great rope where that comes over the knee.
  ...group(2, 7, 8, '0/20 14/20 28/21 38/30', '1/60 14/43 28/34 38/39', { stagger: 2 }),
  // Across them, from the back of the thigh to the front of the knee.
  ...group(3, 5, 11, '8/82 18/62 27/36 36/10', '13/98 23/84 32/62 42/34'),
  // Through the hollow of the knee, where the leg would be empty when it turns.
  ...group(4, 5, 8, '27/80 34/76 40/68 48/66 56/78 64/94', '30/98 34/92 40/84 48/82 56/90 62/98'),
  // Out of the sleeve, open like a brush.
  ...group(5, 7, 9, '47.5/43 51/41 58/34 68/36 79/38', '47.5/51 51/57 58/67 68/71 79/63', {
    ...{ width: 1, layer: 35, stagger: 0, startsUnder: SLEEVE },
  }),
  // Down the shin and over the instep to the small toes, between two strong ones.
  ...group(6, 4, 10, '62/14 70/12.5 83/16 93/23', '64/15.5 70/17.5 83/24 93/33', { toe: 3 }),
  // Round the heel.
  ...group(7, 4, 11, '74/90 80/92 85/94 91/92', '74/84 80/86 85/88 91/86', { stagger: 2 }),
];

/** Fine wires lie under the outline, until a wave of the dance brings them out, or the cymbals lift them off the leg. */
const HIDDEN: readonly Spec[] = [
  ...group(8, 5, 11, '27/0 52/0 74/0', '36/0 62/0 82/0', { least: 0, hidden: true }),
  ...group(9, 5, 11, '12/100 45/100 72/100', '22/100 54/100 80/100', { least: 0, hidden: true }),
];

/**
 * Fine lines that a strong hit throws off the outline: the kick in front, the snare and the hats behind. They end
 * before the hollow above the heel.
 */
const THROWN: readonly Spec[] = [1, 2, 3, 4].flatMap((thrown) => [
  cable('thrown')(0.95 - 0.08 * thrown, 0, 10, '2.6/0 83/0', { thrown }),
  cable('thrown')(0.95 - 0.08 * thrown, 9, 10, '2/100 79/100', { thrown }),
]);

export const COMPOSITION: readonly Spec[] = [
  ...[...THROWN, ...HIDDEN, ...HAIRS, ...MIDDLES, ...TWIGS, ...LOOSE],
  ...[...STRONG, ...OUTLINE, ...ROPES],
];

/** Of a way: down and across, in percent. */
export function keysOf(way: string): (readonly [down: number, across: number])[] {
  return way.split(' ').map((key) => {
    const [down, across] = key.split('/').map(Number);
    return [down!, across!];
  });
}

/** How far across a way is at a place, both as shares: smooth through all its keys (cubic Hermite). */
export function acrossAt(keys: ReturnType<typeof keysOf>, place: number): number {
  const down = 100 * place;
  let i = 0;
  while (i < keys.length - 2 && keys[i + 1]![0] < down) i++;
  const [a, b] = [keys[i]!, keys[i + 1]!];
  const [before, after] = [keys[Math.max(0, i - 1)]!, keys[Math.min(keys.length - 1, i + 2)]!];
  const span = b[0] - a[0];
  const t = Math.min(1, (down - a[0]) / span);
  const slopeA = ((b[1] - before[1]) / (b[0] - before[0])) * span;
  const slopeB = ((after[1] - a[1]) / (after[0] - a[0])) * span;
  const bend = 3 * (b[1] - a[1]) - 2 * slopeA - slopeB + t * (2 * (a[1] - b[1]) + slopeA + slopeB);
  return (a[1] + t * (slopeA + t * bend)) / 100;
}
