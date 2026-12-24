// Two legs that sit, one crossed over the other. They keep their pose, and only the feet move, softly and in time.
//
// The leg on top comes from the hip on the left, and its foot hangs in the air on the right. Its way across begins at the
// lower edge of the thigh and the left edge of the shin (0) and ends at the other one (100). The leg below comes from
// the hip on the right, and its way across begins at the upper edge of the thigh and the left edge of the shin.
import { braid, cable, group, middle, rope, strong, type Spec } from './cables.ts';
import type { Design, Steps } from './design.ts';
import { CROSSING, SITTING } from './shape.ts';
import { seatFor } from './sit.ts';

/** Fine lines side by side that shade a hollow, each with a way of its own. The first one is the widest. */
const shade = (
  id: number,
  voice: number,
  ways: readonly string[],
  more: Partial<Spec> = {},
): Spec[] =>
  ways.map((way, i) => ({
    ...cable('hair')(2 - (0.9 * i) / (ways.length - 1), voice, 20, way),
    ...{ group: id, nth: i / (ways.length - 1) },
    // On a phone there is only room for every other one.
    ...{ least: i % 2 ? 8 : 0, ...more },
  }));

/** The top edge of the thigh, the knee and the inner side of the shin, down to the big toe. */
const OVER = strong(6, 0, 81, '29/100 93/100', { toe: 0, into: 0.5, turn: 0, tapers: true });
/** The outer side of the shin. It begins on the thigh as a fine point, and bends round the hollow of the knee. */
const SHIN = strong(5.6, 0, 80, '45.7/57.6 47.5/36 48.5/31 49.5/0 93/0', {
  toe: 4,
  into: -0.3,
  turn: 9,
  tapers: true,
});
/** Round the hip and along the lower edge of the thigh, to where the other knee hides it. */
const HIP = strong(6, 0, 79, '3/0 36/0', { tapers: true, turn: 5 });
const thrown = (voice: number, way: string): Spec[] =>
  [1, 2, 3, 4].map((nth) => cable('thrown')(0.95 - 0.08 * nth, voice, 10, way, { thrown: nth }));
const OFF_THE_KNEE = thrown(9, '29/100 79/100');
const OFF_THE_HIP = thrown(0, '3/0 30/0');
/**
 * Two that follow the hip, each finer than the line outside it. The cables of the thigh come out from under them. Where the
 * hip meets the thigh the skin folds, and a line that swings there gets a kink. Wires of group 36 swing least at that place.
 */
const HIP_BUNDLE = [
  strong(
    4.2,
    1,
    60,
    '4.2/18.4 9.9/19.2 22.6/17 24/26 25.4/18.8 26.8/35.2 28.1/35.8 29.4/36.2 31.9/25.8 33/18.4 36.2/13.4 41.5/17',
    { tapers: true, turn: 13, opens: 1, group: 36 },
  ),
  strong(
    3.2,
    2,
    61,
    '5.7/25.2 8.5/26.2 19.8/20.4 21.2/20.3 22.6/20.7 24/32.6 25.4/23.9 26.8/44.9 28.1/46 29.4/47 30.7/41.4 34.1/21.4 35.2/19 37.1/18.6 40.6/21.2 42.3/24 43.1/26.4',
    { tapers: true, turn: 21, opens: 0.8, group: 36 },
  ),
] as const;
/** Fills the hollow of the knee and ends in a ring on the calf, where its wires come out. */
const SLEEVE = braid(8.4, 4, 56, '50.6/31.8 52.9/42.2 54.2/42.8 58.1/40.4 65.1/30', {
  top: 'ring',
  end: 'ring',
  turn: 18,
});
/** The line that leads the eye: from the thigh over the knee and down to the second toe. */
const GREAT_ROPE = rope(
  7.4,
  5,
  58,
  '29.4/77.4 34.1/73.8 38/74.8 41.5/77 44/79.4 46.6/73.4 47.5/68.2 48.5/68.8 49.5/63.8 50.6/68.6 52.9/73.2 59.5/68 69.4/58 74.6/55.2 81/56.2 86.2/63.6 89.5/64 91.4/61.6',
  { toe: 1, into: 0.4, top: 'ring', turn: 4, opens: 0.35, group: 21 },
);
/** Three that sweep side by side from under the hip over the knee. Two go on to the toes, one ends in the sleeve. */
const SWEEP = [
  strong(
    3.6,
    2,
    46,
    '24/40 25.4/31.6 26.8/63 28.1/66 30.7/67.2 31.9/66.4 34.1/64.2 36.2/63.8 38/64.8 40.6/67.8 41.5/69.4 44/72.6 45.7/69.6 46.6/65.6 47.5/59.4 48.5/59.2 49.5/50.4 50.6/56.4 51.7/61.6 52.9/63.6 58.1/60.6 66.6/52.2 72.1/43.8 80.4/40.6 82.9/43.4 86.2/49.6 87.8/50 90.9/45.6',
    { toe: 2, turn: 16, opens: 0.7, group: 21, startsUnder: HIP_BUNDLE[1] },
  ),
  strong(
    3.5,
    3,
    45,
    '26.8/55.6 28.1/61.2 30.7/64.2 35.2/60.4 38/61 39.8/62.8 42.3/66.8 43.1/68.4 44/69 45.7/66.8 46.6/62.4 47.5/55.8 48.5/55.6 49.5/45.4 50.6/51.2 51.7/56.4 52.9/58.6 60.9/53.2 66.6/45.2 69.4/38.8 72.1/30.6 79.8/24.6 81/26.8 83.8/32 85.4/36.6 86.6/38.8 87.8/38.6 89.5/34.6 90/34.8 90.9/31.2',
    { toe: 3, turn: 7, opens: 0.7, group: 21, startsUnder: HIP_BUNDLE[1] },
  ),
  strong(
    3.4,
    2,
    44,
    '26.8/48.4 28.1/55.8 29.4/60 30.7/61.6 34.1/58.4 36.2/57.2 39.8/58.8 40.6/60.2 44/65.6 45.7/63.4 46.6/59.2 47.5/52.4 48.5/52 49.5/39.8 50.6/45.8 51.7/51.8 52.9/53.6 55.4/51.8 58.1/50.2 60.9/46.2 63.7/38.2 65.1/32',
    { turn: 20, opens: 0.7, group: 21, startsUnder: HIP_BUNDLE[1], endsUnder: SLEEVE },
  ),
] as const;
const TOP_LEG: readonly Spec[] = [
  ...OFF_THE_KNEE,
  ...OFF_THE_HIP,
  // It repeats the top edge of the thigh and the knee, down to the big toe.
  strong(
    4.6,
    1,
    52,
    '34.1/79.4 38/81 41.5/81.2 43.1/82.8 44.8/81.8 47.5/75 48.5/77 49.5/74.4 50.6/76.2 58.1/80.4 63.7/79.4 78.4/69 86.2/74.2 92.6/71.4',
    { toe: 0, into: -0.5, turn: 12, tapers: true, opens: 0.7, group: 21 },
  ),
  ...SWEEP,
  ...HIP_BUNDLE,
  GREAT_ROPE,
  SLEEVE,
  // Low on the shin one slips out from under its edge and one from under the rope, so every toe has its own cable.
  strong(3.2, 2, 43, '79.8/10.8 82/13.6 85.8/25.4', {
    toe: 4,
    into: 0.4,
    turn: 6,
    startsUnder: SHIN,
    opens: 1,
  }),
  strong(3.2, 3, 42, '78.4/55.6 81/47.8 84.6/51.4 86.2/55.4 90.9/52.2', {
    toe: 1,
    into: -0.4,
    turn: 23,
    startsUnder: GREAT_ROPE,
    opens: 1,
  }),
  // Three wires leave the sweep and go into the upper ring of the sleeve.
  ...[
    '46.6/58.5 47.5/51 48.5/48.5 49.5/33 50.6/31',
    '47.5/53 48.5/51 49.5/37 50.6/33',
    '48.5/53.5 49.5/40.5 50.6/35.5',
  ].map((way) => middle(1.2, 9, 41, way, { startsUnder: SWEEP[2], endsUnder: SLEEVE })),
  // The wires of the sleeve fan out of its lower ring, and go under the edge of the shin.
  ...shade(
    2,
    9,
    [
      '65.1/29.8 66.6/23.6 70.7/11.2 72.1/0',
      '65.1/30.8 66.6/26 70.7/14.2 73.4/2',
      '65.1/31.6 70.7/21.6 73.4/15 74.6/14.2',
    ],
    { startsUnder: SLEEVE, endsUnder: SHIN },
  ),
  // Shade under the thigh, darkest where the other knee touches it.
  ...shade(
    3,
    10,
    [
      '28.1/52.6 29.4/53.8 30.7/51.4 31.9/46.8 33/41 36.2/20.4',
      '30.7/58.6 31.9/54 35.2/35.8 37.1/22.8',
      '33/56.6 34.1/49.8 38/30 38.9/26.6',
      '35.2/53.4 36.2/47.4 39.8/28.6',
      '37.1/52.8 38/46.8 39.8/37.6 40.6/35 41.5/33.6',
      '38.9/52.8 39.8/47.4 40.6/43.4 42.3/37',
    ],
    { kind: 'middle', tapers: true },
  ),
  // The hollow of the knee: two lines along the shin, and a plug that lies in the open space beside them.
  ...shade(
    4,
    11,
    ['52.9/9.8 55.4/12.6 63.7/24.6 65.1/28.8', '52.9/5.6 54.2/15.8 63.7/29.4 65.1/29.2'],
    { endsUnder: SLEEVE },
  ),
  middle(1.7, 6, 40, '54.2/25.6 55.4/26.2 59.5/30.2 63.7/31.2 65.1/30.6', {
    top: 'jack',
    endsUnder: SLEEVE,
  }),
  // Two loose ends reach from the hip to the waist.
  middle(1.7, 7, 48, '2.8/38.4 5.7/39.6 9.9/34.6 11.3/27.8 12.7/25 14.1/24.8', {
    top: 'jack',
    endsUnder: HIP_BUNDLE[1],
  }),
  middle(1.7, 8, 48, '7.1/58.8 9.9/53.2 12.7/41.4 14.1/33.2 17/22.6', {
    top: 'pins',
    endsUnder: HIP_BUNDLE[1],
  }),
  // One hangs from under the thigh.
  middle(1.7, 5, 32, '26.6/0 27.6/0', { startsUnder: HIP, end: 'jack', hangs: 17, curve: -0.1 }),
  HIP,
  SHIN,
  OVER,
];
/** The upper edge of the thigh below, its knee and the inner side of its shin, down to the big toe. */
const INNER = strong(5.6, 0, 80, '42.2/0 93/0', { toe: 0, into: 0.4, tapers: true, turn: 3 });
/** Round the other hip, behind the leg on top. */
const OTHER_HIP = strong(6, 0, 81, '3/100 36/100', { tapers: true, turn: 15.5 });
/** The calf below, from so far behind the shin on top that its end never shows, down to the little toe. */
const OUTER = strong(6, 0, 81, '49/100 93/100', { toe: 4, into: -0.2, turn: 15 });
const OFF_THE_SHIN = thrown(0, '42.2/0 79/0');
/** The partner of the rope on top: from behind the other knee down the whole shin. */
const LONG_ROPE = rope(
  7.4,
  6,
  58,
  '33/45.2 37.1/41.8 40.6/44.6 44.8/55.2 45.7/55.4 49.5/40.6 51.7/36.8 56.8/35.6 62.3/37 73.4/51 82.5/52.2 85.8/48.6 87.4/43.2',
  { toe: 2, into: 0.8, turn: 1, opens: 0.35, group: 22 },
);
/** Follows the long rope to the middle of the shin, where wires come out of its ring. */
const SHIN_SLEEVE = braid(
  7.6,
  4,
  56,
  '33/55.8 35.2/53.4 37.1/52.6 40.6/55.8 44/65.2 44.8/66.8 45.7/66.8 46.6/64.6 48.5/55.2 49.5/51.6 51.7/48.2 56.8/47.4 59.5/49.6 62.3/56.4',
  { end: 'ring', turn: 8 },
);
/** Rounds the calf: it runs beside the outer side until it slips under that. */
const CALF = middle(2.4, 6, 42, '55.4/81.6 58.1/79.4 60.9/79.8 66.6/77 70.7/86.2 72.1/100', {
  tapers: true,
  endsUnder: OUTER,
});
const LOW_LEG: readonly Spec[] = [
  ...OFF_THE_SHIN,
  // Two that follow the inner side round the knee and down to the first toes.
  strong(
    4.6,
    1,
    52,
    '38/20.8 41.5/21.4 44.8/30 47.5/27.8 48.5/24 52.9/20.8 63.7/21.2 69.4/24.6 84.6/29.2 89.5/20.8 93.9/23.8 94.7/20.8',
    { toe: 0, into: -0.4, turn: 17, opens: 0.8, group: 22 },
  ),
  strong(
    3.6,
    3,
    46,
    '37.1/29.2 40.6/30.8 45.7/41.8 49.5/30.4 56.8/28.6 62.3/28.6 73.4/37 82.5/41 85.8/39.4 87.4/34.6 90.9/31 93.2/35 95.6/33.6',
    { toe: 1, turn: 11, opens: 0.7, group: 22 },
  ),
  LONG_ROPE,
  SHIN_SLEEVE,
  // From under the rope, from the ring of the sleeve and along the ankle to the other toes.
  strong(3.2, 2, 44, '76.7/52.2 82/60.2 85.8/60', {
    toe: 2,
    into: -0.8,
    turn: 22,
    startsUnder: LONG_ROPE,
  }),
  strong(3.4, 2, 45, '62.3/56 63.7/59.2 68/67 73.4/69.6 77.6/67.2 82.5/70.8 85.8/67.8 87.4/60.8', {
    toe: 3,
    turn: 14,
    startsUnder: SHIN_SLEEVE,
    opens: 0.8,
  }),
  strong(3.4, 1, 43, '79.1/78 85/81.2 86.6/77.4', {
    toe: 4,
    into: 0.4,
    turn: 6.5,
    tapers: true,
    opens: 1,
  }),
  CALF,
  // The wires of the sleeve fan out of its ring, and go under the line that rounds the calf.
  ...shade(
    11,
    9,
    [
      '62.3/56.6 63.7/63.2 68/74.6 69.4/76',
      '62.3/57 63.7/66.8 65.1/73 66.6/76.2 68/76.6',
      '62.3/57.2 63.7/71.2 65.1/77.4 66.6/76.6',
    ],
    { startsUnder: SHIN_SLEEVE, endsUnder: CALF },
  ),
  // Two hairs between the edge of the knee and the rope.
  ...group(
    12,
    2,
    10,
    '38.9/32.8 41.5/36.2 44.7/45.2 46.2/45.4 47.5/40.2 49.5/33.2 51.7/31',
    '38/36 40.6/38.6 44/48.2 45.7/50 47/46 49.2/37 51.7/32',
    { stagger: 2 },
  ),
  // The shadow that the leg on top throws on the calf.
  ...shade(13, 11, [
    '38/58.8 41.5/68.2 42.3/71.2 44/76.8 44.8/78.6 45.7/79 46.6/77 48.5/67.2 49.5/63.6 50.6/61.6 52.9/60 58.1/59 59.5/59.8 60.9/62.8',
    '38.9/67.4 40.6/71.8 42.3/77.2 44/83 44.8/84.8 45.7/85.2 46.6/83.2 48.5/73.4 49.5/69.4 50.6/67 54.2/64.4 58.1/62.8 59.5/63.6 60.9/66.4',
    '40.6/78 41.5/80.8 44/90 45.7/93.2 46.6/91.2 49.5/77.4 51.7/73 56.8/68.8 58.1/67.4 59.5/67.6 60.9/70',
    '47.5/96 49.5/87.4 51.7/81.6 54.2/76.8 58.1/72 59.5/71.6 60.9/72.2',
  ]),
  // Two that follow the other hip, a rope that begins in the open middle, and between them shade that fades upwards.
  strong(
    4.6,
    1,
    60,
    '8.5/80.4 14.1/79.6 15.5/78.6 19.8/82.2 24/82.4 25.4/81 26.8/83.4 28.1/78.6 29.4/77.6 30.7/81.6 31.9/84.4',
    { tapers: true, turn: 2, opens: 1, group: 23 },
  ),
  strong(
    3.8,
    2,
    61,
    '11.3/72.2 14.1/71.8 15.5/70.2 19.8/75.4 21.2/75.6 22.6/76.8 25.4/74.4 26.8/77.2 28.1/70 29.4/70.4 30.7/74.6',
    { tapers: true, turn: 10, opens: 0.8, group: 23 },
  ),
  rope(6.4, 5, 57, '17/60 18.4/58.8 19.8/60 22.6/59.4 25.4/45 26.8/58.4', {
    top: 'ring',
    turn: 19,
  }),
  ...shade(
    14,
    8,
    [
      '19.8/70.6 21.2/70.4 22.6/72 25.4/68.4 26.8/71.8 28.1/65.2 29.4/66.8',
      '21.2/68.2 22.6/69.8 25.4/65.4 26.8/68.6 28.1/63 29.4/65.4',
      '22.6/68.6 25.4/62.8 26.8/65.6 28.1/60.2',
      '22.6/63.4 24/62 25.4/57.6 26.8/63.4 28.1/58.6',
    ],
    { kind: 'middle', tapers: true },
  ),
  // Loose ends at the waist, each finer than the one before it. One without a plug crosses the widest.
  middle(2.8, 3, 41, '11.3/57.8 14.1/55.2 17/50.2 19.8/47 22.6/41.2 24/31 25.4/26.6', {
    top: 'usb',
  }),
  middle(2.4, 4, 40, '8.5/75.8 11.3/68.4 12.7/65.4 14.1/61 18.4/44.4 22.6/32.4 24/21 25.4/17.6', {
    tapers: true,
  }),
  middle(2, 3, 41, '12.7/43.6 19.8/37.2 22.6/26.4 24/14.4 25.4/12.8', { top: 'jack' }),
  middle(1.5, 7, 40, '17/27.2 19.8/30.4 21.2/25 24/5.4 25.4/6.4', { top: 'pins' }),
  // One hangs from the hip, one from the shin, and a coiled one between the legs.
  middle(1.8, 3, 31, '26.5/100 28/100', {
    startsUnder: OTHER_HIP,
    end: 'usb',
    bead: 45,
    hangs: 18,
    curve: 0.12,
  }),
  middle(1.8, 3, 31, '61/0 62.3/0', { startsUnder: INNER, end: 'usb', hangs: 16, curve: -0.09 }),
  middle(1.3, 1, 30, '57.5/100 59/100', {
    startsUnder: OUTER,
    end: 'jack',
    hangs: 15,
    curve: 0.08,
    coiled: true,
  }),
  OTHER_HIP,
  OUTER,
  INNER,
];
/**
 * A foot comes up at the ankle by up to so many degrees between two beats, and swings by so many to each side in a bar. A
 * kick gives it a soft blow down, in degrees a second, and the bass holds it down by up to so many degrees.
 */
interface Foot {
  readonly up: number;
  readonly aside: number;
  readonly kick: number;
  readonly bass: number;
}
/** More than a kick and the bass together push a foot down, as a part of its blow and of its hold. */
const DOWN = { kick: 0.05, bass: 1.1 };
const stepsOf = (nod: 'nod' | 'slowNod', { up, aside, kick, bass }: Foot): Steps => ({
  kick: { speed: kick, bass, hz: 1.9, damping: 0.75 },
  keys: { bend: 7, hz: 3.4, damping: 0.75 },
  bend(bend, movement, pushed) {
    bend.flex = up * movement[nod] - pushed;
    bend.swing = aside * movement.roll;
  },
  furthest: [-aside, aside].flatMap((swing) =>
    [up, -DOWN.kick * kick - DOWN.bass * bass].map((flex) => ({
      ...{ turn: 0, lift: 0, give: 0, flex, swing },
    })),
  ),
});

/** The foot in the air comes down on every beat, and the one below it on every other. */
const TOP_STEPS = stepsOf('nod', { up: 15, aside: 4, kick: 120, bass: 4 });
const LOW_STEPS = stepsOf('slowNod', { up: 9, aside: -2.5, kick: 70, bass: 2.5 });
export const CROSSED_LEGS: Design = {
  legs: [
    {
      ...{ shape: CROSSING, cables: TOP_LEG, outline: [SHIN, OVER] },
      throws: [
        { side: 1, edge: OVER, lines: OFF_THE_KNEE },
        { side: -1, edge: HIP, lines: OFF_THE_HIP },
      ],
      steps: TOP_STEPS,
    },
    {
      ...{ shape: SITTING, cables: LOW_LEG, outline: [INNER, OUTER] },
      throws: [{ side: -1, edge: INNER, lines: OFF_THE_SHIN }],
      steps: LOW_STEPS,
    },
  ],
  // The lower knee lies in front of the hip on the left, and behind the other knee.
  layers: [
    { leg: 0, to: 0.45 },
    { leg: 1, from: 0.0, hasSkin: true },
    { leg: 0, from: 0.45, hasSkin: true },
  ],
  standIn: seatFor([TOP_STEPS.furthest, LOW_STEPS.furthest]),
  sparesWords: false,
};
