// The drawing of the hand: the two edges of each limb and every cable on it, as lines on a sheet, "x,y x,y" in its pixels
// from the upper left. `SHEET` of them are a centimetre.
import { smoothStep } from '../../core/lib/share.ts';
import type { Point } from '../lib/pad.ts';
import { cable, type Kind, type Spec } from './cables.ts';
import type { LimbDesign } from './design.ts';
import { flat, pointsOn, wayOver, type Flat, type Joint } from './ribbon.ts';

type More = Omit<Spec, 'kind' | 'way' | 'width' | 'voice' | 'layer'>;
export type Drawn = Pick<LimbDesign, 'cables' | 'outline'> & Partial<Pick<LimbDesign, 'throws'>>;

/** Draws cables on one limb. */
const on =
  (shape: Flat) =>
  (kind: Kind, width: number, voice: number, layer: number, line: string, more: More = {}): Spec =>
    cable(kind)(width, voice, layer, wayOver(shape, line, more.crosses), more);

/** Fine lines go into a jack beside each other, up to this far from its middle, as a share of its height. */
const INTO = 0.75;

/** Fine lines side by side, from one line to another one with as many points. On a phone there is only room for some. */
const between = (
  shape: Flat,
  id: number,
  count: number,
  voice: number,
  [one, other]: readonly [string, string],
  { width = 1.1, layer = 30, ...more }: More & { width?: number; layer?: number } = {},
): Spec[] => {
  const [from, to] = [pointsOn(one), pointsOn(other)];
  return Array.from({ length: count }, (_, i) => {
    const share = count > 1 ? i / (count - 1) : 0;
    const line = from
      .map(({ x, y }, k) => `${x + share * (to[k]!.x - x)},${y + share * (to[k]!.y - y)}`)
      .join(' ');
    return on(shape)('middle', width, voice, layer, line, {
      ...{ group: id, nth: share, opens: 0.5, least: i % 2 ? 8 : 0, ...more },
      ...(more.toe !== undefined && { into: INTO * (1 - 2 * share) }),
    });
  });
};

/** A cable that draws one of the two edges of a limb, from one point to another. */
const edge = (
  shape: Flat,
  which: 'front' | 'back',
  width: number,
  voice: number,
  [from, to]: readonly [from: string, to?: string],
  more: More = {},
): Spec => {
  const across = which === 'front' ? 0 : 100;
  const down = (point: string) => (100 * placeOf(shape, point)).toFixed(2);
  const way = `${down(from)}/${across} ${to ? down(to) : 100}/${across}`;
  return cable('strong')(width, voice, 80, way, { opens: 0.8, tapers: true, ...more });
};
/** How far down a limb a point of the sheet is, as a share of it. */
const placeOf = (shape: Flat, point: string) => Number(wayOver(shape, point).split('/')[0]) / 100;

/** The hand turns at the wrist, and the more of it is above that, the more it goes with it. All limbs do it alike. */
const WRIST: Joint = {
  ...{ by: 'sway', x: 430, y: 1010 },
  share: ({ y }: Point) => 1 - smoothStep(880, 1060, y),
};
const turnsAt = (
  by: Joint['by'],
  [x, y]: readonly [number, number],
  from: number,
  to: number,
): Joint => ({ by, x, y, share: (_, place) => smoothStep(from, to, place) });
/** Both fingers that hold the cigarette turn at the knuckles, and it goes with them. */
const KNUCKLE = [470, 790] as const;
const HOLDS = turnsAt('swing', KNUCKLE, 0.12, 0.45);
/** On a finger the waves are low, as it is slim, and they rest where it begins and ends. */
const onFinger = (most: number) => (place: number) =>
  most * smoothStep(0, 0.25, place) * (1 - 0.7 * smoothStep(0.8, 1, place));

// The arm, from the hand down to its loose ends.
export const ARM = flat({
  edges: [
    '465,697 449,722 435,750 422,783 410,817 390,882 366,946 351,976 331,1003 311,1033 296,1062 269,1122 232,1184 213,1214 194,1245 157,1303 103,1386 78,1455 88,1540 120,1630 140,1720 150,1840',
    '725,866 707,888 692,907 678,927 657,962 635,1004 615,1040 601,1060 586,1077 557,1096 527,1115 493,1162 471,1210 460,1239 450,1264 434,1316 404,1398 385,1455 363,1545 383,1650 440,1722 440,1840',
  ],
  size: 1,
  reach: (s) => 0.2 + 0.9 * smoothStep(0.05, 0.35, s) + 0.5 * smoothStep(0.5, 0.8, s),
  lively: (s) => 0.35 + 0.45 * smoothStep(0.2, 0.6, s),
  joints: [
    // Its loose ends swing.
    { ...{ by: 'flex', x: 330, y: 1430 }, share: ({ y }) => smoothStep(1300, 1680, y) },
    WRIST,
  ],
  // The big one first.
  tips: [
    { x: 196, y: 1560, way: 145, size: 2.5, long: 3.03, voice: 0 },
    { x: 143, y: 1523, way: 147.7, size: 1.55, long: 3.74, voice: 3 },
    { x: 120, y: 1488, way: 150.5, size: 1.35, long: 3.53, voice: 5 },
    { x: 112, y: 1445, way: 152.9, size: 1.3, long: 3.54, voice: 7 },
    { x: 107, y: 1397, way: 155.4, size: 1.15, long: 3.96, voice: 10 },
  ],
});
const arm = on(ARM);
const OUTER = edge(ARM, 'front', 4.5, 0, ['465,697', '137,1330'], {
  ...{ toe: 4, into: 0.45, turn: 0, opens: 1.4 },
});
const INNER = edge(ARM, 'back', 4.5, 0, ['725,866', '406,1680'], {
  ...{ turn: 9, end: 'usb', opens: 1.4, tapers: false },
});
/** The heavy rope from the ball of the thumb to its jack. */
const GREAT_ROPE = arm(
  'rope',
  11,
  5,
  70,
  '628,803 600,830 560,870 520,905 480,945 440,975 400,1005 365,1045 340,1085 325,1130 312,1180 305,1220 297,1270 290,1310 270,1345 250,1390 230,1430 205,1465',
  { toe: 1, turn: 4, opens: 0.25 },
);
const SMALL_ROPE = arm(
  'rope',
  8,
  6,
  60,
  '403,1262 399,1305 392,1345 385,1385 377,1425 366,1465 353,1510 343,1550 330,1585 322,1605',
  { turn: 13, opens: 0.3, group: 10 },
);
/** It ends in the largest plug of all. */
const LARGE_PLUG = arm('strong', 5.6, 1, 58, '322,1597 320,1618 322,1642 329,1675 341,1705', {
  ...{ end: 'usb', size: 1.95, turn: 7, opens: 0.7 },
  group: 10,
  startsUnder: SMALL_ROPE,
});
/** A thick cable out of a bead in the middle of the wrist, down to a second one, where its wires come out. */
const TRUNK = arm(
  'strong',
  8.4,
  1,
  66,
  '425,1165 400,1220 385,1255 365,1300 335,1345 305,1390 285,1435 272,1480 266,1520 264,1545',
  { top: 'cuff', turn: 6, opens: 0.7, size: 1.65, group: 8 },
);
const PLUGGED = arm('strong', 3.4, 2, 62, '628,1003 604,1050 550,1092 486,1122 442,1150', {
  ...{ top: 'pins', size: 2.5, turn: 15, endsUnder: TRUNK, opens: 0.9 },
});
const thrown = (voice: number, line: string): Spec[] =>
  [1, 2, 3, 4].map((nth) => arm('thrown', 0.95 - 0.08 * nth, voice, 10, line, { thrown: nth }));
const OFF_THE_ARM = {
  outer: thrown(0, '461,693 385,880 290,1060 225,1182 160,1280'),
  inner: thrown(9, '730,862 640,1003 530,1120 468,1230 408,1400'),
};
export const ON_ARM: Drawn = {
  outline: [OUTER, INNER],
  throws: [
    { side: -1, edge: OUTER, lines: OFF_THE_ARM.outer },
    { side: 1, edge: INNER, lines: OFF_THE_ARM.inner },
  ],
  cables: [
    ...OFF_THE_ARM.outer,
    ...OFF_THE_ARM.inner,
    // Two that follow the outer edge into the two small jacks, with their fine wires.
    arm(
      'strong',
      3.8,
      1,
      52,
      '455,730 425,800 395,900 370,945 340,995 305,1055 285,1100 265,1140 240,1180 215,1225 195,1270 180,1310',
      { toe: 4, into: -0.3, turn: 17, tapers: true, opens: 0.9 },
    ),
    arm(
      'strong',
      3.6,
      2,
      50,
      '440,850 410,915 382,960 352,1030 322,1095 298,1165 272,1230 245,1290 222,1340 195,1385',
      { toe: 3, turn: 11, tapers: true, opens: 0.9 },
    ),
    ...between(
      ARM,
      1,
      4,
      10,
      [
        '290,1085 262,1140 232,1190 205,1240 178,1290 160,1328',
        '335,1040 306,1115 280,1175 252,1235 225,1290 200,1330',
      ],
      { toe: 4 },
    ),
    ...between(
      ARM,
      2,
      3,
      8,
      [
        '330,1080 300,1155 272,1225 245,1285 215,1345 185,1392',
        '352,1062 318,1140 290,1215 262,1285 235,1340 205,1385',
      ],
      { toe: 3 },
    ),
    arm(
      'middle',
      1.7,
      5,
      48,
      '340,1010 320,1060 310,1120 298,1180 285,1220 278,1270 265,1320 255,1350 220,1400 175,1445',
      { toe: 2 },
    ),
    // A small plug hangs beside it.
    arm('middle', 1.4, 7, 47, '385,945 345,1010 312,1065 290,1110 275,1160 268,1205', {
      end: 'jack',
    }),
    GREAT_ROPE,
    // Three that lead into the big jack, in a wide bow round the rope.
    arm(
      'strong',
      3.8,
      1,
      56,
      '440,985 405,1025 372,1065 362,1100 368,1140 380,1180 382,1220 372,1265 345,1310 318,1350 296,1392 276,1435 252,1485',
      { toe: 0, into: 0.5, turn: 2, tapers: true, opens: 0.9 },
    ),
    arm(
      'strong',
      3.6,
      2,
      55,
      '400,1030 360,1085 345,1120 330,1180 325,1195 330,1225 340,1255 341,1280 325,1310 300,1345 282,1385 265,1430 245,1480',
      { toe: 0, into: -0.5, turn: 19, tapers: true, opens: 0.9 },
    ),
    ...between(
      ARM,
      3,
      3,
      8,
      [
        '395,1070 372,1100 374,1140 386,1180 390,1220 380,1265 355,1305 325,1350 300,1395',
        '430,1052 388,1090 382,1130 396,1180 400,1220 392,1262 366,1300 335,1345 312,1390',
      ],
      { tapers: true },
    ),
    // Out of the first bead up into the palm, and to the big plug under the thumb.
    PLUGGED,
    ...between(
      ARM,
      4,
      3,
      6,
      [
        '606,1015 572,1058 520,1085 470,1112 445,1140',
        '626,1018 600,1062 545,1108 486,1132 450,1158',
      ],
      { width: 1.5, layer: 61 },
    ),
    arm('strong', 3.4, 3, 51, '436,880 430,940 444,1000 447,1060 442,1120 432,1150', {
      ...{ turn: 21, tapers: true, endsUnder: TRUNK, opens: 0.9 },
    }),
    ...between(
      ARM,
      5,
      2,
      9,
      ['520,860 505,930 478,1000 465,1060 455,1130', '545,860 520,925 490,1000 474,1060 462,1130'],
      { layer: 44 },
    ),
    // One from the thumb crosses the palm to the outer edge, and two lie across it.
    arm('middle', 1.8, 4, 45, '690,850 640,880 590,900 540,935 490,990 440,1030 390,1060 340,1105'),
    arm(
      'middle',
      1.6,
      7,
      45,
      '700,865 650,905 590,925 535,960 485,1010 440,1050 390,1085 355,1130',
    ),
    arm('middle', 1.6, 8, 44, '560,865 505,900 470,955 440,1010 400,1080 372,1140'),
    arm('middle', 1.3, 10, 42, '520,738 522,770 524,820 520,870 505,905 490,950 480,1005', {
      tapers: true,
    }),
    // The plug that lies in the palm, and its cable down to the wrist.
    arm('middle', 1.8, 3, 68, '604,870 570,905 530,950 505,1000 490,1060 470,1110 445,1150', {
      ...{ top: 'usb', size: 1.6, endsUnder: TRUNK },
    }),
    TRUNK,
    SMALL_ROPE,
    LARGE_PLUG,

    // From the inner edge one crosses all others to the lower jack.
    arm(
      'strong',
      4,
      2,
      72,
      '512,1155 480,1220 455,1280 435,1330 405,1390 385,1440 365,1500 350,1545 330,1590 300,1645 270,1700 243,1745 222,1784',
      { end: 'jack', size: 1.9, turn: 23, tapers: true, opens: 0.9 },
    ),
    ...between(
      ARM,
      6,
      2,
      9,
      [
        '500,1160 465,1225 440,1290 415,1350 392,1410 372,1465',
        '490,1165 452,1230 428,1290 404,1350 384,1410 366,1460',
      ],
      { width: 1.6, layer: 40, tapers: true },
    ),
    ...between(ARM, 7, 2, 11, ['484,1165 446,1210 420,1262', '470,1168 432,1208 408,1252'], {
      layer: 39,
      tapers: true,
    }),
    // A line with a capsule, which goes under the trunk to a small plug on the left.
    arm('middle', 1.6, 5, 41, '392,1255 378,1300 370,1340 352,1385 327,1422 300,1460 280,1482', {
      ...{ bead: 63, size: 1.15 },
      group: 8,
      startsUnder: TRUNK,
    }),
    arm(
      'middle',
      1.8,
      6,
      40,
      '280,1470 262,1495 245,1530 240,1580 239,1612 231,1636 218,1648 207,1654',
      {
        end: 'usb',
        group: 8,
        startsUnder: TRUNK,
      },
    ),
    // The wires out of the second bead: a bundle that ends open, a thin one with a small bead, and one that is bare.
    ...between(
      ARM,
      8,
      2,
      9,
      [
        '260,1575 256,1620 240,1668 208,1708 176,1730',
        '266,1575 263,1624 247,1674 214,1715 180,1737',
      ],
      { width: 1.7, layer: 42, end: 'fray', size: 2.4, least: 0, startsUnder: TRUNK },
    ),
    ...between(
      ARM,
      8,
      2,
      8,
      [
        '268,1578 285,1630 296,1670 293,1710 280,1735',
        '274,1578 294,1628 306,1668 303,1705 290,1738',
      ],
      { width: 1.4, layer: 41, least: 0, startsUnder: TRUNK },
    ),
    arm('middle', 2.2, 4, 67, '264,1552 265,1563 266,1574', {
      top: 'cuff',
      size: 1.35,
      group: 8,
      startsUnder: TRUNK,
    }),
    arm('middle', 2.2, 4, 43, '322,1660 300,1705 280,1750 271,1790 277,1822', {
      group: 10,
      startsUnder: LARGE_PLUG,
    }),
    INNER,
    OUTER,
  ],
};

// The coil that lies in the palm.
export const COIL = flat({
  edges: [
    '571,953 548,985 524,1017 501,1049 478,1081',
    '595,971 572,1003 549,1035 525,1067 502,1099',
  ],
  size: 0.4,
  reach: () => 0.25,
  lively: () => 0.3,
  joints: [WRIST],
});
const SPRING = on(COIL)('middle', 1.25, 1, 40, '583,962 560,994 536,1026 513,1058 490,1090', {
  loops: { from: 0.1, to: 0.94, turns: 7, wide: 0.58 },
});
export const IN_PALM: Drawn = { outline: [SPRING, SPRING], cables: [SPRING] };

// The index finger. The middle one hides its lower edge.
export const INDEX = flat({
  edges: [
    '456,800 460,745 466,697 473,660 479,634 492,616 513,601 543,584 573,566 612,544 642,525 668,510 687,506 720,507 760,508 785,510 805,516 832,527 862,538',
    '500,790 510,735 518,695 526,672 534,655 545,640 558,630 580,622 605,612 632,602 660,591 682,583 700,578 727,574 760,573 785,576 810,582 850,585 880,562',
  ],
  size: 0.4,
  reach: onFinger(0.45),
  lively: () => 0.22,
  joints: [turnsAt('key', [800, 540], 0.72, 0.9), HOLDS, WRIST],
  tips: [{ x: 852, y: 546, way: 15, size: 1.35, long: 2.45, voice: 4, nail: true }],
});
const index = on(INDEX);
const INDEX_BACK = edge(INDEX, 'front', 3.7, 2, ['456,800', '861,538'], { turn: 3 });
const INDEX_PALM = edge(INDEX, 'back', 3, 3, ['534,655', '880,562'], { turn: 12 });
export const ON_INDEX: Drawn = {
  outline: [INDEX_BACK, INDEX_PALM],
  cables: [
    index(
      'rope',
      5.4,
      4,
      50,
      '548,596 580,582 610,558 640,538 665,527 700,520 720,521 760,521 785,523',
      {
        opens: 0.3,
      },
    ),
    index('middle', 1.4, 7, 40, '474,790 477,745 481,705 485,668', { end: 'usb', size: 0.9 }),
    index('middle', 1.2, 7, 40, '490,632 505,612 530,598 560,591'),
    ...between(
      INDEX,
      20,
      4,
      6,
      ['672,568 705,547 740,546 795,546 818,552', '690,578 715,568 750,564 800,567 825,572'],
      { tapers: true },
    ),
    ...between(INDEX, 21, 2, 9, ['838,560 855,556 872,552', '835,570 855,566 874,558'], {
      tapers: true,
    }),
    // The folds of the skin over the joints.
    index('middle', 1.2, 9, 60, '655,512 672,535 700,548', { crosses: true }),
    index('middle', 1.2, 9, 60, '690,504 704,528 697,552', { crosses: true, least: 8 }),
    index('middle', 1.3, 9, 60, '786,507 797,530 800,552', { crosses: true }),
    INDEX_PALM,
    INDEX_BACK,
  ],
};

// The middle finger, with a ring on it. Its line comes all the way from the wrist.
export const MIDDLE = flat({
  edges: [
    '432,905 445,850 464,805 486,752 499,705 507,678 517,658 533,642 561,630 600,619 640,606 700,584 730,575 755,571 780,573 800,578 830,587 860,596 880,604 900,617 914,628 922,636',
    '478,900 490,855 504,805 520,758 533,725 545,703 560,692 578,687 598,681 622,683 650,683 700,671 724,666 750,658 772,649 798,653 828,656 852,656 866,664 890,673 925,676 951,664',
  ],
  size: 0.4,
  reach: onFinger(0.45),
  lively: () => 0.22,
  joints: [turnsAt('key', [868, 628], 0.76, 0.92), HOLDS, WRIST],
  tips: [{ x: 911, y: 631, way: 24.5, size: 1.45, long: 3.05, voice: 6, nail: true }],
});
const middleOn = on(MIDDLE);
const MIDDLE_BACK = edge(MIDDLE, 'front', 4.3, 1, ['432,905', '914,628'], { turn: 5 });
const MIDDLE_PALM = edge(MIDDLE, 'back', 3.4, 4, ['578,687', '950,664'], { turn: 14 });
export const ON_MIDDLE: Drawn = {
  outline: [MIDDLE_BACK, MIDDLE_PALM],
  cables: [
    middleOn(
      'rope',
      5.4,
      5,
      50,
      '700,590 720,593 745,587 765,583 790,588 815,594 840,600 865,612 885,620 908,636',
      {
        opens: 0.3,
      },
    ),
    middleOn('rope', 4.6, 6, 48, '690,652 725,642 750,633 780,626 800,628 830,634 865,641', {
      opens: 0.3,
    }),
    middleOn(
      'strong',
      3,
      2,
      60,
      '449,868 472,812 495,757 508,712 517,684 528,664 545,648 580,630',
      {
        ...{ turn: 24, tapers: true, opens: 0.8, endsUnder: MIDDLE_BACK },
      },
    ),
    middleOn('middle', 1.8, 8, 40, '512,725 515,700 518,680 530,660 560,642 620,630 655,613', {
      tapers: true,
    }),
    // Fine lines of the palm.
    middleOn('middle', 1.5, 7, 41, '455,792 500,757 545,715 575,685 610,648 648,619'),
    middleOn('middle', 1.2, 10, 40, '500,745 512,712 524,690 528,672', { tapers: true }),
    ...between(
      MIDDLE,
      22,
      4,
      9,
      ['650,675 690,658 740,643 772,637', '664,679 700,666 750,651 770,646'],
      { tapers: true },
    ),
    ...between(
      MIDDLE,
      23,
      4,
      10,
      ['872,640 890,655 915,666 938,668', '862,655 885,665 910,673 932,674'],
      { tapers: true },
    ),
    ...between(MIDDLE, 24, 2, 11, ['785,640 810,641 840,645', '785,646 810,648 842,651'], {
      tapers: true,
    }),
    // The folds over the joints, and the ring with a knob for a stone.
    middleOn('middle', 1.2, 9, 60, '738,570 750,592 778,606', { crosses: true }),
    middleOn('middle', 1.2, 9, 60, '765,568 774,585 772,602', { crosses: true, least: 8 }),
    middleOn('middle', 1.3, 9, 60, '783,612 778,630 768,651', { crosses: true }),
    middleOn('middle', 1.3, 9, 60, '862,594 878,612 880,632 866,652', { crosses: true }),
    MIDDLE_PALM,
    middleOn('rope', 6.6, 1, 70, '677,602 683,622 690,645 695,672', {
      ...{ crosses: true, top: 'knob', opens: 0.2 },
    }),
    MIDDLE_BACK,
  ],
};

// The ring finger, bent. A chain runs up to it from the wrist, and a mesh over its back.
export const RING = flat({
  edges: [
    '425,900 465,845 505,785 535,738 565,704 600,692 645,691 695,681 745,667 780,663 802,673 827,699 852,729 866,750 872,768 873,786',
    '480,950 535,895 580,845 612,808 635,784 655,773 680,764 708,756 745,749 778,743 794,752 811,767 824,782 834,802 843,822 867,834',
  ],
  size: 0.4,
  reach: onFinger(0.4),
  lively: () => 0.22,
  joints: [turnsAt('key', [610, 735], 0.42, 0.64), WRIST],
  tips: [{ x: 871, y: 787, way: 82, size: 0.95, long: 3.6, voice: 7, nail: true }],
});
const ring = on(RING);
const RING_BACK = edge(RING, 'front', 3.4, 5, ['625,692', '873,785'], { turn: 8 });
const RING_PALM = edge(RING, 'back', 3, 6, ['662,770'], { turn: 18 });
export const ON_RING: Drawn = {
  outline: [RING_BACK, RING_PALM],
  cables: [
    ring('rope', 5, 7, 45, '405,935 440,905 475,870 510,815 530,785 545,745 560,725 585,708', {
      opens: 0.3,
    }),
    ring(
      'braid',
      9,
      4,
      50,
      '552,838 562,800 568,765 578,735 602,713 640,705 700,694 750,686 785,688 805,703 830,730 850,755 860,768',
      { opens: 0.35 },
    ),
    ring('rope', 4.6, 8, 48, '665,763 690,748 715,737 750,728 775,725 795,730 815,745 835,768', {
      opens: 0.3,
    }),
    ring('middle', 1.5, 8, 40, '470,920 510,880 545,850 575,815'),
    ring('middle', 1.3, 9, 40, '583,792 600,778 640,765 663,764', { tapers: true }),
    ring('middle', 1.3, 10, 40, '500,860 530,830 545,800 552,770', { tapers: true, least: 8 }),
    ...between(RING, 25, 4, 10, ['858,775 862,795 864,812', '838,790 846,810 852,828'], {
      tapers: true,
    }),
    ring('middle', 1.3, 9, 60, '781,661 790,685 780,706', { crosses: true }),
    ring('middle', 1.3, 9, 60, '806,672 808,696 792,715', { crosses: true, least: 8 }),
    ring('middle', 1.3, 9, 60, '868,748 858,765 838,786', { crosses: true }),
    RING_PALM,
    RING_BACK,
  ],
};

// The little finger curls behind the thumb.
export const PINKY = flat({
  edges: [
    '690,776 740,769 785,760 812,772 831,799 843,822 842,842 830,860 818,871 806,880',
    '715,815 750,810 780,801 797,806 803,817 799,829 786,840 778,855 778,868 786,881',
  ],
  size: 0.35,
  reach: onFinger(0.4),
  lively: () => 0.2,
  joints: [turnsAt('key', [765, 785], 0.1, 0.45), WRIST],
  tips: [{ x: 811, y: 873, way: 146, size: 0.8, long: 2.5, voice: 9, nail: true }],
});
const pinky = on(PINKY);
const PINKY_BACK = edge(PINKY, 'front', 3.2, 7, ['695,775', '807,879'], { turn: 10 });
const PINKY_PALM = edge(PINKY, 'back', 2.8, 8, ['735,812', '785,880'], { turn: 20 });
export const ON_PINKY: Drawn = {
  outline: [PINKY_BACK, PINKY_PALM],
  cables: [
    ...between(
      PINKY,
      26,
      4,
      10,
      ['800,768 822,798 834,824 834,842 822,856', '798,790 810,808 812,826 806,840 795,850'],
      { tapers: true },
    ),
    ...between(PINKY, 27, 3, 11, ['822,860 812,872 802,879', '788,856 786,867 791,877'], {
      least: 0,
    }),
    pinky('middle', 1.5, 9, 60, '836,860 806,857 776,852', { crosses: true }),
    PINKY_PALM,
    PINKY_BACK,
  ],
};

// The thumb lies in front of both.
export const THUMB = flat({
  edges: [
    '604,832 627,801 646,792 700,790 745,781 780,769 798,764 812,770 819,781 821,792',
    '648,895 675,870 690,859 725,856 760,848 789,833 806,817 815,805 820,797 822,793',
  ],
  size: 0.4,
  reach: (s) => 0.4 * smoothStep(0, 0.25, s) * (1 - smoothStep(0.8, 1, s)),
  lively: () => 0.2,
  joints: [turnsAt('flex', [650, 845], 0.1, 0.55), WRIST],
});
const thumb = on(THUMB);
const THUMB_BACK = edge(THUMB, 'front', 3.2, 0, ['615,815'], { turn: 1 });
const THUMB_PALM = edge(THUMB, 'back', 3.7, 1, ['652,891'], { turn: 16 });
export const ON_THUMB: Drawn = {
  outline: [THUMB_BACK, THUMB_PALM],
  cables: [
    ...between(
      THUMB,
      28,
      4,
      6,
      ['680,842 715,822 750,806 785,800 808,792', '700,852 735,848 765,838 790,822 812,803'],
      { width: 1.4, tapers: true },
    ),
    thumb('middle', 1.5, 7, 41, '632,870 660,845 690,838 712,848', { tapers: true }),
    thumb('middle', 1.3, 7, 41, '640,800 670,796 700,798', { tapers: true, least: 8 }),
    thumb('middle', 1.3, 9, 60, '796,763 789,778 792,794 802,806', { crosses: true }),
    THUMB_PALM,
    THUMB_BACK,
  ],
};

// The cigarette: its filter, the paper, the wires that come out of it, and the smoke.
export const CIGARETTE = flat({
  edges: [
    '762,655 795,576 828,496 861,416 894,336 893,305 882,272 888,245 895,215 900,180 905,140',
    '801,671 834,592 867,512 900,432 933,352 958,332 985,305 1000,275 1003,232 1005,190 1008,145',
  ],
  size: 0.5,
  reach: (s) => 0.4 * smoothStep(0, 0.2, s) + 0.9 * smoothStep(0.74, 0.95, s),
  lively: (s) => 0.12 + 0.3 * smoothStep(0.7, 0.85, s),
  // It turns between the fingers, and goes with them.
  joints: [
    { ...{ by: 'flex', x: 815, y: 595 }, share: () => 1 },
    { ...HOLDS, share: () => 1 },
    WRIST,
  ],
});
const cigarette = on(CIGARETTE);
const PAPER = edge(CIGARETTE, 'front', 4.2, 6, ['762,655', '894,337'], {
  ...{ turn: 22, opens: 0.6, tapers: false },
});
const PAPER_BEHIND = edge(CIGARETTE, 'back', 4.2, 7, ['801,671', '933,353'], {
  ...{ turn: 13.5, opens: 0.6, tapers: false },
});
export const ON_CIGARETTE: Drawn = {
  outline: [PAPER, PAPER_BEHIND],
  cables: [
    // The filter.
    ...between(CIGARETTE, 29, 5, 3, ['770,655 790,606 813,550', '795,666 815,617 840,560'], {
      width: 1.6,
      layer: 40,
      least: 0,
    }),
    // Strands that wind up through the paper.
    ...between(
      CIGARETTE,
      30,
      3,
      5,
      [
        '818,540 836,505 868,460 872,410 880,375 902,342',
        '836,549 868,485 880,455 884,410 893,378 914,347',
      ],
      { width: 1.4, layer: 50, least: 0 },
    ),
    ...between(
      CIGARETTE,
      31,
      3,
      8,
      ['824,520 850,490 884,440 902,400 924,350', '840,530 862,505 893,440 908,402 928,352'],
      { layer: 40, least: 0 },
    ),
    ...between(
      CIGARETTE,
      32,
      2,
      9,
      ['846,470 862,430 885,375 899,341', '852,473 866,436 890,376 904,343'],
      {
        layer: 39,
      },
    ),
    cigarette('middle', 2.6, 4, 60, '812,535 832,548 853,549', { crosses: true }),
    // What comes out of it.
    cigarette('middle', 2.2, 5, 65, '908,345 909,325 906,305 901,290 895,277', {
      end: 'jack',
      size: 0.9,
    }),
    cigarette('middle', 2, 7, 64, '912,350 912,320 912,300 912,282', { end: 'usb', size: 0.75 }),
    cigarette('middle', 2.2, 8, 65, '922,355 929,341 940,329 951,322 963,317', {
      end: 'jack',
      size: 0.9,
    }),
    cigarette('middle', 1.8, 9, 63, '912,350 920,325 926,306 929,293', { end: 'fray' }),
    cigarette('middle', 1.8, 10, 62, '925,352 932,335 936,318 937,304', { end: 'fray' }),
    cigarette('middle', 1.8, 11, 63, '916,350 926,330 938,313 950,302', { end: 'fray' }),
    PAPER_BEHIND,
    PAPER,
    cigarette('middle', 4.6, 3, 82, '893,337 906,350 918,344 934,351', { crosses: true }),
    // The smoke.
    cigarette('middle', 1.3, 9, 30, '939,260 946,240 938,215 922,195 918,175 925,158 938,148', {
      opens: 0.8,
    }),
    cigarette(
      'middle',
      1.3,
      11,
      30,
      '948,274 960,262 964,245 962,215 962,190 963,165 970,153 982,147',
      {
        ...{ opens: 0.8, loops: { from: 0.18, to: 0.72, turns: 4.5, wide: 0.55 } },
      },
    ),
  ],
};

/** Where the skin of a finger begins, and where the paper ends, as shares of the limb. */
export const KNUCKLES = {
  ring: placeOf(RING, '640,735'),
  middle: placeOf(MIDDLE, '640,645'),
  thumb: placeOf(THUMB, '690,825'),
};
export const BURNS = placeOf(CIGARETTE, '907,360');
