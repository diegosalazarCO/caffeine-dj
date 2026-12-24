// One leg that stands on the ball of its foot, taps and slowly turns.
import { Body } from './body.ts';
import { COMPOSITION, OUTLINE } from './cables.ts';
import { TURN } from './dance.ts';
import type { Design, Steps } from './design.ts';
import { countedFrom, standIn } from './stand.ts';

const STEPS: Steps = {
  /** The hip gives way, in centimetres a second. */
  kick: { speed: 17, bass: 0, hz: 2.6, damping: 0.42 },
  keys: { bend: 8, hz: 5.5, damping: 0.5 },
  bend(bend, { turn, lift }, kicked) {
    bend.turn = turn;
    bend.lift = lift;
    bend.give = kicked;
  },
  furthest: [-TURN, 0, TURN].flatMap((turn) => [0, 1].map((lift) => ({ turn, lift, give: 0 }))),
};

const thrownBy = (side: 1 | -1) =>
  COMPOSITION.filter(({ thrown, voice }) => thrown && voice > 0 === side > 0);

export const ONE_LEG: Design = {
  limbs: [
    {
      ...{ cables: COMPOSITION, outline: OUTLINE, steps: STEPS },
      throws: [
        { side: -1, edge: OUTLINE[0], lines: thrownBy(-1) },
        { side: 1, edge: OUTLINE[1], lines: thrownBy(1) },
      ],
    },
  ],
  layers: [{ limb: 0 }],
  bodiesIn: (room, corner) => [new Body(countedFrom(corner, standIn(room, room.handle)))],
  sparesWords: true,
};
