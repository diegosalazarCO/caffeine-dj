// A hand that holds a cigarette, all of it made of audio cables. The fingers end in long nails, and the arm in five jacks. It
// keeps its pose: the hand sways a little at the wrist, the cigarette nods between two fingers, and the others tap like keys.
//
// Everything is drawn flat, on one sheet. A limb begins at the wrist and ends at a nail, and the arm begins at the hand and
// ends at its plugs. So a sound runs from the wrist into the fingertips and down the arm at once, and up the cigarette into
// its smoke.
import type { Point } from '../lib/pad.ts';
import type { Design, Layer, LimbDesign, Steps } from './design.ts';
import * as drawn from './hand-cables.ts';
import { Ribbon, SHEET } from './ribbon.ts';
import type { Room } from './room.ts';
import type { Skin } from './skin.ts';
import { countedFrom, MARGIN } from './stand.ts';

/** How far the whole hand sways at the wrist to each side in a bar, in degrees. */
const SWAY = 1.2;
/** How the music moves one limb, besides that. All in degrees. */
interface Moves {
  /** How far it turns in two beats, and in each beat. */
  readonly slowly?: number;
  readonly nods?: number;
  /** The speed that the strongest kick gives it, in degrees a second, and how far the strongest bass holds it. */
  readonly kick?: number;
  readonly bass?: number;
  /** How far its key goes down. */
  readonly key?: number;
}
/** More than a kick and the bass together turn a limb, as a part of its blow and of its hold. */
const FURTHEST = { kick: 0.055, bass: 1.1 };
function stepsOf({ slowly = 0, nods = 0, kick = 0, bass = 0, key = 0 }: Moves): Steps {
  const blown = FURTHEST.kick * kick + FURTHEST.bass * bass;
  return {
    kick: { speed: kick, bass, hz: 2.1, damping: 0.6 },
    keys: { bend: key, hz: 4, damping: 0.6 },
    bend(bend, { roll, nod, slowNod }, kicked) {
      bend.sway = SWAY * roll;
      bend.swing = slowly * slowNod;
      bend.flex = nods * nod + kicked;
    },
    furthest: [-1, 1].flatMap((side) =>
      [0, 1].map((up) => ({
        ...{ turn: 0, lift: 0, give: 0, sway: side * SWAY, swing: up * slowly },
        flex: up ? Math.max(0, nods) + Math.max(0, blown) : Math.min(0, nods) + Math.min(0, blown),
      })),
    ),
  };
}

/** `after` is how far from the wrist it begins, in centimetres, as the hand is drawn from there on. */
const limb = (
  { cables, outline, throws = [] }: drawn.Drawn,
  moves: Moves,
  after = 0,
): LimbDesign => ({
  ...{ cables, outline, throws, steps: stepsOf(moves), after },
});
/** The two fingers and what they hold go up and down together. */
const HOLDS = 0.9;
const LIMBS = {
  arm: { shape: drawn.ARM, design: limb(drawn.ON_ARM, { kick: 48, bass: 1.8, key: 11 }) },
  coil: { shape: drawn.COIL, design: limb(drawn.IN_PALM, {}, 3) },
  index: { shape: drawn.INDEX, design: limb(drawn.ON_INDEX, { slowly: -HOLDS, key: 3 }) },
  middle: { shape: drawn.MIDDLE, design: limb(drawn.ON_MIDDLE, { slowly: -HOLDS, key: 3 }) },
  ring: { shape: drawn.RING, design: limb(drawn.ON_RING, { key: 5 }) },
  pinky: { shape: drawn.PINKY, design: limb(drawn.ON_PINKY, { key: 6 }, 20) },
  thumb: { shape: drawn.THUMB, design: limb(drawn.ON_THUMB, { kick: 45, bass: 1 }, 12) },
  cigarette: {
    shape: drawn.CIGARETTE,
    design: limb(drawn.ON_CIGARETTE, { slowly: -HOLDS, nods: -3.2, kick: 26 }, 30),
  },
} as const;
type Name = keyof typeof LIMBS;
const layer = (name: Name, more: Omit<Layer, 'limb'> = {}): Layer => ({
  ...{ limb: Object.keys(LIMBS).indexOf(name), ...more },
});

/** All that the drawing covers of its sheet, with some room for the waves. */
const COVERS = { left: 9, right: 1006, top: 132, bottom: 1880 };
/**
 * On an upright page the names of both songs lie over all of its top, down to so many pixels above the pad. There the
 * cigarette burns below them, or it could not be seen. But for that the hand never becomes smaller than this part of itself.
 * That is enough for the low page of a phone in Safari.
 */
const NAMES = { abovePad: 68, least: 0.72 };
/** Where it burns, on the sheet. */
const BURNS_AT = 337;

/** It is as large as the room allows, and in the middle of it. It is never squeezed. */
function bodiesIn(room: Room, corner?: Point): Skin[] {
  const { left, right, top, bottom } = COVERS;
  const under = room.height - MARGIN.under;
  const most = Math.min(
    (room.width - 2 * MARGIN.beside) / ((right - left) / SHEET),
    (under - MARGIN.above) / ((bottom - top) / SHEET),
  );
  // The handle is in the middle of the pad, which goes down to the end of the room.
  const names = 2 * room.handle - room.height - NAMES.abovePad;
  const below = (under - names) / ((bottom - BURNS_AT) / SHEET);
  const isUpright = room.height > room.width;
  const scale = isUpright ? Math.min(most, Math.max(NAMES.least * most, below)) : most;
  const stand = {
    x: room.width / 2 - ((left + right) / 2 / SHEET) * scale,
    y: under - (bottom / SHEET) * scale,
    scale,
  };
  return Object.values(LIMBS).map(({ shape }) => new Ribbon(countedFrom(corner, stand), shape));
}

export const HAND: Design = {
  limbs: Object.values(LIMBS).map(({ design }) => design),
  layers: [
    layer('arm'),
    layer('coil'),
    layer('index'),
    // The ring finger and the middle one begin in the palm, where all lines are open. From the knuckle on they have skin.
    layer('ring', { to: drawn.KNUCKLES.ring }),
    layer('middle', { to: drawn.KNUCKLES.middle }),
    layer('cigarette', { to: drawn.BURNS, hasSkin: true }),
    layer('cigarette', { from: drawn.BURNS }),
    layer('ring', { from: drawn.KNUCKLES.ring, hasSkin: true }),
    layer('pinky', { hasSkin: true }),
    layer('middle', { from: drawn.KNUCKLES.middle, hasSkin: true }),
    layer('thumb', { to: drawn.KNUCKLES.thumb }),
    layer('thumb', { from: drawn.KNUCKLES.thumb, hasSkin: true }),
  ],
  bodiesIn,
  sparesWords: true,
};
